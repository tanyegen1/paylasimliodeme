import "server-only";
import QRCode from "qrcode";
import { q, q1, tx, type Db } from "./db";
import { AppError } from "./errors";
import { hashToken, newToken } from "./tokens";
import { audit } from "./audit";
import { brand } from "@/config/brand";
import { hashRecovery, matchTotp, newRecoveryCode, newTotpSecret, normalizeRecovery, openSecret, otpauthUri, sealSecret } from "./totp";

/**
 * İki adımlı doğrulama (doğrulama uygulaması + kurtarma kodları).
 * Açıksa her oturum açma yolunda (e-posta/parola, parola sıfırlama, Google/Apple) ikinci adım istenir; parola doğru olsa da
 * oturum ancak geçerli kodla açılır. Bir kod (aynı 30 sn adımı) ikinci kez kabul edilmez; kurtarma kodları tek kullanımlıktır.
 */
export const TWOFA = { recoveryCodes: 10, challengeMinutes: 10, challengeAttempts: 5, setupMinutes: 15 };

export async function twoFactorStatus(userId: string) {
  const r = await q1<{ enabled: boolean; left: number }>(
    `select totp_enabled_at is not null as enabled,
            (select count(*)::int from user_recovery_codes where user_id=$1 and used_at is null) as left
       from users where id=$1`, [userId]);
  return { enabled: !!r?.enabled, recoveryLeft: r?.left ?? 0 };
}
export async function requiresTwoFactor(userId: string): Promise<boolean> {
  return !!(await q1(`select 1 from users where id=$1 and totp_enabled_at is not null and totp_secret_enc is not null`, [userId]));
}

// ---------------------------------------------------------------- Kurulum

/** Yeni anahtar üretir (henüz açılmaz); QR ve elle girilecek anahtar döner. */
export async function beginSetup(userId: string): Promise<{ secret: string; qr: string; uri: string }> {
  const u = await q1<{ email: string | null; display_name: string; is_guest: boolean; enabled: boolean }>(
    `select email, display_name, is_guest, totp_enabled_at is not null as enabled from users where id=$1 and deleted_at is null`, [userId]);
  if (!u) throw new AppError("not_found", 404);
  if (u.is_guest) throw new AppError("twofa_guest");
  if (u.enabled) throw new AppError("twofa_already_on");
  const secret = newTotpSecret();
  await q(`update users set totp_pending_enc=$2, totp_pending_at=now() where id=$1`, [userId, sealSecret(secret)]);
  const uri = otpauthUri(secret, u.email ?? u.display_name, brand.name);
  const qr = await QRCode.toDataURL(uri, { margin: 1, width: 240, errorCorrectionLevel: "M" });
  return { secret, qr, uri };
}

/** Uygulamadaki kodla kurulumu onaylar; açar ve kurtarma kodlarını (yalnızca bu kez) döndürür. */
export async function confirmSetup(userId: string, code: string): Promise<string[]> {
  return tx(async (db) => {
    const u = await q1<{ pending: string | null; fresh: boolean; enabled: boolean }>(
      `select totp_pending_enc as pending, totp_pending_at > now() - interval '${TWOFA.setupMinutes} minutes' as fresh,
              totp_enabled_at is not null as enabled from users where id=$1 for update`, [userId], db);
    if (!u) throw new AppError("not_found", 404);
    if (u.enabled) throw new AppError("twofa_already_on");
    const secret = u.pending && u.fresh ? openSecret(u.pending) : null;
    if (!secret) throw new AppError("twofa_setup_expired");
    const step = matchTotp(secret, code);
    if (step === null) throw new AppError("twofa_code_wrong");
    await db.query(
      `update users set totp_secret_enc=totp_pending_enc, totp_enabled_at=now(), totp_last_step=$2, totp_pending_enc=null, totp_pending_at=null where id=$1`,
      [userId, step]);
    const codes = await replaceRecoveryCodes(db, userId);
    await audit(db, { userId, type: "account.2fa_enabled" });
    return codes;
  });
}

async function replaceRecoveryCodes(db: Db, userId: string): Promise<string[]> {
  const codes = Array.from({ length: TWOFA.recoveryCodes }, newRecoveryCode);
  await db.query(`delete from user_recovery_codes where user_id=$1`, [userId]);
  for (const c of codes) await db.query(`insert into user_recovery_codes (user_id, code_hash) values ($1,$2)`, [userId, hashRecovery(c)]);
  return codes;
}

// ---------------------------------------------------------------- Kod denetimi

/**
 * Uygulama kodu ya da kurtarma kodu. Uygulama kodu son kullanılan adımdan sonraki bir adıma ait olmalı (tekrar oynatma engeli).
 * Geçerliyse "totp" | "recovery", değilse null. Kurtarma kodu kullanılınca yanar.
 */
async function consumeCode(db: Db, userId: string, code: string): Promise<"totp" | "recovery" | null> {
  const u = await q1<{ sealed: string | null; last: string | null }>(
    `select totp_secret_enc as sealed, totp_last_step as last from users where id=$1 and totp_enabled_at is not null for update`, [userId], db);
  if (!u?.sealed) return null;
  const raw = String(code ?? "").trim();
  if (/^\d[\d\s]{4,8}$/.test(raw)) {
    const secret = openSecret(u.sealed);
    const step = secret ? matchTotp(secret, raw) : null;
    if (step === null || (u.last !== null && step <= Number(u.last))) return null;
    await db.query(`update users set totp_last_step=$2 where id=$1`, [userId, step]);
    return "totp";
  }
  if (normalizeRecovery(raw).length !== 10) return null;
  const r = await db.query(
    `update user_recovery_codes set used_at=now() where user_id=$1 and code_hash=$2 and used_at is null returning id`, [userId, hashRecovery(raw)]);
  return r.rowCount ? "recovery" : null;
}

/** Profil'den kapatma: geçerli kod (ya da kurtarma kodu) gerekir. */
export async function disableTwoFactor(userId: string, code: string): Promise<void> {
  await tx(async (db) => {
    const kind = await consumeCode(db, userId, code);
    if (!kind) throw new AppError("twofa_code_wrong");
    await db.query(`update users set totp_secret_enc=null, totp_enabled_at=null, totp_last_step=null, totp_pending_enc=null, totp_pending_at=null where id=$1`, [userId]);
    await db.query(`delete from user_recovery_codes where user_id=$1`, [userId]);
    await db.query(`delete from login_challenges where user_id=$1`, [userId]);
    await audit(db, { userId, type: "account.2fa_disabled", data: { via: kind } });
  });
}

/** Yeni kurtarma kodları (eskiler geçersiz olur). Geçerli kod gerekir. */
export async function regenerateRecoveryCodes(userId: string, code: string): Promise<string[]> {
  return tx(async (db) => {
    const kind = await consumeCode(db, userId, code);
    if (!kind) throw new AppError("twofa_code_wrong");
    const codes = await replaceRecoveryCodes(db, userId);
    await audit(db, { userId, type: "account.2fa_recovery_regenerated" });
    return codes;
  });
}

// ---------------------------------------------------------------- Giriş adımı

/** Parola (ya da Google/Apple) doğrulandı; ikinci adım için kısa ömürlü belirteç. Çerezle tarayıcıya verilir. */
export async function createChallenge(userId: string, next: string): Promise<string> {
  const token = newToken();
  await q(`delete from login_challenges where created_at < now() - interval '${TWOFA.challengeMinutes} minutes' or user_id=$1`, [userId]);
  await q(`insert into login_challenges (token_hash, user_id, next_path) values ($1,$2,$3)`, [hashToken(token), userId, next]);
  return token;
}

export async function challengeInfo(token: string | undefined): Promise<{ userId: string; next: string } | null> {
  if (!token || token.length < 20) return null;
  const r = await q1<{ user_id: string; next_path: string }>(
    `select user_id, next_path from login_challenges where token_hash=$1 and created_at > now() - interval '${TWOFA.challengeMinutes} minutes'
       and attempts < ${TWOFA.challengeAttempts}`, [hashToken(token)]);
  return r ? { userId: r.user_id, next: r.next_path } : null;
}

/** İkinci adımı doğrular. Başarılıysa belirteç silinir ve kullanıcı döner; değilse deneme sayılır (5'te belirteç yanar). */
export async function completeChallenge(token: string | undefined, code: string): Promise<{ userId: string; next: string; via: "totp" | "recovery" }> {
  if (!token || token.length < 20) throw new AppError("twofa_expired");
  const r = await tx(async (db) => {
    const ch = await q1<{ user_id: string; next_path: string; attempts: number }>(
      `select user_id, next_path, attempts from login_challenges where token_hash=$1 and created_at > now() - interval '${TWOFA.challengeMinutes} minutes' for update`,
      [hashToken(token)], db);
    if (!ch || ch.attempts >= TWOFA.challengeAttempts) return { ok: false as const, code: "twofa_expired" };
    const via = await consumeCode(db, ch.user_id, code);
    if (!via) {
      // Deneme sayısı kalıcı olsun diye işlem hata fırlatmadan tamamlanır; hata dışarıda verilir.
      await db.query(`update login_challenges set attempts=attempts+1 where token_hash=$1`, [hashToken(token)]);
      return { ok: false as const, code: ch.attempts + 1 >= TWOFA.challengeAttempts ? "twofa_expired" : "twofa_code_wrong" };
    }
    await db.query(`delete from login_challenges where token_hash=$1`, [hashToken(token)]);
    await audit(db, { userId: ch.user_id, type: "account.2fa_login", data: { via } });
    return { ok: true as const, userId: ch.user_id, next: ch.next_path, via };
  });
  if (!r.ok) throw new AppError(r.code);
  return { userId: r.userId, next: r.next, via: r.via };
}
