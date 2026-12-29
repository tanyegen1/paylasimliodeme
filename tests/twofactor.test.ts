import { afterAll, describe, expect, it } from "vitest";
import { pool } from "@/server/db";
import { deleteAccount } from "@/server/auth";
import { base32Decode, base32Encode, hotp, matchTotp, openSecret, sealSecret, stepAt } from "@/server/totp";
import {
  beginSetup, challengeInfo, completeChallenge, confirmSetup, createChallenge, disableTwoFactor, regenerateRecoveryCodes, requiresTwoFactor, twoFactorStatus,
} from "@/server/twofactor";
import { user } from "./helpers";

afterAll(async () => { await pool.end(); });

const codeAt = (secret: string, ms: number) => hotp(base32Decode(secret), stepAt(ms));
/** Gerçek saatle bir sonraki 30 sn adımının kodu (tekrar oynatma engeline takılmamak için). */
const codeFor = (secret: string, offsetSteps = 0) => codeAt(secret, Date.now() + offsetSteps * 30_000);

async function enabled(name = "Tan") {
  const u = await user(name);
  const s = await beginSetup(u.id);
  const codes = await confirmSetup(u.id, codeFor(s.secret));
  return { u, secret: s.secret, codes };
}

describe("TOTP çekirdeği", () => {
  it("RFC 4226 / 6238 test vektörleri", () => {
    const key = Buffer.from("12345678901234567890");
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((c) => hotp(key, c))).toEqual(
      ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"]);
    expect(hotp(key, Math.floor(59 / 30), 8)).toBe("94287082"); // RFC 6238, T=59, SHA1
    expect(hotp(key, Math.floor(1111111109 / 30), 8)).toBe("07081804");
  });
  it("base32 gidiş-dönüş, ±1 adım tolerans, biçim denetimi", () => {
    const b = Buffer.from("merhaba payda 123");
    expect(base32Decode(base32Encode(b)).equals(b)).toBe(true);
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    const t = 1_700_000_000_000;
    expect(matchTotp(secret, codeAt(secret, t), t)).toBe(stepAt(t));
    expect(matchTotp(secret, codeAt(secret, t - 30_000), t)).toBe(stepAt(t) - 1);
    expect(matchTotp(secret, codeAt(secret, t - 90_000), t)).toBeNull();
    expect(matchTotp(secret, "12345", t)).toBeNull();
    expect(matchTotp(secret, "abcdef", t)).toBeNull();
  });
  it("gizli anahtar şifreli saklanır; bozulmuş veri açılmaz", () => {
    const sealed = sealSecret("JBSWY3DPEHPK3PXP");
    expect(sealed).not.toContain("JBSWY3DPEHPK3PXP");
    expect(openSecret(sealed)).toBe("JBSWY3DPEHPK3PXP");
    expect(openSecret(sealed.slice(0, -2) + "xx")).toBeNull();
  });
});

describe("İki adımlı doğrulama", () => {
  it("kurulum: yanlış kodla açılmaz; doğru kodla açılır, 10 kurtarma kodu verir, anahtar şifreli durur", async () => {
    const u = await user("Zeynep");
    const s = await beginSetup(u.id);
    expect(s.qr.startsWith("data:image/png;base64,")).toBe(true);
    expect(s.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(s.uri).toBe(`otpauth://totp/Payda%3A${encodeURIComponent(u.email!)}?secret=${s.secret}&issuer=Payda&algorithm=SHA1&digits=6&period=30`);
    await expect(confirmSetup(u.id, "000000")).rejects.toMatchObject({ code: "twofa_code_wrong" });
    expect(await requiresTwoFactor(u.id)).toBe(false);
    const codes = await confirmSetup(u.id, codeFor(s.secret));
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    expect(codes[0]).toMatch(/^[a-z2-7]{5}-[a-z2-7]{5}$/);
    expect(await requiresTwoFactor(u.id)).toBe(true);
    expect(await twoFactorStatus(u.id)).toEqual({ enabled: true, recoveryLeft: 10 });
    const row = (await pool.query(`select totp_secret_enc, totp_pending_enc from users where id=$1`, [u.id])).rows[0];
    expect(row.totp_secret_enc).not.toContain(s.secret);
    expect(row.totp_pending_enc).toBeNull();
    const stored = (await pool.query(`select code_hash from user_recovery_codes where user_id=$1`, [u.id])).rows.map((r) => r.code_hash);
    expect(stored).not.toContain(codes[0]);
    await expect(beginSetup(u.id)).rejects.toMatchObject({ code: "twofa_already_on" });
  });

  it("misafir hesapta açılamaz; süresi geçmiş kurulum onaylanamaz", async () => {
    const g = await user("Can", false);
    await expect(beginSetup(g.id)).rejects.toMatchObject({ code: "twofa_guest" });
    const u = await user("Defne");
    const s = await beginSetup(u.id);
    await pool.query(`update users set totp_pending_at=now() - interval '1 hour' where id=$1`, [u.id]);
    await expect(confirmSetup(u.id, codeFor(s.secret))).rejects.toMatchObject({ code: "twofa_setup_expired" });
  });

  it("giriş adımı: doğru kodla tamamlanır; aynı kod ikinci kez kabul edilmez; belirteç tek kullanımlık", async () => {
    const { u, secret } = await enabled("Mert");
    const t1 = await createChallenge(u.id, "/groups");
    expect(await challengeInfo(t1)).toEqual({ userId: u.id, next: "/groups" });
    // Kurulumda kullanılan kod (aynı adım) girişte yeniden kullanılamaz.
    await expect(completeChallenge(t1, codeFor(secret))).rejects.toMatchObject({ code: "twofa_code_wrong" });
    const r = await completeChallenge(t1, codeFor(secret, 1));
    expect(r).toEqual({ userId: u.id, next: "/groups", via: "totp" });
    await expect(completeChallenge(t1, codeFor(secret, 1))).rejects.toMatchObject({ code: "twofa_expired" });
    const t2 = await createChallenge(u.id, "/");
    await expect(completeChallenge(t2, codeFor(secret, 1))).rejects.toMatchObject({ code: "twofa_code_wrong" }); // tekrar oynatma
  });

  it("5 yanlış denemede belirteç yanar; süresi dolmuş belirteç geçersiz", async () => {
    const { u, secret } = await enabled("Tan");
    const t = await createChallenge(u.id, "/");
    for (let i = 0; i < 4; i++) await expect(completeChallenge(t, "111111")).rejects.toMatchObject({ code: "twofa_code_wrong" });
    await expect(completeChallenge(t, "111111")).rejects.toMatchObject({ code: "twofa_expired" });
    await expect(completeChallenge(t, codeFor(secret, 1))).rejects.toMatchObject({ code: "twofa_expired" });
    expect(await challengeInfo(t)).toBeNull();
    const t2 = await createChallenge(u.id, "/");
    await pool.query(`update login_challenges set created_at=now() - interval '11 minutes' where user_id=$1`, [u.id]);
    await expect(completeChallenge(t2, codeFor(secret, 1))).rejects.toMatchObject({ code: "twofa_expired" });
    await expect(completeChallenge(undefined, "123456")).rejects.toMatchObject({ code: "twofa_expired" });
  });

  it("kurtarma kodu: büyük harf/boşlukla da kabul edilir, tek kullanımlık; yenileri eskileri geçersiz kılar", async () => {
    const { u, secret, codes } = await enabled("Zeynep");
    const t = await createChallenge(u.id, "/");
    const r = await completeChallenge(t, ` ${codes[0]!.toUpperCase().replace("-", " ")} `);
    expect(r.via).toBe("recovery");
    expect((await twoFactorStatus(u.id)).recoveryLeft).toBe(9);
    const t2 = await createChallenge(u.id, "/");
    await expect(completeChallenge(t2, codes[0]!)).rejects.toMatchObject({ code: "twofa_code_wrong" });
    const fresh = await regenerateRecoveryCodes(u.id, codeFor(secret, 1));
    expect((await twoFactorStatus(u.id)).recoveryLeft).toBe(10);
    await expect(completeChallenge(t2, codes[1]!)).rejects.toMatchObject({ code: "twofa_code_wrong" });
    expect((await completeChallenge(t2, fresh[0]!)).via).toBe("recovery");
  });

  it("kapatma kod ister; kapatınca kurtarma kodları ve bekleyen girişler silinir; hesap silinince her şey gider", async () => {
    const { u, secret, codes } = await enabled("Defne");
    await expect(disableTwoFactor(u.id, "000000")).rejects.toMatchObject({ code: "twofa_code_wrong" });
    await createChallenge(u.id, "/");
    await disableTwoFactor(u.id, codes[3]!);
    expect(await twoFactorStatus(u.id)).toEqual({ enabled: false, recoveryLeft: 0 });
    expect((await pool.query(`select count(*)::int n from login_challenges where user_id=$1`, [u.id])).rows[0].n).toBe(0);
    void secret;

    const x = await enabled("Can");
    await createChallenge(x.u.id, "/");
    await deleteAccount(x.u.id);
    const row = (await pool.query(`select totp_secret_enc, totp_enabled_at from users where id=$1`, [x.u.id])).rows[0];
    expect(row).toEqual({ totp_secret_enc: null, totp_enabled_at: null });
    expect((await pool.query(`select count(*)::int n from user_recovery_codes where user_id=$1`, [x.u.id])).rows[0].n).toBe(0);
  });
});
