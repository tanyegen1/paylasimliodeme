import "server-only";
import { pool, q, q1, tx } from "./db";
import { env } from "./env";
import { AppError } from "./errors";
import { emailSchema, hashPassword, parse, passwordSchema } from "./auth";
import { emailEnabled, layout, sendEmail } from "./email";
import { hashToken, newToken } from "./tokens";
import { audit } from "./audit";
import { log } from "./log";
import { brand } from "@/config/brand";
import { isRtl, t, type Locale } from "@/lib/i18n";

/**
 * Parola sıfırlama ve e-posta doğrulama bağlantıları.
 * Bağlantılar tek kullanımlık ve sürelidir; veritabanında yalnızca belirtecin özeti tutulur.
 * Sıfırlama isteği, hesap olsun olmasın aynı yanıtı verir (hangi e-postanın kayıtlı olduğu öğrenilemez).
 */
export const RESET_MINUTES = 30;
export const VERIFY_DAYS = 3;
const PER_HOUR = 3; // kişi başına saatte en fazla bu kadar e-posta (başkasının kutusunu doldurmayı engeller)

function mail(kind: "reset" | "verify", locale: Locale, name: string, link: string) {
  const p = { brand: brand.name, name, minutes: RESET_MINUTES, days: VERIFY_DAYS };
  const body = layout({
    lang: locale, dir: isRtl(locale) ? "rtl" : "ltr", brand: brand.name,
    heading: t(`email.${kind}Heading`, p, locale), body: t(`email.${kind}Body`, p, locale),
    button: t(`email.${kind}Button`, p, locale), link, footer: t(`email.${kind}Footer`, p, locale),
  });
  return { subject: t(`email.${kind}Subject`, p, locale), ...body };
}

async function issue(userId: string, email: string, purpose: "reset" | "verify") {
  const token = newToken();
  const ok = await tx(async (db) => {
    // Kullanıcı satırı kilitlenir: aynı anda gelen istekler saatlik sınırı birlikte aşamaz.
    await db.query(`select 1 from users where id=$1 for update`, [userId]);
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int n from email_tokens where user_id=$1 and purpose=$2 and created_at > now() - interval '1 hour'`, [userId, purpose]);
    if (rows[0].n >= PER_HOUR) return false;
    // Yeni bağlantı eskilerini geçersiz kılar.
    await db.query(`update email_tokens set used_at=now() where user_id=$1 and purpose=$2 and used_at is null`, [userId, purpose]);
    await db.query(
      `insert into email_tokens (user_id, purpose, token_hash, email, expires_at) values ($1,$2,$3,$4, now() + $5::interval)`,
      [userId, purpose, hashToken(token), email, purpose === "reset" ? `${RESET_MINUTES} minutes` : `${VERIFY_DAYS} days`]);
    return true;
  });
  return ok ? token : null;
}

/** Yanıt hemen döner; arama ve gönderim arka planda yapılır (yanıt süresinden de hesap varlığı anlaşılmasın). */
export function requestPasswordReset(rawEmail: string, locale: Locale) {
  if (!emailEnabled()) throw new AppError("email_unavailable", 503);
  const email = parse(emailSchema, rawEmail, "email_invalid");
  void (async () => {
    const u = await q1<{ id: string; display_name: string; email: string }>(
      `select id, display_name, email from users where lower(email)=$1 and deleted_at is null and not is_guest`, [email]);
    if (!u) return;
    const token = await issue(u.id, u.email, "reset");
    if (!token) return;
    const ok = await sendEmail({ to: u.email, ...mail("reset", locale, u.display_name, `${env.appUrl}/reset/${token}`) });
    await audit(pool, { userId: u.id, type: ok ? "account.reset_email_sent" : "account.reset_email_failed" });
  })().catch((e) => log.error("reset_request_failed", e));
}

type TokenRow = { id: string; user_id: string; email: string; display_name: string };
async function findToken(token: string, purpose: "reset" | "verify"): Promise<TokenRow | null> {
  if (!token || token.length < 20 || token.length > 100) return null;
  return q1<TokenRow>(
    `select t.id, t.user_id, t.email, u.display_name from email_tokens t join users u on u.id=t.user_id
     where t.token_hash=$1 and t.purpose=$2 and t.used_at is null and t.expires_at > now()
       and u.deleted_at is null and lower(u.email)=lower(t.email)`, [hashToken(token), purpose]);
}

/** Sıfırlama sayfası için: bağlantı geçerli mi? Yalnızca ad döner. */
export async function resetTokenInfo(token: string) {
  const r = await findToken(token, "reset");
  return r ? { name: r.display_name } : null;
}

/**
 * Yeni parolayı kaydeder, bağlantıyı kullanılmış sayar, tüm oturumları kapatır.
 * Bağlantı e-postaya geldiği için adres de doğrulanmış olur.
 */
export async function resetPassword(token: string, password: string): Promise<string> {
  const pw = parse(passwordSchema, password, "password_short");
  const hash = await hashPassword(pw);
  return tx(async (db) => {
    const r = await q1<{ id: string; user_id: string }>(
      `select t.id, t.user_id from email_tokens t join users u on u.id=t.user_id
       where t.token_hash=$1 and t.purpose='reset' and t.used_at is null and t.expires_at > now()
         and u.deleted_at is null and lower(u.email)=lower(t.email) for update of t`, [hashToken(token)], db);
    if (!r) throw new AppError("link_invalid", 410);
    await db.query(`update email_tokens set used_at=now() where user_id=$1 and purpose='reset' and used_at is null`, [r.user_id]);
    await db.query(`update users set password_hash=$2, email_verified_at=coalesce(email_verified_at, now()) where id=$1`, [r.user_id, hash]);
    await db.query(`delete from sessions where user_id=$1`, [r.user_id]);
    await audit(db, { userId: r.user_id, type: "account.password_reset" });
    return r.user_id;
  });
}

/** Doğrulama e-postası. Gönderilemezse ya da sınır dolduysa false döner. */
export async function sendVerification(userId: string, locale: Locale): Promise<boolean> {
  if (!emailEnabled()) return false;
  const u = await q1<{ email: string | null; display_name: string; email_verified_at: Date | null }>(
    `select email, display_name, email_verified_at from users where id=$1 and deleted_at is null`, [userId]);
  if (!u?.email || u.email_verified_at) return false;
  const token = await issue(userId, u.email, "verify");
  if (!token) throw new AppError("rate_limited", 429);
  return sendEmail({ to: u.email, ...mail("verify", locale, u.display_name, `${env.appUrl}/verify/${token}`) });
}
/** Kayıttan hemen sonra: kaydı bekletmez, hata kaydı bozmaz. */
export function sendVerificationLater(userId: string, locale: Locale) {
  if (!emailEnabled()) return;
  void sendVerification(userId, locale).catch((e) => log.error("verify_send_failed", e));
}

export async function verifyTokenInfo(token: string) {
  const r = await findToken(token, "verify");
  return r ? { email: r.email } : null;
}
export async function verifyEmail(token: string) {
  await tx(async (db) => {
    const r = await q1<{ id: string; user_id: string }>(
      `select t.id, t.user_id from email_tokens t join users u on u.id=t.user_id
       where t.token_hash=$1 and t.purpose='verify' and t.used_at is null and t.expires_at > now()
         and u.deleted_at is null and lower(u.email)=lower(t.email) for update of t`, [hashToken(token)], db);
    if (!r) throw new AppError("link_invalid", 410);
    await db.query(`update email_tokens set used_at=now() where id=$1`, [r.id]);
    await db.query(`update users set email_verified_at=coalesce(email_verified_at, now()) where id=$1`, [r.user_id]);
    await audit(db, { userId: r.user_id, type: "account.email_verified" });
  });
}

export async function emailStatus(userId: string) {
  const u = await q1<{ email_verified_at: Date | null }>(`select email_verified_at from users where id=$1`, [userId]);
  return { enabled: emailEnabled(), verified: !!u?.email_verified_at };
}

/** Süresi geçmiş bağlantılar bir gün sonra silinir. */
export async function cleanupEmailTokens() {
  await q(`delete from email_tokens where expires_at < now() - interval '1 day'`);
}
