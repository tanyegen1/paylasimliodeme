// Yönetici paneli (iç CRM): yönetici olmayan için 404, yönetici parolası, kilit, liste, ayrıntı, not, çıkış, güvenlik başlıkları.
// Sunucu şu ayarlarla açık olmalı (yalnızca test parolası "e2e-yonetici-parolasi-123"; canlıda KULLANILMAZ):
//   ADMIN_EMAILS=admin-e2e@paydatr.test ADMIN_PASSWORD_HASH='scrypt$57df49de14cb67e886201abfa265276c$263025ca3b2ea041843f4bd52e5af968e4393e334b57d0b0ed45a6fc6debded43e640fe4fb10fd072e589052322f1faa9f9d805054b5c2a830a9a1a9f2a54cfa'
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = new URL("./screenshots/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const ok = (m) => console.log("✓", m);
const see = (p, t) => p.getByText(t, { exact: false }).first().waitFor();
const stamp = Date.now();
const ADMIN_EMAIL = "admin-e2e@paydatr.test";
const ADMIN_PW = "e2e-yonetici-parolasi-123";
const errors = [];
let adminPage;

const browser = await chromium.launch();
const mk = async (opts = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 }) => {
  const c = await browser.newContext({ ...opts, locale: "tr-TR" });
  const p = await c.newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
};
const noOverflow = async (p, where) => {
  if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error(`Yatay taşma: ${where}`);
};
async function register(p, name, email, pw) {
  await p.goto(BASE + "/login?mode=register");
  await p.getByLabel("Adın").fill(name);
  await p.getByLabel("E-posta", { exact: true }).fill(email);
  await p.getByLabel(/^Parola/).fill(pw);
  await p.getByRole("checkbox").first().check();
  await p.getByRole("button", { name: "Hesap oluştur" }).click();
  await Promise.race([p.waitForURL(BASE + "/"), p.getByRole("alert").waitFor()]);
  if (p.url() === BASE + "/") return;
  // Yönetici test hesabı önceki çalıştırmadan kalmışsa giriş yap.
  await p.goto(BASE + "/login");
  await p.getByLabel("E-posta", { exact: true }).fill(email);
  await p.getByLabel(/^Parola/).fill(pw);
  await p.getByRole("button", { name: "Giriş yap", exact: true }).click();
  await p.waitForURL(BASE + "/");
}

try {
  // 1) Yönetici olmayan kişi için panel yok (404), giriş sayfası da yok.
  const zeynepEmail = `zeynep-${stamp}@paydatr.test`;
  const zeynep = await mk();
  await register(zeynep, "Zeynep", zeynepEmail, "zeynep-parola-1");
  for (const path of ["/admin", "/admin/login", "/admin/users/00000000-0000-0000-0000-000000000000"]) {
    const r = await zeynep.goto(BASE + path);
    if (r.status() !== 404) throw new Error(`Yönetici olmayan ${path} için ${r.status()} aldı`);
  }
  const anon = await mk();
  if ((await anon.goto(BASE + "/admin")).status() !== 404) throw new Error("Giriş yapmamış kişi /admin'i görebiliyor");
  ok("Yönetici olmayan ve giriş yapmamış kişi için /admin yok (404)");

  // 2) Yönetici hesabı: önce panel parolası istenir; hatalı parola reddedilir.
  const admin = await mk(); adminPage = admin;
  await register(admin, "Tan", ADMIN_EMAIL, "tan-hesap-parolasi-1");
  await admin.goto(BASE + "/admin");
  await admin.waitForURL(BASE + "/admin/login");
  await see(admin, "Yönetici girişi");
  await admin.waitForTimeout(800); // açılış animasyonu bitsin
  await admin.screenshot({ path: OUT + "80-admin-giris.png" });
  await admin.getByLabel("Yönetici parolası").fill("yanlis-parola");
  await admin.getByRole("button", { name: "Panele gir" }).click();
  await see(admin, "Yönetici parolası hatalı.");
  ok("Panel ayrı yönetici parolası istiyor; hatalı parola reddedildi");

  // 3) Doğru parola → özet + kullanıcı listesi. Çerez yalnızca /admin altında, JavaScript'e kapalı, Strict.
  await admin.getByLabel("Yönetici parolası").fill(ADMIN_PW);
  await admin.getByRole("button", { name: "Panele gir" }).click();
  await admin.waitForURL(BASE + "/admin");
  await see(admin, "Toplam kullanıcı");
  await see(admin, "Günlük yeni kullanıcı");
  const cookie = (await admin.context().cookies()).find((c) => c.name === "pz_admin");
  if (!cookie || !cookie.httpOnly || cookie.sameSite !== "Strict" || cookie.path !== "/admin") throw new Error("Yönetici çerezi beklenen ayarlarda değil: " + JSON.stringify(cookie));
  if (await admin.evaluate(() => document.cookie.includes("pz_admin"))) throw new Error("Yönetici çerezi JavaScript'ten okunabiliyor");
  const res = await admin.request.get(BASE + "/admin");
  const h = res.headers();
  if (!/noindex/.test(h["x-robots-tag"] ?? "") || !/no-store/.test(h["cache-control"] ?? "")) throw new Error("Güvenlik başlıkları eksik: " + JSON.stringify(h));
  await noOverflow(admin, "panel");
  await admin.waitForTimeout(800); // açılış animasyonu bitsin
  await admin.screenshot({ path: OUT + "81-admin-panel.png", fullPage: true });
  ok("Doğru parolayla panel açıldı; çerez ve başlıklar güvenli");

  // 4) Arama → kullanıcı ayrıntısı → iç not ekle/sil
  await admin.getByLabel("Ad ya da e-posta").fill(zeynepEmail);
  await admin.getByRole("button", { name: "Ara", exact: true }).click();
  await admin.waitForURL(/q=zeynep/);
  const count = await admin.getByTestId("admin-count").innerText();
  if (count.trim() !== "1 kullanıcı") throw new Error("Arama sonucu beklenmedik: " + count);
  await admin.getByRole("link", { name: /Zeynep/ }).first().click();
  await admin.waitForURL(/\/admin\/users\/[0-9a-f-]{36}$/);
  await see(admin, zeynepEmail);
  await see(admin, "Kayıt tarihi");
  await see(admin, "Grup adları gösterilmez.");
  await admin.getByLabel(/^Not ekle/).fill("Destek: ödeme bağlantısını sordu, yardımcı olundu.");
  await admin.getByRole("button", { name: "Notu ekle" }).click();
  await admin.getByTestId("admin-notes").getByText("Destek: ödeme bağlantısını sordu").waitFor();
  await admin.waitForTimeout(800); // açılış animasyonu bitsin
  await admin.screenshot({ path: OUT + "82-admin-kullanici.png", fullPage: true });
  await admin.getByRole("button", { name: "Notu sil" }).click();
  await admin.getByText("Henüz not yok.").waitFor();
  ok("Arama, kullanıcı ayrıntısı ve iç not (ekle/sil) çalışıyor");

  // 5) Zeynep'in kendi hesabından bu not ya da panel görünmez; işlem günlüğü panelde.
  await admin.getByRole("link", { name: "Kullanıcılara dön" }).click();
  await see(admin, "Zeynep ayrıntısına baktı");
  await see(admin, "hatalı parola denedi");
  ok("Yönetici işlemleri günlükte görünüyor");

  // 6) Telefonda ve Arapçada (sağdan sola) taşma yok
  const phone = await browser.newContext({ ...devices["iPhone 13"], locale: "tr-TR", storageState: await admin.context().storageState() });
  const pp = await phone.newPage(); pp.on("pageerror", (e) => errors.push(e.message));
  await pp.goto(BASE + "/admin");
  await pp.getByText("Toplam kullanıcı").first().waitFor();
  await noOverflow(pp, "panel (telefon)");
  await pp.waitForTimeout(800); // açılış animasyonu bitsin
  await pp.screenshot({ path: OUT + "83-admin-telefon.png" });
  await phone.addCookies([{ name: "pz_lang", value: "ar", url: BASE }]);
  await pp.goto(BASE + "/admin");
  await pp.getByText("إجمالي المستخدمين").first().waitFor();
  if ((await pp.getAttribute("html", "dir")) !== "rtl") throw new Error("Arapça panel sağdan sola değil");
  await noOverflow(pp, "panel (Arapça)");
  await pp.waitForTimeout(800); // açılış animasyonu bitsin
  await pp.screenshot({ path: OUT + "84-admin-ar.png" });
  ok("Panel telefonda ve Arapçada taşmadan görünüyor");

  // 7) Çıkış → panel yeniden parola ister
  await admin.goto(BASE + "/admin");
  await admin.getByRole("button", { name: "Panelden çık" }).click();
  await admin.waitForURL(BASE + "/admin/login");
  await admin.goto(BASE + "/admin");
  await admin.waitForURL(BASE + "/admin/login");
  ok("Panelden çıkınca yeniden yönetici parolası isteniyor");

  if (errors.length) throw new Error("Sayfa hatası: " + errors.join(" | "));
  ok("Sayfa hatası yok");
  console.log("\nYönetici paneli akışı tamam.");
} catch (e) {
  console.error("✗ BAŞARISIZ:", e.message);
  await adminPage?.screenshot({ path: OUT + "hata-admin.png", fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
