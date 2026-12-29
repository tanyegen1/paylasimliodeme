import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { requireSecret } from "./env";

/**
 * TOTP (RFC 6238; HMAC-SHA1, 6 hane, 30 sn) — Google Authenticator, Microsoft Authenticator, 1Password vb. ile uyumlu.
 * Gizli anahtar veritabanında AES-256-GCM ile şifreli durur; şifreleme anahtarı APP_SECRET'tan türetilir.
 */
export const TOTP = { digits: 6, period: 30, window: 1 };
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new Error("base32");
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const newTotpSecret = () => base32Encode(randomBytes(20));

/** RFC 4226 HOTP: verilen adım için kod. */
export function hotp(secret: Buffer, counter: number, digits = TOTP.digits): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", secret).update(msg).digest();
  const off = h[h.length - 1]! & 15;
  const bin = ((h[off]! & 0x7f) << 24) | (h[off + 1]! << 16) | (h[off + 2]! << 8) | h[off + 3]!;
  return String(bin % 10 ** digits).padStart(digits, "0");
}
export const stepAt = (ms = Date.now()) => Math.floor(ms / 1000 / TOTP.period);

/** Kod geçerliyse eşleşen adımı döndürür (saat kayması için ±1 adım). Biçim bozuksa ya da tutmazsa null. */
export function matchTotp(secretB32: string, code: string, ms = Date.now()): number | null {
  const c = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const key = base32Decode(secretB32);
  const now = stepAt(ms);
  let found: number | null = null;
  for (let d = -TOTP.window; d <= TOTP.window; d++) {
    // Hepsi denenir (zamanlama farkı olmasın).
    if (timingSafeEqual(Buffer.from(hotp(key, now + d)), Buffer.from(c))) found ??= now + d;
  }
  return found;
}

export function otpauthUri(secretB32: string, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${TOTP.digits}&period=${TOTP.period}`;
}

// ---- şifreleme
const key = () => createHash("sha256").update("totp-secret-v1:" + requireSecret()).digest();
export function sealSecret(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${enc.toString("base64url")}`;
}
export function openSecret(sealed: string): string | null {
  const [v, iv, tag, enc] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !enc) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(enc, "base64url")), d.final()]).toString("utf8");
  } catch { return null; }
}

// ---- kurtarma kodları: 10 karakter (50 bit), "abcde-fghij" biçiminde gösterilir
export function newRecoveryCode(): string {
  const s = base32Encode(randomBytes(7)).slice(0, 10).toLowerCase();
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}
export const normalizeRecovery = (c: string) => String(c ?? "").toLowerCase().replace(/[^a-z2-7]/g, "");
export const hashRecovery = (c: string) => createHash("sha256").update("recovery:" + normalizeRecovery(c)).digest("hex");
