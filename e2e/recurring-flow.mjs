// Tekrarlayan gider akışı (gerçek kayıtla): dövizli aylık abonelik, yalnızca seçilen kişiler arasında; günlük/yıllık seçenekleri.
// Çalıştırma: uygulama BASE_URL'de açıkken `npm run test:e2e:recurring`.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = new URL("./screenshots/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const ok = (m) => console.log("✓", m);
const browser = await chromium.launch();
const mk = async () => { const c = await browser.newContext({ ...devices["iPhone 13"], locale: "tr-TR" }); const p = await c.newPage(); p.setDefaultTimeout(15000); return p; };
const see = (p, t) => p.getByText(t, { exact: false }).first().waitFor();
const stamp = Date.now();

async function register(p, name) {
  await p.goto(BASE + "/login?mode=register");
  await p.getByLabel("Adın").fill(name);
  await p.getByLabel("E-posta", { exact: true }).fill(`${name.toLowerCase()}-${stamp}@paydatr.test`);
  await p.getByLabel(/^Parola/).fill(`${name.toLowerCase()}-parola-1`);
  await p.getByRole("checkbox").first().check();
  await p.getByRole("button", { name: "Hesap oluştur" }).click();
  await p.waitForURL(BASE + "/");
}
async function join(p, invite, name) {
  await p.goto(invite);
  await p.getByLabel("Adın").fill(name);
  await p.getByLabel("E-posta", { exact: true }).fill(`${name.toLowerCase()}-${stamp}@paydatr.test`);
  await p.getByLabel(/^Parola/).fill(`${name.toLowerCase()}-parola-1`);
  await p.getByRole("checkbox").first().check();
  await p.getByRole("button", { name: "Gruba katıl" }).click();
  await p.waitForURL(/\/groups\/[0-9a-f-]{36}/);
}

try {
  const tan = await mk();
  await register(tan, "Tan");
  await tan.goto(BASE + "/groups/new");
  await tan.getByRole("button", { name: /Şirket/ }).click();
  await tan.getByLabel("Grup adı").fill("Şirket giderleri");
  await tan.getByRole("button", { name: "Grubu kur" }).click();
  await see(tan, "hazır");
  const share = await tan.locator("p", { hasText: "/join/" }).first().innerText();
  const invite = share.match(/https?:\/\/\S+\/join\/\S+/)[0].replace(/^https?:\/\/[^/]+/, BASE);
  await tan.getByRole("link", { name: "Gruba git" }).click();
  await tan.waitForURL(/\/groups\/[0-9a-f-]{36}/);
  const group = BASE + new URL(tan.url()).pathname;
  await join(await mk(), invite, "Zeynep");
  await join(await mk(), invite, "Can");
  ok("Şirket grubu: Tan, Zeynep, Can");

  // Harcama ekleme ekranından tekrarlayan gidere geçiş
  await tan.goto(group + "/expenses/new");
  await tan.getByRole("link", { name: /Düzenli bir ödeme mi/ }).click();
  await tan.waitForURL(/\/recurring$/);
  ok("Harcama ekranından tekrarlayan gidere bağlantı var");

  // Dört sıklık da seçilebilir
  for (const f of ["Her gün", "Her hafta", "Her yıl", "Her ay"]) {
    await tan.getByRole("button", { name: f, exact: true }).click();
    await tan.getByRole("button", { name: f, pressed: true }).waitFor();
  }
  await tan.getByRole("button", { name: "Her yıl", exact: true }).click();
  await see(tan, "Her yıl");
  await tan.getByRole("button", { name: "Her ay", exact: true }).click();
  ok("Günlük, haftalık, aylık, yıllık seçenekleri var");

  // 7 USD aylık sunucu, yalnızca Tan ve Can arasında
  await tan.getByRole("button", { name: /Sunucu/ }).click();
  await tan.getByLabel("Ne için?").fill("Render sunucusu");
  await tan.getByLabel("Tutar", { exact: true }).fill("7");
  await tan.getByLabel("Para birimi").selectOption("USD");
  await see(tan, "o para biriminde tutulur");
  await tan.getByLabel("Yalnızca seçtiklerim").check();
  await tan.getByRole("button", { name: /Zeynep/ }).click();
  await tan.getByRole("button", { name: /Zeynep/, pressed: false }).waitFor();
  await see(tan, "Kişi başı yaklaşık $3,50");
  await see(tan, "Yılda yaklaşık $84,00");
  if ((await tan.evaluate(() => document.documentElement.scrollWidth)) > 390) throw new Error("Yatay taşma var");
  await tan.screenshot({ path: OUT + "recurring-form.png", fullPage: true });
  await tan.getByRole("button", { name: "Kaydet" }).click();
  // Kaydedince: kısa "Kaydedildi" bildirimi + grubun harcama listesine dönüş, yeni harcama vurgulu.
  await tan.waitForURL(/\/groups\/[0-9a-f-]{36}\?.*hl=/);
  const toast = tan.getByTestId("toast");
  await toast.getByText("Kaydedildi").waitFor();
  await toast.getByText("ilk harcama aşağıdaki listede").waitFor();
  const hl = tan.locator("#hl-item");
  await hl.getByText("Render sunucusu").waitFor();
  await hl.getByText("$7,00").waitFor();
  if (tan.url().includes("toast=")) throw new Error("Bildirim adresten kaldırılmadı");
  await tan.waitForTimeout(600);
  await tan.screenshot({ path: OUT + "recurring-group.png" });
  await toast.waitFor({ state: "detached", timeout: 8000 });
  ok("Kaydedince “Kaydedildi” bildirimi çıktı, grup listesine dönüldü, ilk harcama ($7,00) vurgulu");

  // Kural, tekrarlayan giderler sayfasında da görünüyor
  await tan.goto(group + "/recurring");
  await see(tan, "Tan → Tan, Can");
  ok("7 USD aylık gider kaydedildi; yalnızca Tan ve Can arasında");

  // Gelecekte başlayan gider: henüz harcama yok → aynı sayfada üstteki listeye gidilir, yeni kural vurgulu
  const next = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  await tan.getByRole("button", { name: /Muhasebe/ }).click();
  await tan.getByLabel("Tutar", { exact: true }).fill("1500");
  await tan.getByLabel("İlk tarih").fill(next);
  await tan.getByRole("button", { name: "Kaydet" }).click();
  await tan.waitForURL(/\/recurring\?.*hl=/);
  await tan.getByTestId("toast").getByText("başlangıç tarihinde oluşacak").waitFor();
  await tan.locator("#hl-item").getByText(/Muhasebe/).first().waitFor();
  ok("Gelecekte başlayan gider kaydedilince bildirim çıktı ve yeni kural listede vurgulu");

  await tan.goto(group + "/recurring");
  await tan.screenshot({ path: OUT + "recurring-list.png", fullPage: true });
  console.log("\nTekrarlayan gider akışı tamamlandı.");
} catch (e) {
  console.error("✗ BAŞARISIZ:", e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
