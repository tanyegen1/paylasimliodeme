import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import { pool } from "@/server/db";
import { env } from "@/server/env";
import { createSession, login } from "@/server/auth";
import { emailEnabled } from "@/server/email";
import { requestPasswordReset, resetPassword, resetTokenInfo, sendVerification, verifyEmail, verifyTokenInfo } from "@/server/account-email";
import { createExpense, deleteExpense, updateExpense } from "@/server/expenses";
import { createGroup, updateGroupSettings } from "@/server/groups";
import { createRule, runRecurring } from "@/server/recurring";
import { saveAttachment, writeAttachment } from "@/server/storage";
import { financeCurrencies, personalFinances } from "@/server/finances";
import { buckets, changePct, isIsoDate, niceMax, periodRange, periodStart, shiftPeriod } from "@/lib/periods";
import { equalExpense, groupWith, user } from "./helpers";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(64)]);

// Sahte e-posta servisi (Resend ile aynı istek biçimi). Gelen istekleri kaydeder.
let server: Server;
const mails: { headers: Record<string, string | string[] | undefined>; body: { from: string; to: string[]; subject: string; text: string; html: string } }[] = [];
beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      if (req.method === "POST" && req.url === "/emails") {
        mails.push({ headers: req.headers, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ id: "test" }));
      } else { res.statusCode = 404; res.end(); }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.EMAIL_TEST_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(env, { emailProvider: "resend", resendKey: "re_test_key", emailFrom: "Payda <bildirim@paydatr.test>" });
});
afterAll(async () => {
  delete process.env.EMAIL_TEST_BASE_URL;
  Object.assign(env, { emailProvider: "none", resendKey: "", emailFrom: "" });
  await new Promise((r) => server.close(r));
  await pool.end();
});
async function until<T>(fn: () => T | undefined | Promise<T | undefined>, ms = 5000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("zaman aşımı");
    await new Promise((r) => setTimeout(r, 30));
  }
}
const mailTo = (email: string, kind: "reset" | "verify") => mails.find((m) => m.body.to[0] === email && m.body.text.includes(`/${kind}/`));
const tokenIn = (text: string, kind: "reset" | "verify") => text.match(new RegExp(`/${kind}/([A-Za-z0-9_-]+)`))![1];

describe("E-posta: parola sıfırlama", () => {
  it("sağlayıcı tanımlı değilse kapalıdır", () => {
    const saved = env.resendKey;
    env.resendKey = "";
    expect(emailEnabled()).toBe(false);
    expect(() => requestPasswordReset("tan@ornek.test", "tr")).toThrow();
    env.resendKey = saved;
  });

  it("kayıtlı e-postaya tek kullanımlık bağlantı gider; parola değişir, oturumlar kapanır, adres doğrulanır", async () => {
    const u = await user("Tan");
    const s = await createSession(u.id);
    requestPasswordReset(u.email!.toUpperCase(), "tr");
    const m = await until(() => mailTo(u.email!, "reset"));
    expect(m.headers.authorization).toBe("Bearer re_test_key");
    expect(m.body.from).toBe("Payda <bildirim@paydatr.test>");
    expect(m.body.subject).toContain("Payda");
    expect(m.body.html).toContain("http://localhost:3000/reset/");
    const token = tokenIn(m.body.text, "reset");
    expect(await resetTokenInfo(token)).toEqual({ name: "Tan" });
    // Veritabanında belirtecin kendisi değil özeti tutulur.
    expect((await pool.query(`select 1 from email_tokens where token_hash=$1`, [token])).rowCount).toBe(0);

    await expect(resetPassword(token, "kisa")).rejects.toMatchObject({ code: "password_short" });
    const id = await resetPassword(token, "yeni-parola-987");
    expect(id).toBe(u.id);
    expect(s.token).toBeTruthy();
    expect((await pool.query(`select 1 from sessions where user_id=$1`, [u.id])).rowCount).toBe(0);
    expect((await login({ email: u.email!, password: "yeni-parola-987" })).id).toBe(u.id);
    await expect(login({ email: u.email!, password: "parola-12345" })).rejects.toMatchObject({ code: "login_failed" });
    expect((await pool.query(`select email_verified_at from users where id=$1`, [u.id])).rows[0].email_verified_at).not.toBeNull();
    // İkinci kullanım reddedilir.
    await expect(resetPassword(token, "baska-parola-123")).rejects.toMatchObject({ code: "link_invalid" });
    expect(await resetTokenInfo(token)).toBeNull();
  });

  it("kayıtlı olmayan e-postada aynı yanıt, e-posta gitmez; misafir hesaba da gitmez", async () => {
    const before = mails.length;
    expect(() => requestPasswordReset("olmayan-kisi@ornek.test", "tr")).not.toThrow();
    expect(() => requestPasswordReset("gecersiz", "tr")).toThrow();
    await new Promise((r) => setTimeout(r, 300));
    expect(mails.length).toBe(before);
  });

  it("yeni bağlantı eskisini geçersiz kılar; süresi geçen bağlantı çalışmaz; saatte en fazla 3 e-posta", async () => {
    const u = await user("Zeynep");
    requestPasswordReset(u.email!, "en");
    const first = await until(() => mailTo(u.email!, "reset"));
    expect(first.body.subject).toMatch(/Reset your Payda password/);
    const t1 = tokenIn(first.body.text, "reset");
    requestPasswordReset(u.email!, "tr");
    await until(() => mails.filter((m) => m.body.to[0] === u.email).length === 2 || undefined);
    const t2 = tokenIn(mails.filter((m) => m.body.to[0] === u.email)[1].body.text, "reset");
    expect(await resetTokenInfo(t1)).toBeNull();
    expect(await resetTokenInfo(t2)).not.toBeNull();
    await pool.query(`update email_tokens set expires_at = now() - interval '1 minute' where user_id=$1`, [u.id]);
    await expect(resetPassword(t2, "yeni-parola-987")).rejects.toMatchObject({ code: "link_invalid" });
    requestPasswordReset(u.email!, "tr");
    requestPasswordReset(u.email!, "tr");
    await new Promise((r) => setTimeout(r, 400));
    expect(mails.filter((m) => m.body.to[0] === u.email).length).toBe(3);
  });

  it("e-posta adresi değiştiyse eski adrese giden bağlantı çalışmaz", async () => {
    const u = await user("Can");
    requestPasswordReset(u.email!, "tr");
    const token = tokenIn((await until(() => mailTo(u.email!, "reset"))).body.text, "reset");
    await pool.query(`update users set email=$2 where id=$1`, [u.id, `yeni-${u.email}`]);
    await expect(resetPassword(token, "yeni-parola-987")).rejects.toMatchObject({ code: "link_invalid" });
  });
});

describe("E-posta doğrulama", () => {
  it("bağlantıyla doğrulanır, tekrar gönderilmez; Arapça e-posta sağdan sola", async () => {
    const u = await user("Defne");
    expect(await sendVerification(u.id, "ar")).toBe(true);
    const m = await until(() => mailTo(u.email!, "verify"));
    expect(m.body.html).toContain('dir="rtl"');
    const token = tokenIn(m.body.text, "verify");
    expect(await verifyTokenInfo(token)).toEqual({ email: u.email });
    await verifyEmail(token);
    expect((await pool.query(`select email_verified_at from users where id=$1`, [u.id])).rows[0].email_verified_at).not.toBeNull();
    await expect(verifyEmail(token)).rejects.toMatchObject({ code: "link_invalid" });
    expect(await sendVerification(u.id, "tr")).toBe(false); // zaten doğrulanmış
  });
  it("misafir hesaba (e-postası yok) doğrulama gitmez", async () => {
    const g = await user("Mert", false);
    expect(await sendVerification(g.id, "tr")).toBe(false);
  });
});

describe("Harcamaya belge ekleme ve grup kuralı", () => {
  it("varsayılan kapalı: belgesiz harcama eklenir; belge eklenip kaldırılabilir", async () => {
    const { group, users, m, ids } = await groupWith(["Tan", "Zeynep"]);
    expect(group.require_attachment).toBe(false);
    const id = await createExpense(group.id, users[0].id, equalExpense(10000, m.Tan, ids));
    const doc = await saveAttachment(group.id, users[0].id, "document", PNG);
    await updateExpense(group.id, users[0].id, id, { ...equalExpense(10000, m.Tan, ids), attachmentId: doc.id });
    expect((await pool.query(`select attachment_id from expenses where id=$1`, [id])).rows[0].attachment_id).toBe(doc.id);
    // Alan gönderilmezse belge kalır, null gönderilirse kaldırılır.
    await updateExpense(group.id, users[0].id, id, equalExpense(12000, m.Tan, ids));
    expect((await pool.query(`select attachment_id from expenses where id=$1`, [id])).rows[0].attachment_id).toBe(doc.id);
    await updateExpense(group.id, users[0].id, id, { ...equalExpense(12000, m.Tan, ids), attachmentId: null });
    expect((await pool.query(`select attachment_id from expenses where id=$1`, [id])).rows[0].attachment_id).toBeNull();
  });

  it("kural açıkken belgesiz harcama reddedilir; fiş, tekrarlayan gider ve taslak muaf", async () => {
    const { group: first, users } = await groupWith(["Tan", "Can"]);
    const g = await createGroup(users[0].id, { name: "Şirket", type: "work", currency: "TRY", requireAttachment: true });
    expect(g.require_attachment).toBe(true);
    const me = (await pool.query(`select id from members where group_id=$1`, [g.id])).rows[0].id as string;
    await expect(createExpense(g.id, users[0].id, equalExpense(5000, me, [me]))).rejects.toMatchObject({ code: "attachment_required" });
    const doc = await saveAttachment(g.id, users[0].id, "document", PNG);
    const id = await createExpense(g.id, users[0].id, { ...equalExpense(5000, me, [me]), attachmentId: doc.id });
    await expect(updateExpense(g.id, users[0].id, id, { ...equalExpense(5000, me, [me]), attachmentId: null })).rejects.toMatchObject({ code: "attachment_required" });
    await updateExpense(g.id, users[0].id, id, equalExpense(6000, me, [me])); // belge yerinde kalır
    // Taslak (tutar bekleyen) muaf.
    await createExpense(g.id, users[0].id, equalExpense(0, me, [me]), { status: "draft" });
    // Tekrarlayan kuraldan gelen harcama muaf.
    await createRule(g.id, users[0].id, { title: "Sunucu", category: "hosting", amount: 90000, payerMemberId: me, frequency: "monthly", startDate: "2026-01-01" });
    expect(await runRecurring("2026-01-01", g.id)).toBeGreaterThan(0);
    // Başka grubun belgesi ve ödeme dekontu harcamaya bağlanamaz.
    const other = await saveAttachment(first.id, users[0].id, "document", PNG);
    await expect(createExpense(g.id, users[0].id, { ...equalExpense(5000, me, [me]), attachmentId: other.id })).rejects.toMatchObject({ status: 404 });
    const proof = await writeAttachment(g.id, users[0].id, "proof", PNG);
    await expect(createExpense(g.id, users[0].id, { ...equalExpense(5000, me, [me]), attachmentId: proof.id })).rejects.toMatchObject({ status: 404 });
  });

  it("yalnızca yönetici kuralı değiştirebilir; ayar gönderilmezse kural korunur", async () => {
    const { group, users } = await groupWith(["Tan", "Zeynep"]);
    const base = { name: group.name, simplifyDebts: true, settleSchedule: "manual" };
    await expect(updateGroupSettings(group.id, users[1].id, { ...base, requireAttachment: true })).rejects.toBeTruthy();
    await updateGroupSettings(group.id, users[0].id, { ...base, requireAttachment: true });
    await updateGroupSettings(group.id, users[0].id, base);
    expect((await pool.query(`select require_attachment from groups where id=$1`, [group.id])).rows[0].require_attachment).toBe(true);
    await updateGroupSettings(group.id, users[0].id, { ...base, requireAttachment: false });
    expect((await pool.query(`select require_attachment from groups where id=$1`, [group.id])).rows[0].require_attachment).toBe(false);
  });
});

describe("Dönem hesapları", () => {
  it("hafta pazartesi başlar; ay ve yıl sınırları doğru", () => {
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-12-08")).toBe(true);
    expect(periodStart("week", "2026-12-08")).toBe("2026-12-07"); // salı → pazartesi
    expect(periodStart("week", "2026-12-06")).toBe("2026-11-30"); // pazar → önceki pazartesi
    expect(periodStart("month", "2026-12-31")).toBe("2026-12-01");
    expect(periodStart("year", "2026-07-15")).toBe("2026-01-01");
    expect(shiftPeriod("month", "2026-01-01", -1)).toBe("2025-12-01");
    expect(shiftPeriod("month", "2026-01-01", 1)).toBe("2026-02-01");
    const r = periodRange("month", "2028-02-10");
    expect(r).toMatchObject({ from: "2028-02-01", to: "2028-03-01", prevFrom: "2028-01-01", prevTo: "2028-02-01" });
    expect(r.buckets).toHaveLength(29); // artık yıl
    expect(buckets("week", "2026-12-07")).toHaveLength(7);
    expect(buckets("year", "2026-01-01").map((b) => b.from)[11]).toBe("2026-12-01");
  });
  it("değişim yüzdesi ve eksen üst sınırı", () => {
    expect(changePct(15000, 10000)).toBe(50);
    expect(changePct(5000, 10000)).toBe(-50);
    expect(changePct(5000, 0)).toBeNull();
    expect(niceMax(0)).toBe(100);
    expect(niceMax(123456)).toBe(200000); // 1.234,56 → 2.000
    expect(niceMax(80000)).toBe(100000);
    expect(niceMax(2300000)).toBe(2500000);
  });
});

describe("Finansım", () => {
  it("yalnızca kişinin kendi payı; ödediği ayrı; silinen ve taslak hariç; para birimleri ayrı", async () => {
    const { group, users, m, ids } = await groupWith(["Tan", "Zeynep", "Can"]);
    const day = (d: string, amount: number, payer: string, members: string[], extra: Record<string, unknown> = {}) =>
      createExpense(group.id, users[0].id, { ...equalExpense(amount, payer, members), expenseDate: d, ...extra });
    await day("2026-03-02", 30000, m.Tan, ids, { category: "groceries" }); // Tan'ın payı 100
    await day("2026-03-15", 60000, m.Zeynep, [m.Tan, m.Zeynep], { category: "rent" }); // Tan 300, ödemedi
    await day("2026-03-20", 9000, m.Can, [m.Zeynep, m.Can]); // Tan yok
    const del = await day("2026-03-21", 50000, m.Tan, [m.Tan]);
    await deleteExpense(group.id, users[0].id, del);
    await createExpense(group.id, users[0].id, { ...equalExpense(0, m.Tan, [m.Tan]), expenseDate: "2026-03-22" }, { status: "draft" });
    await day("2026-02-10", 20000, m.Tan, [m.Tan], { category: "groceries" }); // önceki ay: 200
    await day("2026-03-05", 10000, m.Tan, [m.Tan], { currency: "EUR" });

    const f = await personalFinances(users[0].id, "month", "2026-03-18", "TRY");
    expect(f.total).toBe(40000);
    expect(f.paid).toBe(30000);
    expect(f.count).toBe(2);
    expect(f.prevTotal).toBe(20000);
    expect(f.change).toBe(100);
    expect(f.byCategory).toEqual([{ key: "rent", amount: 30000 }, { key: "groceries", amount: 10000 }]);
    expect(f.byGroup).toEqual([{ key: group.id, name: "Test grubu", amount: 40000 }]);
    expect(f.byBucket[1]).toBe(10000); // 2 Mart
    expect(f.byBucket[14]).toBe(30000); // 15 Mart
    expect(f.byBucket.reduce((a, b) => a + b, 0)).toBe(40000);
    expect(await financeCurrencies(users[0].id)).toEqual(["TRY", "EUR"]);
    expect((await personalFinances(users[0].id, "month", "2026-03-18", "EUR")).total).toBe(10000);
    // Zeynep kendi payını görür; Tan'ın verisi karışmaz.
    expect((await personalFinances(users[1].id, "month", "2026-03-18", "TRY")).total).toBe(10000 + 30000 + 4500);
    // Yıllık görünümde ay dilimleri.
    const y = await personalFinances(users[0].id, "year", "2026-06-01", "TRY");
    expect(y.byBucket.slice(0, 3)).toEqual([0, 20000, 40000]);
    // Hiç grubu olmayan kişi.
    const loner = await user("Mert");
    expect((await personalFinances(loner.id, "week", "2026-03-18", "TRY")).total).toBe(0);
  });
});
