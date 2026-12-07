import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { createECDH, randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
// @ts-expect-error -- http_ece (web-push bağımlılığı) tür tanımı içermiyor
import ece from "http_ece";
import { pool } from "@/server/db";
import { createSession, destroySession } from "@/server/auth";
import { createPaymentRequest, getPayLink, groupForProofUpload, proofFileUrl, reportViaPayLink, cancelPaymentRequest } from "@/server/payments";
import { cleanupOrphanProofs, readSignedFile, saveAttachment, writeAttachment } from "@/server/storage";
import { endpointAllowed, flushPush, refresh, replace, subscribe, unsubscribe, vapidKeys } from "@/server/push";
import { notify } from "@/server/notify";
import { t } from "@/lib/i18n";
import { addEqual, groupWith, user } from "./helpers";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(64)]);
const tokenOf = (url: string) => url.split("/pay/")[1];
const pushOf = async (id: string) => (await pool.query(`select push_status from notifications where id=$1`, [id])).rows[0]?.push_status ?? null;
const lastNotif = async (userId: string) => (await pool.query(`select id, type, push_status from notifications where user_id=$1 order by created_at desc limit 1`, [userId])).rows[0];

// Sahte bildirim servisi: gelen şifreli istekleri kaydeder. /gone yolu "abonelik bitti" (410) döner.
let server: Server;
let origin = "";
const received: { path: string; headers: Record<string, string | string[] | undefined>; body: Buffer }[] = [];
beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      received.push({ path: req.url ?? "", headers: req.headers, body: Buffer.concat(chunks) });
      res.statusCode = req.url?.startsWith("/gone") ? 410 : 201;
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.PUSH_TEST_ORIGIN = origin;
});
afterAll(async () => {
  delete process.env.PUSH_TEST_ORIGIN;
  await new Promise((r) => server.close(r));
  await pool.end();
});

function device(path = "push") {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return { ecdh, auth, sub: { endpoint: `${origin}/${path}/${randomUUID()}`, keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: auth.toString("base64url") } } };
}
async function until<T>(fn: () => T | undefined | Promise<T | undefined>, ms = 5000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("zaman aşımı");
    await new Promise((r) => setTimeout(r, 50));
  }
}
const decrypt = (d: ReturnType<typeof device>, body: Buffer) => JSON.parse(ece.decrypt(body, { version: "aes128gcm", privateKey: d.ecdh, authSecret: d.auth }).toString("utf8"));

describe("dekont", () => {
  it("ödeme bağlantısından yüklenir ve bildirime eklenir; yalnızca ödeyen, alıcı ve yönetici görür", async () => {
    const { group, users, m, ids } = await groupWith(["Tan", "Zeynep", "Can"]);
    await addEqual(group.id, users[0].id, 30000, m.Tan, ids);
    const req = await createPaymentRequest(group.id, users[0].id, { fromMember: m.Zeynep, toMember: m.Tan, amount: 10000, currency: "TRY" });
    const token = tokenOf(req.url);
    expect(await groupForProofUpload(token)).toBe(group.id);
    const att = await writeAttachment(group.id, null, "proof", PNG);
    const r = await reportViaPayLink(token, { amount: 10000, attachmentId: att.id }, null);
    expect((await lastNotif(users[0].id)).type).toBe("payment_reported_proof");
    // Dekont bildirimi bakiyeyi değiştirmez: alıcı onaylayana kadar beyan olarak kalır.
    expect((await getPayLink(token))!.reported).toBe(10000);

    for (const u of [users[0], users[1]]) {
      const f = await proofFileUrl(group.id, u.id, r.id);
      expect(f.pdf).toBe(false);
      const q = new URL(f.url, "http://x");
      const file = await readSignedFile(q.pathname.split("/").pop()!, Number(q.searchParams.get("exp")), q.searchParams.get("sig")!);
      expect(file.bytes.equals(PNG)).toBe(true);
    }
    await expect(proofFileUrl(group.id, users[2].id, r.id)).rejects.toThrow("forbidden"); // Can: grupta ama tarafı değil
    // Aynı dekont ikinci bir bildirime eklenemez.
    await expect(reportViaPayLink(token, { amount: 1, attachmentId: att.id }, null)).rejects.toThrow("proof_invalid");
  });

  it("dekontun türü ve grubu denetlenir", async () => {
    const a = await groupWith(["Tan", "Zeynep"]);
    const b = await groupWith(["Mert", "Defne"]);
    await addEqual(a.group.id, a.users[0].id, 20000, a.m.Tan, a.ids);
    const req = await createPaymentRequest(a.group.id, a.users[0].id, { fromMember: a.m.Zeynep, toMember: a.m.Tan, amount: 5000, currency: "TRY" });
    const token = tokenOf(req.url);
    const receipt = await saveAttachment(a.group.id, a.users[0].id, "receipt", PNG);
    await expect(reportViaPayLink(token, { amount: 5000, attachmentId: receipt.id }, null)).rejects.toThrow("proof_invalid");
    const otherGroup = await writeAttachment(b.group.id, null, "proof", PNG);
    await expect(reportViaPayLink(token, { amount: 5000, attachmentId: otherGroup.id }, null)).rejects.toThrow("proof_invalid");
    await expect(writeAttachment(a.group.id, null, "proof", Buffer.from("<html>"))).rejects.toThrow("file_type_invalid");
  });

  it("iptal edilmiş ya da geçersiz bağlantıyla dekont yüklenemez", async () => {
    const { group, users, m, ids } = await groupWith(["Tan", "Zeynep"]);
    await addEqual(group.id, users[0].id, 20000, m.Tan, ids);
    const req = await createPaymentRequest(group.id, users[0].id, { fromMember: m.Zeynep, toMember: m.Tan, amount: 5000, currency: "TRY" });
    await cancelPaymentRequest(group.id, users[0].id, req.id);
    await expect(groupForProofUpload(tokenOf(req.url))).rejects.toThrow("request_not_payable");
    await expect(groupForProofUpload("0".repeat(64))).rejects.toThrow("request_not_payable");
    await expect(groupForProofUpload("uydurma")).rejects.toThrow("request_not_payable");
  });

  it("bildirime eklenmeyen dekont bir gün sonra silinir, ekli olan kalır", async () => {
    const { group, users, m, ids } = await groupWith(["Tan", "Zeynep"]);
    await addEqual(group.id, users[0].id, 20000, m.Tan, ids);
    const req = await createPaymentRequest(group.id, users[0].id, { fromMember: m.Zeynep, toMember: m.Tan, amount: 5000, currency: "TRY" });
    const used = await writeAttachment(group.id, null, "proof", PNG);
    await reportViaPayLink(tokenOf(req.url), { amount: 5000, attachmentId: used.id }, null);
    const orphan = await writeAttachment(group.id, null, "proof", PNG);
    await pool.query(`update attachments set created_at = now() - interval '2 days' where id = any($1)`, [[used.id, orphan.id]]);
    expect(await cleanupOrphanProofs()).toBeGreaterThanOrEqual(1);
    const left = (await pool.query(`select id from attachments where id = any($1)`, [[used.id, orphan.id]])).rows.map((r) => r.id);
    expect(left).toEqual([used.id]);
  });
});

describe("telefon bildirimi", () => {
  it("sunucu yalnızca bilinen bildirim servislerine istek atar", () => {
    expect(endpointAllowed("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(endpointAllowed("https://web.push.apple.com/QK")).toBe(true);
    expect(endpointAllowed("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(endpointAllowed("https://wns2-db5p.notify.windows.com/w/?token=x")).toBe(true);
    expect(endpointAllowed(`${origin}/push/x`)).toBe(true); // yalnızca testteki sahte servis
    expect(endpointAllowed("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(endpointAllowed("https://fcm.googleapis.com:8443/x")).toBe(false);
    expect(endpointAllowed("https://fcm.googleapis.com.evil.example/x")).toBe(false);
    expect(endpointAllowed("https://169.254.169.254/latest")).toBe(false);
    expect(endpointAllowed("http://127.0.0.1:5432/")).toBe(false);
    expect(endpointAllowed("uydurma")).toBe(false);
  });

  it("gönderim anahtarı sabit ve geçerli bir P-256 anahtarı", () => {
    const a = vapidKeys(), b = vapidKeys();
    expect(a).toEqual(b);
    const pub = Buffer.from(a.publicKey, "base64url");
    expect(pub.length).toBe(65);
    expect(pub[0]).toBe(4);
    expect(Buffer.from(a.privateKey, "base64url").length).toBe(32);
  });

  it("bildirim alıcının dilinde, uçtan uca şifreli gider; doğru sayfayı açar", async () => {
    const { group, users, m, ids } = await groupWith(["Tan", "Zeynep"]);
    await addEqual(group.id, users[0].id, 10000, m.Tan, ids);
    const d = device();
    const s = await createSession(users[1].id);
    expect(await subscribe(users[1].id, s.token, d.sub, "en")).toEqual({ registered: true });
    await createPaymentRequest(group.id, users[0].id, { fromMember: m.Zeynep, toMember: m.Tan, amount: 5000, currency: "TRY" });
    const n = await lastNotif(users[1].id);
    expect(n.type).toBe("payment_requested");
    await flushPush();
    const got = await until(() => received.find((r) => origin + r.path === d.sub.endpoint));
    expect(String(got.headers["content-encoding"])).toBe("aes128gcm");
    expect(String(got.headers.authorization)).toMatch(/^vapid t=.+, k=/);
    expect(got.body.toString("utf8")).not.toContain("Tan"); // şifreli: aktarım servisi içeriği göremez
    const payload = decrypt(d, got.body);
    expect(payload).toEqual({ title: "Test grubu", body: t("notif.payment_requested", { by: "Tan", amount: "₺50.00" }, "en"), url: `/groups/${group.id}?tab=payments`, tag: n.id, lang: "en" });
    expect(await until(async () => (await pushOf(n.id)) === "sent" || undefined)).toBe(true);
  });

  it("aboneliği olmayanın bildirimi kuyruğa girmez", async () => {
    const u = await user("Defne");
    await notify(null, { userId: u.id, type: "claim_approved", category: "group_activity" });
    expect((await lastNotif(u.id)).push_status).toBeNull();
  });

  it("biten abonelik (410) silinir", async () => {
    const u = await user("Mert");
    const d = device("gone");
    await subscribe(u.id, (await createSession(u.id)).token, d.sub, "tr");
    await notify(null, { userId: u.id, type: "claim_approved", category: "group_activity" });
    const n = await lastNotif(u.id);
    await flushPush();
    expect(await until(async () => (await pushOf(n.id)) === "failed" || undefined)).toBe(true);
    expect((await pool.query(`select 1 from push_subscriptions where endpoint=$1`, [d.sub.endpoint])).rowCount).toBe(0);
  });

  it("hatırlatma gece gönderilmez, sabah gider; ödeme bildirimleri beklemez", async () => {
    const u = await user("Can");
    const d = device();
    await subscribe(u.id, (await createSession(u.id)).token, d.sub, "tr");
    const zoneAt = (hour: number) => {
      let h = (hour - new Date().getUTCHours()) % 24;
      if (h > 14) h -= 24;
      if (h < -12) h += 24;
      return h === 0 ? "Etc/GMT" : h > 0 ? `Etc/GMT-${h}` : `Etc/GMT+${-h}`; // Etc/GMT-3 = UTC+3
    };
    await pool.query(`update users set timezone=$2 where id=$1`, [u.id, zoneAt(3)]);
    await notify(null, { userId: u.id, type: "reminder", category: "reminders", data: { amount_minor: 1000, currency: "TRY", to: "Tan", group: "Ev" } });
    const night = await lastNotif(u.id);
    await notify(null, { userId: u.id, type: "payment_confirmed", category: "payment_updates", data: { amount_minor: 1000, currency: "TRY" } });
    const pay = await lastNotif(u.id);
    await flushPush();
    expect(await until(async () => (await pushOf(pay.id)) === "sent" || undefined)).toBe(true);
    expect(await pushOf(night.id)).toBe("pending");
    await pool.query(`update users set timezone=$2 where id=$1`, [u.id, zoneAt(12)]);
    await flushPush();
    expect(await until(async () => (await pushOf(night.id)) === "sent" || undefined)).toBe(true);
  });

  it("çıkış yapılınca o cihaza bildirim gitmez; kayıtsız cihaz kendiliğinden kaydedilmez", async () => {
    const u = await user("Zeynep");
    const d = device();
    const s = await createSession(u.id);
    await subscribe(u.id, s.token, d.sub, "tr");
    await destroySession(s.token);
    expect((await pool.query(`select 1 from push_subscriptions where endpoint=$1`, [d.sub.endpoint])).rowCount).toBe(0);
    const s2 = await createSession(u.id);
    expect(await refresh(u.id, s2.token, d.sub, "tr")).toEqual({ registered: false });
    expect(await replace(u.id, s2.token, d.sub.endpoint, device().sub, "tr")).toEqual({ registered: false });
  });

  it("abonelik yenilenince kayıt taşınır; aynı cihazda başka hesap girerse cihaz yeni hesaba geçer", async () => {
    const a = await user("Tan"), b = await user("Defne");
    const sa = await createSession(a.id), sb = await createSession(b.id);
    const d1 = device(), d2 = device();
    await subscribe(a.id, sa.token, d1.sub, "tr");
    expect(await replace(a.id, sa.token, d1.sub.endpoint, d2.sub, "de")).toEqual({ registered: true });
    expect(await refresh(a.id, sa.token, d2.sub, "de")).toEqual({ registered: true });
    await subscribe(b.id, sb.token, d2.sub, "tr");
    expect(await refresh(a.id, sa.token, d2.sub, "tr")).toEqual({ registered: false });
    expect(await unsubscribe(b.id, d2.sub.endpoint)).toEqual({ registered: false });
    expect((await pool.query(`select 1 from push_subscriptions where endpoint=$1`, [d2.sub.endpoint])).rowCount).toBe(0);
  });

  it("geçersiz abonelik reddedilir", async () => {
    const u = await user("Mert");
    const s = await createSession(u.id);
    await expect(subscribe(u.id, s.token, { ...device().sub, endpoint: "https://evil.example/push" }, "tr")).rejects.toThrow("push_endpoint_invalid");
    await expect(subscribe(u.id, s.token, { endpoint: `${origin}/x`, keys: { p256dh: "kisa", auth: "x" } }, "tr")).rejects.toThrow("invalid_input");
    await expect(subscribe(u.id, "baskasinin-oturumu-000000000", device().sub, "tr")).rejects.toThrow("auth_required");
  });
});
