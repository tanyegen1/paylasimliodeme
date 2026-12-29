// Google / Apple ile giriş: yeni hesap, tekrar giriş, Apple form_post, iptal, aynı e-posta koruması, Profil'den bağla/kaldır,
// misafiri güvenceye alma, bağlama çerezi olmadan dönüş reddi, Arapça yerleşim.
// Gerçek Google/Apple'a istek GİTMEZ: bu betik 127.0.0.1:9790'da sahte sağlayıcı açar. Sunucu şu ayarlarla açık olmalı (yalnızca test):
//   OAUTH_TEST_BASE_URL=http://127.0.0.1:9790 GOOGLE_CLIENT_ID=e2e-google GOOGLE_CLIENT_SECRET=e2e-secret
//   APPLE_CLIENT_ID=com.paydatr.e2e APPLE_TEAM_ID=E2ETEAM001 APPLE_KEY_ID=E2EKEY0001 APPLE_PRIVATE_KEY=<herhangi bir P-256 PKCS8 anahtarı>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { startFakeOidc } from "./fake-oidc.mjs";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = new URL("./screenshots/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const ok = (m) => console.log("✓", m);
const see = (p, t) => p.getByText(t, { exact: false }).first().waitFor();
const stamp = Date.now();
const errors = [];

const fake = await startFakeOidc({ port: 9790 });
const browser = await chromium.launch();
const mk = async (opts = { viewport: { width: 420, height: 900 }, deviceScaleFactor: 1 }, locale = "tr-TR") => {
  const c = await browser.newContext({ ...opts, locale });
  const p = await c.newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
};
const noOverflow = async (p, where) => {
  if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error(`Yatay taşma: ${where}`);
};
const home = (p) => p.waitForURL((u) => new URL(u).pathname === "/");

try {
  // 1) Google ile yeni hesap
  const a = await mk();
  await a.goto(BASE + "/login");
  await a.getByTestId("social-login").waitFor();
  await a.waitForTimeout(600);
  await a.screenshot({ path: OUT + "90-social-login.png" });
  fake.setIdentity("google", { sub: `g-tan-${stamp}`, email: `tan-${stamp}@gmail.test`, name: "Tan Yılmaz" });
  await a.getByRole("link", { name: "Google ile devam et" }).click();
  await home(a);
  await a.goto(BASE + "/profile");
  const methods = a.getByTestId("login-methods");
  await methods.getByText("Google").first().waitFor();
  await methods.getByText(`tan-${stamp}@gmail.test`).waitFor();
  await see(a, "Parola belirlemedin");
  if (await a.getByLabel("Mevcut parola").count()) throw new Error("Parolasız hesapta parola değiştirme alanı görünmemeli");
  if (!(await a.getByLabel("Adın").inputValue()).includes("Tan Yılmaz")) throw new Error("Google'dan gelen ad kaydedilmedi");
  ok("Google ile yeni hesap açıldı (ad ve e-posta geldi, parola yok)");

  // Son giriş yolu kaldırılamaz
  a.once("dialog", (d) => d.accept());
  await methods.getByRole("button", { name: "Kaldır" }).click();
  await see(a, "Bu son giriş yolun");
  ok("Son giriş yolu kaldırılamıyor");

  // 2) Çıkış → aynı Google hesabıyla tekrar giriş = aynı hesap
  await a.getByRole("button", { name: "Çıkış yap" }).click();
  await a.goto(BASE + "/login");
  await a.getByRole("link", { name: "Google ile devam et" }).click();
  await home(a);
  await a.goto(BASE + "/profile");
  if (!(await a.getByLabel("Adın").inputValue()).includes("Tan Yılmaz")) throw new Error("Tekrar girişte başka hesap açıldı");
  ok("Aynı Google hesabıyla tekrar giriş aynı hesaba döndü");

  // 3) Apple (form_post, siteler arası POST) ile yeni hesap
  const b = await mk();
  fake.setIdentity("apple", { sub: `a-defne-${stamp}`, email: `x${stamp}@privaterelay.appleid.com`, firstName: "Defne", lastName: "Ak" });
  await b.goto(BASE + "/login");
  await b.getByRole("link", { name: "Apple ile devam et" }).click();
  await home(b);
  await b.goto(BASE + "/profile");
  if (!(await b.getByLabel("Adın").inputValue()).includes("Defne Ak")) throw new Error("Apple'dan gelen ad kaydedilmedi");
  await b.getByTestId("login-methods").getByText("Apple").first().waitFor();
  ok("Apple ile giriş (form_post dönüşü) yeni hesap açtı");

  // 4) Vazgeçme
  const c = await mk();
  fake.setIdentity("google", { cancel: true });
  await c.goto(BASE + "/login");
  await c.getByRole("link", { name: "Google ile devam et" }).click();
  await c.getByTestId("oauth-error").getByText("Giriş iptal edildi.").waitFor();
  ok("Vazgeçince giriş sayfasında anlaşılır mesaj");

  // 5) Bağlama çerezi olmadan / uydurma dönüş reddedilir (login CSRF)
  await c.goto(BASE + `/auth/google/callback?code=uydurma&state=uydurma`);
  await c.getByTestId("oauth-error").getByText("Giriş süresi doldu").waitFor();
  ok("Bağlama çerezi ya da geçerli state olmadan dönüş reddedildi");

  // 6) Aynı e-postalı parolalı hesap varken (e-postası doğrulanmamış) Google girişi o hesaba bağlanmaz
  const d = await mk();
  const email = `can-${stamp}@paydatr.test`;
  await d.goto(BASE + "/login?mode=register");
  await d.getByLabel("Adın").fill("Can");
  await d.getByLabel("E-posta", { exact: true }).fill(email);
  await d.getByLabel(/^Parola/).fill("can-parolasi-123");
  await d.getByRole("checkbox").first().check();
  await d.getByRole("button", { name: "Hesap oluştur" }).click();
  await home(d);
  const e = await mk();
  fake.setIdentity("google", { sub: `g-can-${stamp}`, email, name: "Can" });
  await e.goto(BASE + "/login");
  await e.getByRole("link", { name: "Google ile devam et" }).click();
  await e.getByTestId("oauth-error").getByText("Bu e-postayla zaten bir hesap var").waitFor();
  ok("Doğrulanmamış aynı e-postalı hesaba otomatik bağlanmadı; yol gösteren mesaj çıktı");

  // 7) Parolalı hesaptan Profil'de Google bağla → giriş → kaldır
  await d.goto(BASE + "/profile");
  await d.getByTestId("login-methods").getByRole("link", { name: "Bağla" }).first().click();
  await d.getByTestId("toast").getByText("Hesabın bağlandı").waitFor();
  await d.getByTestId("login-methods").getByText("Bağlı").nth(1).waitFor();
  await d.waitForTimeout(600);
  await d.screenshot({ path: OUT + "91-social-profile.png", fullPage: true });
  const spill = await d.getByTestId("login-methods").evaluate((sec) => {
    const r = sec.getBoundingClientRect(); const pad = parseFloat(getComputedStyle(sec).paddingRight);
    return [...sec.querySelectorAll("li *")].some((el) => el.getBoundingClientRect().right > r.right - pad + 1);
  });
  if (spill) throw new Error("Giriş yöntemleri kartında içerik kenara taşıyor");
  const e2 = await mk();
  await e2.goto(BASE + "/login");
  await e2.getByRole("link", { name: "Google ile devam et" }).click();
  await home(e2);
  await e2.goto(BASE + "/profile");
  if (!(await e2.getByLabel("Adın").inputValue()).includes("Can")) throw new Error("Bağlanan Google ile aynı hesaba girilmedi");
  d.once("dialog", (x) => x.accept());
  await d.getByTestId("login-methods").getByRole("button", { name: "Kaldır" }).click();
  await d.getByTestId("login-methods").getByRole("link", { name: "Bağla" }).first().waitFor();
  ok("Profil'den Google bağlandı, onunla girildi, sonra kaldırıldı (parolası olduğu için)");

  // 8) Misafir hesabı Google ile güvenceye alma
  const g = await mk();
  await g.goto(BASE + "/login?mode=start");
  await g.getByLabel("Adın").fill("Mert");
  await g.getByRole("checkbox").first().check();
  await g.getByRole("button", { name: /Başla/ }).click();
  await home(g);
  await g.goto(BASE + "/profile");
  fake.setIdentity("google", { sub: `g-mert-${stamp}`, email: `mert-${stamp}@gmail.test`, name: "Mert" });
  await g.getByRole("link", { name: "Google ile güvenceye al" }).click();
  await g.getByTestId("toast").waitFor();
  await g.getByText(`mert-${stamp}@gmail.test`).first().waitFor();
  if (await g.getByRole("link", { name: "Google ile güvenceye al" }).count()) throw new Error("Güvenceye alındıktan sonra misafir bölümü kalmamalı");
  ok("Misafir hesap Google ile güvenceye alındı");

  // 9) Arapça ve dar ekran: taşma yok, yön sağdan sola
  const r = await mk({ ...devices["iPhone 13"] }, "ar");
  await r.context().addCookies([{ name: "pz_lang", value: "ar", url: BASE }]);
  await r.goto(BASE + "/login");
  await r.getByTestId("social-login").waitFor();
  if ((await r.evaluate(() => document.documentElement.dir)) !== "rtl") throw new Error("Arapça sayfa rtl değil");
  await noOverflow(r, "Arapça giriş");
  await r.waitForTimeout(600);
  await r.screenshot({ path: OUT + "92-social-login-ar.png" });
  ok("Arapça ve telefon genişliğinde yerleşim düzgün");

  if (errors.length) throw new Error("Sayfa hataları: " + errors.join(" | "));
  console.log("\nGoogle / Apple giriş akışı tamamlandı.");
} catch (err) {
  console.error("✗ BAŞARISIZ:", err.message);
  process.exitCode = 1;
} finally {
  await browser.close();
  await fake.close();
}
