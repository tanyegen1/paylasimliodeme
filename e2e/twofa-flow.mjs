// İki adımlı doğrulama: Profil'den kurulum (karekod + elle anahtar), kurtarma kodları, parolayla girişte ikinci adım,
// kurtarma koduyla giriş, Google ile girişte de ikinci adım, doğrudan /login/2fa'ya girilemez, kapatma, Arapça yerleşim.
// Sunucu test:e2e:social ile aynı ayarlarla açık olmalı (sahte Google için OAUTH_TEST_BASE_URL=http://127.0.0.1:9790 ve sahte anahtarlar).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { createHmac } from "node:crypto";
import { startFakeOidc } from "./fake-oidc.mjs";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = new URL("./screenshots/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const ok = (m) => console.log("✓", m);
const see = (p, t) => p.getByText(t, { exact: false }).first().waitFor();
const stamp = Date.now();
const errors = [];

// RFC 6238 (SHA1, 6 hane, 30 sn) — doğrulama uygulamasının yaptığı hesap
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const b32 = (s) => { let bits = 0, v = 0; const o = []; for (const c of s.replace(/\s/g, "")) { v = (v << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { o.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(o); };
const totp = (secret, offset = 0) => {
  const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset));
  const h = createHmac("sha1", b32(secret)).update(m).digest(); const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, "0");
};

const fake = await startFakeOidc({ port: 9790 });
const browser = await chromium.launch();
const mk = async (opts = { viewport: { width: 420, height: 900 }, deviceScaleFactor: 1 }, locale = "tr-TR") => {
  const c = await browser.newContext({ ...opts, locale });
  const p = await c.newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
};
const home = (p) => p.waitForURL((u) => new URL(u).pathname === "/");
const email = `zeynep-2fa-${stamp}@paydatr.test`;
const pw = "zeynep-parolasi-123";
async function passwordLogin(p) {
  await p.goto(BASE + "/login");
  await p.getByLabel("E-posta", { exact: true }).fill(email);
  await p.getByLabel("Parola", { exact: true }).fill(pw);
  await p.getByRole("button", { name: "Giriş yap" }).click();
}
async function logout(p) {
  await p.goto(BASE + "/profile");
  await p.getByRole("button", { name: "Çıkış yap" }).click();
  await p.waitForURL((u) => new URL(u).pathname === "/");
}

try {
  const a = await mk();
  await a.goto(BASE + "/login?mode=register");
  await a.getByLabel("Adın").fill("Zeynep");
  await a.getByLabel("E-posta", { exact: true }).fill(email);
  await a.getByLabel(/^Parola/).fill(pw);
  await a.getByRole("checkbox").first().check();
  await a.getByRole("button", { name: "Hesap oluştur" }).click();
  await home(a);

  // 1) Kurulum
  await a.goto(BASE + "/profile#twofa");
  await a.getByTestId("twofa-off").getByText("Kapalı").waitFor();
  await a.getByRole("button", { name: "İki adımlı doğrulamayı aç" }).click();
  const setup = a.getByTestId("twofa-setup");
  await setup.getByRole("img", { name: "Doğrulama uygulaması için karekod" }).waitFor();
  const secret = (await a.getByTestId("twofa-secret").innerText()).replace(/\s/g, "");
  if (!/^[A-Z2-7]{32}$/.test(secret)) throw new Error("Elle girilecek anahtar biçimi beklenmedik");
  await setup.scrollIntoViewIfNeeded();
  await a.waitForTimeout(400);
  await setup.screenshot({ path: OUT + "93-twofa-setup.png" });
  await setup.getByLabel("6 haneli kod").fill("000000");
  await setup.getByRole("button", { name: "Onayla ve aç" }).click();
  await see(a, "Kod tutmadı");
  await setup.getByLabel("6 haneli kod").fill(totp(secret));
  await setup.getByRole("button", { name: "Onayla ve aç" }).click();
  const codesBox = a.getByTestId("twofa-codes");
  await codesBox.waitFor();
  const codes = (await codesBox.locator("li").allInnerTexts()).map((s) => s.trim());
  if (codes.length !== 10 || !codes.every((c) => /^[a-z2-7]{5}-[a-z2-7]{5}$/.test(c))) throw new Error("10 kurtarma kodu gösterilmedi");
  await codesBox.getByRole("link", { name: "İndir (.txt)" }).waitFor();
  await codesBox.getByRole("button", { name: "Kaydettim" }).click();
  await a.getByTestId("twofa-on").getByText("Açık").waitFor();
  await see(a, "10 kurtarma kodun kaldı");
  ok("Profil'den kurulum: karekod + elle anahtar, yanlış kod reddi, 10 kurtarma kodu");

  // 2) Parolayla girişte ikinci adım
  await logout(a);
  await passwordLogin(a);
  await a.waitForURL(/\/login\/2fa$/);
  await a.getByLabel("6 haneli kod").fill("123456");
  await a.getByRole("button", { name: "Doğrula ve gir" }).click();
  await see(a, "Kod tutmadı");
  await a.getByLabel("6 haneli kod").fill(totp(secret, 1));
  await a.getByRole("button", { name: "Doğrula ve gir" }).click();
  await home(a);
  ok("Parola doğru olsa da kod istendi; yanlış kod reddedildi, doğru kodla girildi");

  // 3) Kurtarma koduyla giriş
  await logout(a);
  await passwordLogin(a);
  await a.waitForURL(/\/login\/2fa$/);
  await a.waitForTimeout(500);
  await a.screenshot({ path: OUT + "94-twofa-login.png" });
  await a.getByRole("button", { name: "Kurtarma kodu kullan" }).click();
  await a.getByLabel("Kurtarma kodu").fill(codes[0].toUpperCase());
  await a.getByRole("button", { name: "Doğrula ve gir" }).click();
  await a.waitForURL(/\/profile/);
  await see(a, "9 kurtarma kodun kaldı");
  ok("Kurtarma koduyla girildi; Profil'e yönlendi, 9 kod kaldı");

  // 4) Doğrudan /login/2fa'ya girilemez
  const b = await mk();
  await b.goto(BASE + "/login/2fa");
  await b.waitForURL((u) => new URL(u).pathname === "/login");
  ok("Bekleyen giriş yokken /login/2fa giriş sayfasına döndü");

  // 5) Google ile girişte de ikinci adım
  fake.setIdentity("google", { sub: `g-zeynep-2fa-${stamp}`, email: `zeynep-2fa-${stamp}@gmail.test`, name: "Zeynep" });
  await a.goto(BASE + "/profile");
  await a.getByTestId("login-methods").getByRole("link", { name: "Bağla" }).first().click();
  await a.getByTestId("toast").waitFor();
  const c = await mk();
  await c.goto(BASE + "/login");
  await c.getByRole("link", { name: "Google ile devam et" }).click();
  await c.waitForURL(/\/login\/2fa$/);
  await c.getByRole("button", { name: "Kurtarma kodu kullan" }).click();
  await c.getByLabel("Kurtarma kodu").fill(codes[1]);
  await c.getByRole("button", { name: "Doğrula ve gir" }).click();
  await c.waitForURL(/\/profile/);
  ok("Google ile girişte de ikinci adım istendi");

  // 6) Kapatma
  await a.goto(BASE + "/profile#twofa");
  await a.getByLabel("Doğrulama kodu ya da kurtarma kodu").fill(codes[2]);
  a.once("dialog", (d) => d.accept());
  await a.getByRole("button", { name: "İki adımlı doğrulamayı kapat" }).click();
  await a.getByTestId("twofa-off").getByText("Kapalı").waitFor();
  await logout(a);
  await passwordLogin(a);
  await home(a);
  ok("Kapatıldı; girişte artık yalnızca parola isteniyor");

  // 7) Arapça ve telefon genişliği
  const r = await mk({ ...devices["iPhone 13"] }, "ar");
  await r.context().addCookies([{ name: "pz_lang", value: "ar", url: BASE }]);
  await r.goto(BASE + "/login");
  await r.locator('input[type="email"]').fill(email);
  await r.locator('input[type="password"]').fill(pw);
  // 2FA kapalı olduğu için bu hesapla adım gelmez; yerleşim için yeniden açıp deneriz.
  await r.locator('form button.btn-primary').click();
  await r.waitForURL((u) => new URL(u).pathname === "/");
  await r.goto(BASE + "/profile#twofa");
  await r.getByTestId("twofa-off").locator("button").click();
  await r.getByTestId("twofa-setup").waitFor();
  if ((await r.evaluate(() => document.documentElement.dir)) !== "rtl") throw new Error("Arapça sayfa rtl değil");
  if (await r.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error("Arapça kurulumda yatay taşma");
  await r.getByTestId("twofa-setup").scrollIntoViewIfNeeded();
  await r.waitForTimeout(400);
  await r.screenshot({ path: OUT + "95-twofa-setup-ar.png" });
  ok("Arapça ve telefon genişliğinde kurulum ekranı düzgün");

  if (errors.length) throw new Error("Sayfa hataları: " + errors.join(" | "));
  console.log("\nİki adımlı doğrulama akışı tamamlandı.");
} catch (err) {
  console.error("✗ BAŞARISIZ:", err.message);
  process.exitCode = 1;
} finally {
  await browser.close();
  await fake.close();
}
