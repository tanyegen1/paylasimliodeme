// Dil akışı: IP ülkesi bilinmezken tarayıcı dili İngilizceyse arayüz İngilizce açılır; Profil'den Almanca, Rusça, İspanyolca, Arapçaya (sağdan sola) geçilir, Türkçeye dönülür; IP ülkesine göre varsayılan dil denetlenir.
// Para ve tarih biçimi dile uyar, girilen tutar her dilde aynı kaydedilir. Hidrasyon hatası olmamalı.
// Çalıştırma: uygulama BASE_URL'de açıkken `npm run test:e2e:language`.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = new URL("./screenshots/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const ok = (m) => console.log("✓", m);
const browser = await chromium.launch();
const stamp = Date.now();
const errors = [];

try {
  const ctx = await browser.newContext({ ...devices["iPhone 13"], locale: "en-US" });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  p.on("pageerror", (e) => errors.push(e.message));
  const see = (t) => p.getByText(t, { exact: false }).first().waitFor();

  await p.goto(BASE + "/");
  await see("Split the bill.");
  ok("Tarayıcı dili İngilizce → giriş sayfası İngilizce");

  await p.goto(BASE + "/login?mode=register");
  await p.getByLabel("Your name").fill("Tan");
  await p.getByLabel("Email", { exact: true }).fill(`tan-lang-${stamp}@paydatr.test`);
  await p.getByLabel(/^Password/).fill("tan-parola-1");
  await p.getByRole("checkbox").first().check();
  await p.getByRole("button", { name: "Create account" }).click();
  await p.waitForURL(BASE + "/");
  await see("Welcome!");
  ok("İngilizce kayıt");

  await p.goto(BASE + "/groups/new");
  await p.getByRole("button", { name: /Trip/ }).click();
  await p.getByLabel("Group name").fill("Bodrum");
  await p.getByPlaceholder("Type a name").fill("Zeynep");
  await p.keyboard.press("Enter");
  await p.getByRole("button", { name: "Create group" }).click();
  await see("is ready");
  await p.getByRole("link", { name: "Add the first expense" }).click();
  await p.getByLabel("What for?").fill("Dinner");
  await p.getByLabel("Amount", { exact: true }).fill("1,240.50");
  await p.getByRole("button", { name: "Add expense" }).last().click();
  await p.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
  await see("₺1,240.50");
  ok("İngilizce yazımla tutar (1,240.50) doğru kaydedildi ve ₺1,240.50 gösteriliyor");
  const expenseUrl = p.url();

  await p.goto(BASE + "/profile");
  await p.getByRole("radio", { name: /Deutsch/ }).click();
  await p.waitForLoadState("load");
  await p.getByRole("heading", { name: "Sprache" }).waitFor();
  ok("Profil → Deutsch");
  await p.goto(expenseUrl);
  await see("1.240,50 ₺");
  if ((await p.locator("html").getAttribute("lang")) !== "de") throw new Error("html lang de değil");
  ok("Almanca para biçimi 1.240,50 ₺");

  await p.goto(BASE + "/profile");
  await p.getByRole("radio", { name: /Русский/ }).click();
  await p.waitForLoadState("load");
  await p.getByRole("heading", { name: "Язык" }).waitFor();
  await p.goto(expenseUrl);
  await see("1 240,50 ₺");
  await p.screenshot({ path: OUT + "lang-ru-expense.png" });
  ok("Rusça para biçimi 1 240,50 ₺");

  await p.goto(BASE + "/profile");
  await p.getByRole("radio", { name: /Español/ }).click();
  await p.waitForLoadState("load");
  await p.getByRole("heading", { name: "Idioma" }).waitFor();
  await p.goto(expenseUrl);
  await see("1.240,50 ₺");
  ok("İspanyolca para biçimi 1.240,50 ₺");

  await p.goto(BASE + "/profile");
  await p.getByRole("radio", { name: /العربية/ }).click();
  await p.waitForLoadState("load");
  await p.getByRole("heading", { name: "اللغة" }).waitFor();
  if ((await p.locator("html").getAttribute("dir")) !== "rtl") throw new Error("Arapçada dir=rtl değil");
  await p.goto(expenseUrl);
  await see("1,240.50");
  await p.screenshot({ path: OUT + "lang-ar-expense.png" });
  await p.goto(expenseUrl.replace(/\/expenses\/.*/, ""));
  await see("المصاريف");
  await p.waitForTimeout(600); // açılış animasyonu bitsin
  await p.screenshot({ path: OUT + "lang-ar-group.png" });
  // Sayfa yatayda taşmamalı (sağdan sola düzende)
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 1) throw new Error(`Arapça sayfa yatayda ${overflow}px taşıyor`);
  ok("Arapça: sağdan sola düzen, para 1,240.50 ₺, taşma yok");

  await p.goto(BASE + "/profile");
  await p.getByRole("radio", { name: /Türkçe/ }).click();
  await p.waitForLoadState("load");
  await p.getByRole("heading", { name: "Dil" }).waitFor();
  await p.goto(BASE + "/");
  await see("Grupların");
  await see("₺");
  await p.screenshot({ path: OUT + "lang-tr-home.png" });
  ok("Türkçeye dönüldü");

  // Giriş sayfasındaki dil düğmesi (hesapsız kullanıcı)
  const guest = await (await browser.newContext({ ...devices["iPhone 13"], locale: "tr-TR" })).newPage();
  guest.setDefaultTimeout(15000);
  await guest.goto(BASE + "/");
  await guest.getByRole("button", { name: /Dil: Türkçe/ }).click();
  await guest.getByRole("radio", { name: /English/ }).click();
  await guest.getByText("Split the bill.").first().waitFor();
  await guest.screenshot({ path: OUT + "lang-en-landing.png" });
  ok("Açılış sayfasındaki dil düğmesi çalışıyor");

  // Dil seçmemiş ziyaretçi: ülkesine göre (BAE IP'si → Arapça, İspanya IP'si → İspanyolca)
  for (const [ip, lang, text] of [["94.200.1.1", "ar", "قسّم الحساب."], ["80.58.61.250", "es", "Divide la cuenta."]]) {
    const v = await (await browser.newContext({ ...devices["iPhone 13"], locale: "tr-TR", extraHTTPHeaders: { "x-forwarded-for": ip } })).newPage();
    v.setDefaultTimeout(15000);
    v.on("pageerror", (e) => errors.push(e.message));
    await v.goto(BASE + "/");
    await v.getByText(text).first().waitFor();
    if ((await v.locator("html").getAttribute("lang")) !== lang) throw new Error(`${ip} için dil ${lang} değil`);
    if (lang === "ar") await v.screenshot({ path: OUT + "lang-ar-landing.png" });
  }
  ok("IP'ye göre varsayılan dil (BAE → Arapça, İspanya → İspanyolca)");

  const real = errors.filter((e) => !/favicon|Failed to load resource/.test(e));
  if (real.length) throw new Error("Tarayıcı hataları: " + real.join(" | "));
  ok("Konsolda hata yok");
  console.log("\nDil akışı tamam.");
} catch (e) {
  console.error("✗", e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
