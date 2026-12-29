import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateKeyPairSync, verify } from "node:crypto";
import { pool } from "@/server/db";
import { createSession, deleteAccount, login } from "@/server/auth";
import {
  appleClientSecret, completeOAuth, enabledProviders, listIdentities, oauthEnabled, resolveIdentity, startOAuth, takeState, unlinkIdentity, verifyIdToken,
} from "@/server/oauth";
import { createGroup } from "@/server/groups";
import { createInvite, joinViaInvite } from "@/server/invites";
import { user } from "./helpers";
// @ts-expect-error: düz JS test yardımcısı
import { startFakeOidc } from "../e2e/fake-oidc.mjs";

type Fake = { url: string; signJwt: (c: object, o?: { kid?: string }) => string; kid: string; setIdentity: (p: string, id: object | null) => void; seen: { tokenRequests: Record<string, string>[] }; close: () => Promise<void> };
let fake: Fake;
const apple = generateKeyPairSync("ec", { namedCurve: "P-256" });
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

beforeAll(async () => {
  fake = await startFakeOidc();
  process.env.OAUTH_TEST_BASE_URL = fake.url;
  process.env.GOOGLE_CLIENT_ID = "google-client.apps.test";
  process.env.GOOGLE_CLIENT_SECRET = "google-secret";
  process.env.APPLE_CLIENT_ID = "com.paydatr.test";
  process.env.APPLE_TEAM_ID = "TEAM123456";
  process.env.APPLE_KEY_ID = "KEY1234567";
  // Render panelindeki gibi tek satır, \n kaçışlı
  process.env.APPLE_PRIVATE_KEY = (apple.privateKey.export({ format: "pem", type: "pkcs8" }) as string).replace(/\n/g, "\\n");
});
afterAll(async () => {
  for (const k of ["OAUTH_TEST_BASE_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "APPLE_CLIENT_ID", "APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY"]) delete process.env[k];
  await fake.close();
  await pool.end();
});

/** Tarayıcının yapacağını yapar: başlat → sahte sağlayıcıdan kod al → dönüşü tamamla. */
async function flow(provider: "google" | "apple", identity: object, mode: "login" | "link" = "login", userId: string | null = null) {
  fake.setIdentity(provider, identity);
  const { url, binding } = await startOAuth({ provider, mode, next: "/groups", userId });
  const res = await fetch(url, { redirect: "manual" });
  let p: URLSearchParams;
  if (provider === "google") p = new URL(res.headers.get("location")!).searchParams;
  else p = new URLSearchParams([...(await res.text()).matchAll(/name="(\w+)" value="([^"]*)"/g)].map((m) => [m[1]!, m[2]!.replace(/&quot;/g, '"').replace(/&amp;/g, "&")]));
  const st = await takeState(provider, p.get("state"), binding);
  if (!st) throw new Error("state yok");
  return completeOAuth({ provider, code: p.get("code"), state: p.get("state"), binding, error: p.get("error"), appleUser: p.get("user") }, st);
}

describe("Google / Apple ile giriş", () => {
  it("ayar yoksa kapalı; ayar tamamsa açık", async () => {
    expect(enabledProviders()).toEqual(["google", "apple"]);
    const saved = process.env.APPLE_PRIVATE_KEY;
    process.env.APPLE_PRIVATE_KEY = "";
    expect(oauthEnabled("apple")).toBe(false);
    process.env.APPLE_PRIVATE_KEY = saved;
    const s = process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_CLIENT_SECRET;
    await expect(startOAuth({ provider: "google", mode: "login", next: "/", userId: null })).rejects.toMatchObject({ code: "not_found" });
    process.env.GOOGLE_CLIENT_SECRET = s;
  });

  it("Google: yeni hesap açar (parolasız, e-posta doğrulanmış), ikinci girişte aynı hesap; PKCE ve gizli anahtar gönderilir", async () => {
    const sub = "g-" + uniq();
    const email = `zeynep-${uniq()}@gmail.test`;
    const r1 = await flow("google", { sub, email, name: "Zeynep Kaya" });
    expect(r1.created).toBe(true);
    expect(r1.next).toBe("/groups");
    const u = (await pool.query(`select display_name, email, is_guest, password_hash, email_verified_at, terms_accepted_at from users where id=$1`, [r1.userId])).rows[0];
    expect(u).toMatchObject({ display_name: "Zeynep Kaya", email, is_guest: false, password_hash: null });
    expect(u.email_verified_at).not.toBeNull();
    expect(u.terms_accepted_at).not.toBeNull();
    const tr = fake.seen.tokenRequests.at(-1)!;
    expect(tr.client_secret).toBe("google-secret");
    expect(tr.code_verifier?.length).toBeGreaterThan(30);
    const r2 = await flow("google", { sub, email, name: "Zeynep Kaya" });
    expect(r2).toMatchObject({ userId: r1.userId, created: false });
    // Parolası olmadığı için e-posta/parolayla girilemez.
    await expect(login({ email, password: "" })).rejects.toMatchObject({ code: "login_failed" });
  });

  it("Apple: form_post dönüşü, ad yalnızca ilk girişte; istemci sırrı ES256 ile imzalı", async () => {
    const sub = "a-" + uniq();
    const r = await flow("apple", { sub, email: `${uniq()}@privaterelay.appleid.com`, firstName: "Mert", lastName: "Demir" });
    expect(r.created).toBe(true);
    expect((await pool.query(`select display_name from users where id=$1`, [r.userId])).rows[0].display_name).toBe("Mert Demir");
    const secret = fake.seen.tokenRequests.at(-1)!.client_secret!;
    const [h, p, s] = secret.split(".");
    expect(JSON.parse(Buffer.from(h!, "base64url").toString())).toMatchObject({ alg: "ES256", kid: "KEY1234567" });
    expect(JSON.parse(Buffer.from(p!, "base64url").toString())).toMatchObject({ iss: "TEAM123456", sub: "com.paydatr.test", aud: "https://appleid.apple.com" });
    expect(verify("sha256", Buffer.from(`${h}.${p}`), { key: apple.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s!, "base64url"))).toBe(true);
    expect(appleClientSecret().split(".")).toHaveLength(3);
  });

  it("vazgeçilirse oauth_cancelled", async () => {
    await expect(flow("google", { cancel: true })).rejects.toMatchObject({ code: "oauth_cancelled" });
  });

  it("state tek kullanımlık ve tarayıcı çerezine bağlı", async () => {
    fake.setIdentity("google", { sub: "x" });
    const { url, binding } = await startOAuth({ provider: "google", mode: "login", next: "/", userId: null });
    const state = new URL(url).searchParams.get("state")!;
    expect(await takeState("google", state, "baska-tarayici")).toBeNull(); // yanlış çerez: reddedilir ve state yanar
    expect(await takeState("google", state, binding)).toBeNull();
    const b = await startOAuth({ provider: "google", mode: "login", next: "/", userId: null });
    const s2 = new URL(b.url).searchParams.get("state")!;
    expect(await takeState("apple", s2, b.binding)).toBeNull(); // başka sağlayıcının dönüşü
  });

  it("kimlik jetonu: imza, aud, iss, nonce ve süre denetlenir", async () => {
    const now = Math.floor(Date.now() / 1000);
    const base = { iss: `${fake.url}/google`, aud: "google-client.apps.test", sub: "s1", iat: now, exp: now + 600, nonce: "n1" };
    const exp = { aud: "google-client.apps.test", nonce: "n1" };
    await expect(verifyIdToken("google", fake.signJwt(base), exp)).resolves.toMatchObject({ sub: "s1" });
    await expect(verifyIdToken("google", fake.signJwt({ ...base, aud: "baska" }), exp)).rejects.toMatchObject({ code: "oauth_failed" });
    await expect(verifyIdToken("google", fake.signJwt({ ...base, iss: "https://kotu.test" }), exp)).rejects.toMatchObject({ code: "oauth_failed" });
    await expect(verifyIdToken("google", fake.signJwt({ ...base, nonce: "n2" }), exp)).rejects.toMatchObject({ code: "oauth_failed" });
    await expect(verifyIdToken("google", fake.signJwt({ ...base, exp: now - 3600 }), exp)).rejects.toMatchObject({ code: "oauth_expired" });
    await expect(verifyIdToken("google", fake.signJwt(base, { kid: "bilinmeyen" }), exp)).rejects.toMatchObject({ code: "oauth_failed" });
    const [h, , s] = fake.signJwt(base).split(".");
    const forged = `${h}.${Buffer.from(JSON.stringify({ ...base, sub: "baskasi" })).toString("base64url")}.${s}`;
    await expect(verifyIdToken("google", forged, exp)).rejects.toMatchObject({ code: "oauth_failed" });
    const none = `${Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url")}.${Buffer.from(JSON.stringify(base)).toString("base64url")}.`;
    await expect(verifyIdToken("google", none, exp)).rejects.toMatchObject({ code: "oauth_failed" });
  });

  it("aynı e-postalı hesap: e-postası doğrulanmamışsa bağlanmaz, doğrulanmışsa bağlanır", async () => {
    const tan = await user("Tan");
    await expect(resolveIdentity({ provider: "google", sub: "g-" + uniq(), email: tan.email, name: "Tan" }, "login", null, "/"))
      .rejects.toMatchObject({ code: "oauth_email_exists" });
    expect(await listIdentities(tan.id)).toHaveLength(0);
    await pool.query(`update users set email_verified_at=now() where id=$1`, [tan.id]);
    const r = await resolveIdentity({ provider: "google", sub: "g-" + uniq(), email: tan.email, name: "Tan" }, "login", null, "/");
    expect(r).toMatchObject({ userId: tan.id, created: false });
    // Doğrulanmamış sağlayıcı e-postası hiç kullanılmaz: yeni hesap e-postasız açılır.
    const r2 = await flow("google", { sub: "g-" + uniq(), email: tan.email, email_verified: false, name: "Başka" });
    expect(r2.created).toBe(true);
    expect((await pool.query(`select email from users where id=$1`, [r2.userId])).rows[0].email).toBeNull();
  });

  it("Profil'den bağlama: misafir hesap güvenceye alınır (sınırlı üyelik tam üyeliğe döner); başka hesabın kimliği bağlanamaz", async () => {
    const owner = await user("Defne");
    const guest = await user("Can", false);
    const g = await createGroup(owner.id, { name: "Ev", type: "home", currency: "TRY" });
    await joinViaInvite(guest.id, (await createInvite(g.id, owner.id)).token);
    await pool.query(`update members set role='guest' where user_id=$1`, [guest.id]);
    const email = `can-${uniq()}@gmail.test`;
    const sub = "g-" + uniq();
    const r = await flow("google", { sub, email, name: "Can" }, "link", guest.id);
    expect(r).toMatchObject({ userId: guest.id, mode: "link" });
    const u = (await pool.query(`select is_guest, email from users where id=$1`, [guest.id])).rows[0];
    expect(u).toEqual({ is_guest: false, email });
    expect((await pool.query(`select role from members where user_id=$1`, [guest.id])).rows[0].role).toBe("member");
    await expect(resolveIdentity({ provider: "google", sub, email, name: "x" }, "link", owner.id, "/")).rejects.toMatchObject({ code: "oauth_linked_other" });
    // Aynı hesaba ikinci Google bağlanamaz.
    await expect(resolveIdentity({ provider: "google", sub: "g-" + uniq(), email: null, name: "x" }, "link", guest.id, "/")).rejects.toMatchObject({ code: "oauth_already_linked" });
  });

  it("bağlantı kaldırma: son giriş yolu kaldırılamaz; parola varsa kaldırılır; hesap silinince kimlik de silinir", async () => {
    const sub = "g-" + uniq();
    const r = await flow("google", { sub, email: `mert-${uniq()}@gmail.test`, name: "Mert" });
    await expect(unlinkIdentity(r.userId, "google")).rejects.toMatchObject({ code: "oauth_last_method" });
    await flow("apple", { sub: "a-" + uniq(), email: null }, "link", r.userId);
    await unlinkIdentity(r.userId, "google");
    expect((await listIdentities(r.userId)).map((i) => i.provider)).toEqual(["apple"]);

    const z = await user("Zeynep");
    await resolveIdentity({ provider: "google", sub: "g-" + uniq(), email: null, name: "Zeynep" }, "link", z.id, "/");
    await unlinkIdentity(z.id, "google"); // parolası var
    expect(await listIdentities(z.id)).toHaveLength(0);

    await createSession(r.userId);
    await deleteAccount(r.userId);
    expect(await listIdentities(r.userId)).toHaveLength(0);
    // Silinen hesabın kimliğiyle yeniden girilirse yeni hesap açılır (eski hesaba dönülmez).
    const again = await resolveIdentity({ provider: "apple", sub: "a-none-" + uniq(), email: null, name: "Mert" }, "login", null, "/");
    expect(again.userId).not.toBe(r.userId);
  });
});
