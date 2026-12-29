import "server-only";
import { createHash, createPublicKey, createPrivateKey, sign as cryptoSign, verify as cryptoVerify } from "node:crypto";
import { q, q1, tx, type Db } from "./db";
import { AppError } from "./errors";
import { env } from "./env";
import { hashToken, newToken } from "./tokens";
import { audit } from "./audit";

/**
 * Google ve Apple ile giriş: OpenID Connect yetkilendirme kodu akışı, tamamen sunucuda.
 * - Tarayıcı dönüşüne güvenilmez: dönen "code" sunucudan sağlayıcıya gizli anahtarla takas edilir, gelen kimlik jetonunun
 *   (id_token) imzası sağlayıcının yayınladığı açık anahtarlarla (JWKS) doğrulanır; iss, aud, exp ve nonce denetlenir.
 * - state (tek kullanımlık, 10 dk) + tarayıcıya bağlama çerezi: başkasının başlattığı girişi tamamlatma (login CSRF) engeli.
 * - Google'da ek olarak PKCE (S256).
 * - Parola, sağlayıcı erişim jetonu ya da yenileme jetonu SAKLANMAZ; yalnızca değişmez kişi kimliği (sub) ve e-posta.
 *
 * Uç noktalar sağlayıcıların yayınladığı OpenID yapılandırmasındaki adreslerdir:
 *   https://accounts.google.com/.well-known/openid-configuration
 *   https://appleid.apple.com/.well-known/openid-configuration
 * OAUTH_TEST_BASE_URL yalnızca e2e içindir (aynı makinedeki sahte sağlayıcı; yalnızca 127.0.0.1/localhost kabul edilir). Canlıda tanımlanmaz.
 */

export type Provider = "google" | "apple";
export const PROVIDERS: Provider[] = ["google", "apple"];
export const isProvider = (p: unknown): p is Provider => p === "google" || p === "apple";
const STATE_MINUTES = 10;

type Endpoints = { auth: string; token: string; jwks: string; issuers: string[] };

function testBase(): string | null {
  const v = process.env.OAUTH_TEST_BASE_URL;
  if (!v) return null;
  try {
    const u = new URL(v);
    if (u.protocol === "http:" && ["127.0.0.1", "localhost"].includes(u.hostname)) return u.origin;
  } catch { /* geçersiz: gerçek adresler kullanılır */ }
  return null;
}

function endpoints(p: Provider): Endpoints {
  const t = testBase();
  if (t) return { auth: `${t}/${p}/auth`, token: `${t}/${p}/token`, jwks: `${t}/${p}/jwks`, issuers: [`${t}/${p}`] };
  return p === "google"
    ? { auth: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token", jwks: "https://www.googleapis.com/oauth2/v3/certs", issuers: ["https://accounts.google.com", "accounts.google.com"] }
    : { auth: "https://appleid.apple.com/auth/authorize", token: "https://appleid.apple.com/auth/token", jwks: "https://appleid.apple.com/auth/keys", issuers: ["https://appleid.apple.com"] };
}

const cfg = {
  google: () => ({ clientId: process.env.GOOGLE_CLIENT_ID?.trim() ?? "", clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "" }),
  apple: () => ({
    clientId: process.env.APPLE_CLIENT_ID?.trim() ?? "", teamId: process.env.APPLE_TEAM_ID?.trim() ?? "",
    keyId: process.env.APPLE_KEY_ID?.trim() ?? "",
    // Render panelinde çok satırlı anahtar tek satıra "\n" ile yazılmış olabilir.
    privateKey: (process.env.APPLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").trim(),
  }),
};

export function oauthEnabled(p: Provider): boolean {
  if (p === "google") { const c = cfg.google(); return !!c.clientId && !!c.clientSecret; }
  const c = cfg.apple();
  return !!c.clientId && !!c.teamId && !!c.keyId && c.privateKey.includes("PRIVATE KEY");
}
export const enabledProviders = () => PROVIDERS.filter(oauthEnabled);

export const callbackUrl = (p: Provider) => `${env.appUrl}/auth/${p}/callback`;
const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const sha256 = (s: string) => createHash("sha256").update(s).digest();

/** Apple'ın istemci sırrı: ES256 ile imzalı kısa ömürlü JWT (her takasta yeniden üretilir). */
export function appleClientSecret(now = Math.floor(Date.now() / 1000)): string {
  const c = cfg.apple();
  const header = b64url(JSON.stringify({ alg: "ES256", kid: c.keyId }));
  const payload = b64url(JSON.stringify({ iss: c.teamId, iat: now, exp: now + 300, aud: "https://appleid.apple.com", sub: c.clientId }));
  const sig = cryptoSign("sha256", Buffer.from(`${header}.${payload}`), { key: createPrivateKey(c.privateKey), dsaEncoding: "ieee-p1363" });
  return `${header}.${payload}.${b64url(sig)}`;
}

// ---------------------------------------------------------------- Başlatma

export type StartInput = { provider: Provider; mode: "login" | "link"; next: string; userId: string | null };

/** Yeni giriş denemesi: state kaydı + yönlendirme adresi. binding, tarayıcıya çerezle verilir (yalnızca özeti saklanır). */
export async function startOAuth(i: StartInput): Promise<{ url: string; binding: string }> {
  if (!oauthEnabled(i.provider)) throw new AppError("not_found", 404);
  if (i.mode === "link" && !i.userId) throw new AppError("unauthorized", 401);
  const state = newToken();
  const binding = newToken();
  const nonce = newToken();
  const verifier = i.provider === "google" ? newToken() : null;
  await q(`delete from oauth_states where created_at < now() - interval '${STATE_MINUTES} minutes'`);
  await q(
    `insert into oauth_states (state_hash, binding_hash, provider, mode, user_id, nonce, code_verifier, next_path) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [hashToken(state), hashToken(binding), i.provider, i.mode, i.mode === "link" ? i.userId : null, nonce, verifier, i.next]);
  const e = endpoints(i.provider);
  const params = new URLSearchParams({ response_type: "code", redirect_uri: callbackUrl(i.provider), state, nonce });
  if (i.provider === "google") {
    params.set("client_id", cfg.google().clientId);
    params.set("scope", "openid email profile");
    params.set("code_challenge", b64url(sha256(verifier!)));
    params.set("code_challenge_method", "S256");
    params.set("prompt", "select_account");
  } else {
    params.set("client_id", cfg.apple().clientId);
    // Apple, ad/e-posta istendiğinde dönüşü yalnızca form_post (POST) ile yapar.
    params.set("scope", "name email");
    params.set("response_mode", "form_post");
  }
  return { url: `${e.auth}?${params}`, binding };
}

// ---------------------------------------------------------------- Kimlik jetonu doğrulama

type Jwk = { kid?: string; kty: string; alg?: string; n?: string; e?: string; use?: string };
const g = globalThis as unknown as { __jwks?: Map<string, { at: number; keys: Jwk[] }> };
const jwksCache = (g.__jwks ??= new Map());

async function jwks(url: string, refresh = false): Promise<Jwk[]> {
  const hit = jwksCache.get(url);
  if (hit && !refresh && Date.now() - hit.at < 3_600_000) return hit.keys;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new AppError("oauth_failed", 502);
  const body = (await res.json()) as { keys?: Jwk[] };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  jwksCache.set(url, { at: Date.now(), keys });
  return keys;
}

export type IdClaims = { sub: string; email?: string; email_verified?: boolean | string; name?: string; nonce?: string; iss: string; aud: string | string[]; exp: number; iat?: number };

/** RS256 imzalı kimlik jetonunu doğrular; geçersizse oauth_failed. */
export async function verifyIdToken(p: Provider, token: string, expect: { aud: string; nonce: string }, now = Date.now() / 1000): Promise<IdClaims> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new AppError("oauth_failed");
  let header: { alg?: string; kid?: string };
  let claims: IdClaims;
  try {
    header = JSON.parse(Buffer.from(parts[0]!, "base64url").toString());
    claims = JSON.parse(Buffer.from(parts[1]!, "base64url").toString());
  } catch { throw new AppError("oauth_failed"); }
  if (header.alg !== "RS256" || !header.kid) throw new AppError("oauth_failed");
  const e = endpoints(p);
  let key = (await jwks(e.jwks)).find((k) => k.kid === header.kid);
  if (!key) key = (await jwks(e.jwks, true)).find((k) => k.kid === header.kid); // anahtar döndürülmüş olabilir
  if (!key || key.kty !== "RSA") throw new AppError("oauth_failed");
  const ok = cryptoVerify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), createPublicKey({ key: key as never, format: "jwk" }), Buffer.from(parts[2]!, "base64url"));
  if (!ok) throw new AppError("oauth_failed");
  const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!e.issuers.includes(claims.iss) || !auds.includes(expect.aud)) throw new AppError("oauth_failed");
  if (typeof claims.exp !== "number" || claims.exp < now - 60) throw new AppError("oauth_expired");
  if (typeof claims.iat === "number" && claims.iat > now + 300) throw new AppError("oauth_failed");
  if (!claims.nonce || claims.nonce !== expect.nonce) throw new AppError("oauth_failed");
  if (typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 255) throw new AppError("oauth_failed");
  return claims;
}

// ---------------------------------------------------------------- Dönüş

type StateRow = { provider: Provider; mode: "login" | "link"; user_id: string | null; nonce: string; code_verifier: string | null; next_path: string; binding_hash: string };

export type CallbackInput = {
  provider: Provider; code: string | null; state: string | null; binding: string | null; error?: string | null;
  /** Apple yalnızca ilk girişte ad bilgisini "user" alanında (JSON) yollar; doğrulanmamış veridir, yalnızca görünen ad için kullanılır. */
  appleUser?: string | null;
};
export type CallbackResult = { userId: string; mode: "login" | "link"; next: string; created: boolean };

/** state'i tek kullanımlık olarak alır (bulunsa da bulunmasa da siler). Mod bilgisi hata yönlendirmesi için de gerekir. */
export async function takeState(provider: Provider, state: string | null, binding: string | null): Promise<StateRow | null> {
  if (!state || state.length > 200) return null;
  const row = await q1<StateRow>(
    `delete from oauth_states where state_hash=$1 and provider=$2 and created_at > now() - interval '${STATE_MINUTES} minutes'
     returning provider, mode, user_id, nonce, code_verifier, next_path, binding_hash`, [hashToken(state), provider]);
  if (!row) return null;
  if (!binding || hashToken(binding) !== row.binding_hash) return null;
  return row;
}

async function exchangeCode(p: Provider, code: string, verifier: string | null): Promise<string> {
  const body = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: callbackUrl(p) });
  if (p === "google") {
    const c = cfg.google();
    body.set("client_id", c.clientId);
    body.set("client_secret", c.clientSecret);
    if (verifier) body.set("code_verifier", verifier);
  } else {
    body.set("client_id", cfg.apple().clientId);
    body.set("client_secret", appleClientSecret());
  }
  const res = await fetch(endpoints(p).token, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body, signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!res?.ok) throw new AppError("oauth_failed");
  const j = (await res.json().catch(() => ({}))) as { id_token?: string };
  if (!j.id_token) throw new AppError("oauth_failed");
  return j.id_token;
}

const verified = (v: unknown) => v === true || v === "true";

function displayNameFrom(c: IdClaims, appleUser?: string | null): string {
  let name = typeof c.name === "string" ? c.name : "";
  if (!name && appleUser) {
    try {
      const u = JSON.parse(appleUser) as { name?: { firstName?: string; lastName?: string } };
      name = [u.name?.firstName, u.name?.lastName].filter(Boolean).join(" ");
    } catch { /* yok say */ }
  }
  if (!name && c.email && !/privaterelay\.appleid\.com$/i.test(c.email)) name = c.email.split("@")[0]!;
  // eslint-disable-next-line no-control-regex
  name = name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60);
  return name || "Payda";
}

/** Dönüşü tamamlar: kodu takas eder, jetonu doğrular, hesabı bulur/açar/bağlar. Oturumu çağıran açar. */
export async function completeOAuth(i: CallbackInput, st: StateRow): Promise<CallbackResult> {
  if (i.error) throw new AppError(i.error === "access_denied" || i.error === "user_cancelled_authorize" ? "oauth_cancelled" : "oauth_failed");
  if (!i.code || i.code.length > 2000) throw new AppError("oauth_failed");
  const idToken = await exchangeCode(i.provider, i.code, st.code_verifier);
  const aud = i.provider === "google" ? cfg.google().clientId : cfg.apple().clientId;
  const c = await verifyIdToken(i.provider, idToken, { aud, nonce: st.nonce });
  const email = c.email && verified(c.email_verified) ? c.email.trim().toLowerCase().slice(0, 254) : null;
  return resolveIdentity({ provider: i.provider, sub: c.sub, email, name: displayNameFrom(c, i.appleUser) }, st.mode, st.user_id, st.next_path);
}

export type Identity = { provider: Provider; sub: string; email: string | null; name: string };

/**
 * Hesap kuralları (güvenlik):
 * - Bu Google/Apple kimliği zaten bir hesaba bağlıysa: o hesapla giriş.
 * - Bağlama (Profil'den, oturum açıkken): kimlik başka hesapta değilse bu hesaba eklenir. Misafir hesap böylece güvenceye alınır.
 * - Aynı e-postalı hesap varsa: yalnızca o hesabın e-postası da DOĞRULANMIŞSA otomatik bağlanır. Doğrulanmamışsa bağlanmaz
 *   (biri başkasının e-postasıyla önceden hesap açıp sonra sahibinin Google girişini kendi hesabına çekemesin); kişi önce
 *   e-posta/parolayla girip Profil'den bağlar.
 * - Hiçbiri yoksa yeni hesap açılır (parolasız; giriş yalnızca bu sağlayıcıyla).
 */
export async function resolveIdentity(id: Identity, mode: "login" | "link", currentUserId: string | null, next: string): Promise<CallbackResult> {
  return tx(async (db) => {
    const linked = await q1<{ user_id: string; deleted: boolean }>(
      `select i.user_id, u.deleted_at is not null as deleted from user_identities i join users u on u.id=i.user_id where i.provider=$1 and i.subject=$2`,
      [id.provider, id.sub], db);

    if (mode === "link") {
      if (!currentUserId) throw new AppError("unauthorized", 401);
      if (linked && !linked.deleted && linked.user_id !== currentUserId) throw new AppError("oauth_linked_other");
      if (!linked || linked.user_id !== currentUserId) {
        if (linked) await db.query(`delete from user_identities where provider=$1 and subject=$2`, [id.provider, id.sub]); // silinmiş hesaptan kalan
        const has = await q1(`select 1 from user_identities where user_id=$1 and provider=$2`, [currentUserId, id.provider], db);
        if (has) throw new AppError("oauth_already_linked");
        await db.query(`insert into user_identities (user_id, provider, subject, email, last_used_at) values ($1,$2,$3,$4,now())`, [currentUserId, id.provider, id.sub, id.email]);
        await upgradeGuest(db, currentUserId, id.email);
        await audit(db, { userId: currentUserId, type: "account.identity_linked", data: { provider: id.provider } });
      }
      return { userId: currentUserId, mode, next, created: false };
    }

    if (linked && !linked.deleted) {
      await db.query(`update user_identities set last_used_at=now() where provider=$1 and subject=$2`, [id.provider, id.sub]);
      return { userId: linked.user_id, mode, next, created: false };
    }
    if (linked) await db.query(`delete from user_identities where provider=$1 and subject=$2`, [id.provider, id.sub]);

    if (id.email) {
      const same = await q1<{ id: string; email_verified_at: Date | null }>(
        `select id, email_verified_at from users where lower(email)=$1 and deleted_at is null`, [id.email], db);
      if (same) {
        if (!same.email_verified_at) throw new AppError("oauth_email_exists");
        const has = await q1(`select 1 from user_identities where user_id=$1 and provider=$2`, [same.id, id.provider], db);
        if (has) throw new AppError("oauth_email_exists");
        await db.query(`insert into user_identities (user_id, provider, subject, email, last_used_at) values ($1,$2,$3,$4,now())`, [same.id, id.provider, id.sub, id.email]);
        await audit(db, { userId: same.id, type: "account.identity_linked", data: { provider: id.provider, auto: true } });
        return { userId: same.id, mode, next, created: false };
      }
    }

    const u = await q1<{ id: string }>(
      `insert into users (display_name, email, is_guest, terms_accepted_at, email_verified_at) values ($1,$2,false,now(), case when $2::text is null then null else now() end) returning id`,
      [id.name, id.email], db);
    await db.query(`insert into notification_prefs (user_id) values ($1)`, [u!.id]);
    await db.query(`insert into user_identities (user_id, provider, subject, email, last_used_at) values ($1,$2,$3,$4,now())`, [u!.id, id.provider, id.sub, id.email]);
    await audit(db, { userId: u!.id, type: "account.created_with_identity", data: { provider: id.provider } });
    return { userId: u!.id, mode, next, created: true };
  });
}

/** Misafir hesap bir sağlayıcıya bağlanınca güvenceye alınmış olur; e-posta boştaysa doğrulanmış e-posta eklenir. */
async function upgradeGuest(db: Db, userId: string, email: string | null) {
  const r = await db.query(`update users set is_guest=false where id=$1 and is_guest returning id`, [userId]);
  if (!r.rowCount) return;
  await db.query(`update members set role='member' where user_id=$1 and role='guest'`, [userId]);
  if (email) {
    await db.query(
      `update users set email=$2, email_verified_at=now() where id=$1 and email is null
         and not exists (select 1 from users where lower(email)=$2 and id<>$1)`, [userId, email]);
  }
  await audit(db, { userId, type: "account.secured", data: { via: "identity" } });
}

// ---------------------------------------------------------------- Profil

export type LinkedIdentity = { provider: Provider; email: string | null; created_at: Date };

export async function listIdentities(userId: string): Promise<LinkedIdentity[]> {
  return q<LinkedIdentity>(`select provider, email, created_at from user_identities where user_id=$1 order by created_at`, [userId]);
}

/** Bağlantıyı kaldırır; hesaba başka giriş yolu kalmayacaksa reddeder. */
export async function unlinkIdentity(userId: string, provider: Provider): Promise<void> {
  await tx(async (db) => {
    const u = await q1<{ has_pw: boolean; others: number }>(
      `select password_hash is not null as has_pw, (select count(*)::int from user_identities where user_id=$1 and provider<>$2) as others
       from users where id=$1 for update`, [userId, provider], db);
    if (!u) throw new AppError("not_found", 404);
    if (!u.has_pw && u.others === 0) throw new AppError("oauth_last_method");
    const r = await db.query(`delete from user_identities where user_id=$1 and provider=$2`, [userId, provider]);
    if (r.rowCount) await audit(db, { userId, type: "account.identity_unlinked", data: { provider } });
  });
}

