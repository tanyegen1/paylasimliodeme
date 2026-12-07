// Özellik akışı (demo verisi olmadan, gerçek kayıtla):
// ortak fiş paylaşımı (kalem girişi → seçim → onay), iPhone galeri yükleme düzeltmesi, metinden harcama taslağı.
// Çalıştırma: uygulama BASE_URL'de açıkken `npm run test:e2e:features` (DATABASE_URL verilirse dosya boyutu da kontrol edilir).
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

try {
  // Kurulum: Tan bir yemek grubu kurar, Can davetle e-postayla katılır
  const tan = await mk();
  await register(tan, "Tan");
  await tan.goto(BASE + "/groups/new");
  await tan.getByRole("button", { name: /Yemek/ }).click();
  await tan.getByLabel("Grup adı").fill("Cuma yemeği");
  await tan.getByRole("button", { name: "Grubu kur" }).click();
  await see(tan, "hazır");
  const share = await tan.locator("p", { hasText: "/join/" }).first().innerText();
  const invite = share.match(/https?:\/\/\S+\/join\/\S+/)[0].replace(/^https?:\/\/[^/]+/, BASE);
  await tan.getByRole("link", { name: "Gruba git" }).click();
  await tan.waitForURL(/\/groups\/[0-9a-f-]{36}/);
  const group = BASE + new URL(tan.url()).pathname;
  const can = await mk();
  await can.goto(invite);
  await can.getByLabel("Adın").fill("Can");
  await can.getByLabel("E-posta", { exact: true }).fill(`can-${stamp}@paydatr.test`);
  await can.getByLabel(/^Parola/).fill("can-parola-1");
  await can.getByRole("checkbox").first().check();
  await can.getByRole("button", { name: "Gruba katıl" }).click();
  await can.waitForURL(/\/groups\/[0-9a-f-]{36}/);
  ok("Kurulum: yemek grubu, Can e-postayla katıldı");

  // 1) iPhone düzeltmesi: kamera ve galeri ayrı; büyük galeri fotoğrafı küçültülüp JPEG yüklenir
  await tan.goto(group + "/receipts/new");
  const inputs = await tan.locator('input[type="file"]').evaluateAll((els) => els.map((e) => e.getAttribute("capture")));
  if (inputs.length !== 2 || inputs.filter(Boolean).length !== 1) throw new Error("Kamera/galeri girişleri hatalı: " + JSON.stringify(inputs));
  const big = await tan.evaluate(async () => {
    const c = document.createElement("canvas"); c.width = 3600; c.height = 2400;
    const x = c.getContext("2d"); const d = x.createImageData(c.width, c.height);
    let seed = 7; for (let i = 0; i < d.data.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d.data[i] = (i & 3) === 3 ? 255 : seed & 255; }
    x.putImageData(d, 0, 0);
    const b = await new Promise((r) => c.toBlob(r, "image/png")); const buf = new Uint8Array(await b.arrayBuffer());
    let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s);
  });
  const bigBuf = Buffer.from(big, "base64");
  if (bigBuf.length <= 8 * 1024 * 1024) throw new Error("Test fotoğrafı 8 MB'tan büyük olmalı");
  const uploaded = tan.waitForResponse((r) => r.url().endsWith("/api/upload"));
  await tan.locator('input[type="file"]:not([capture])').setInputFiles({ name: "IMG_0001.png", mimeType: "image/png", buffer: bigBuf });
  const up = await uploaded; const upJson = await up.json();
  if (up.status() !== 200 || upJson.mime !== "image/jpeg") throw new Error("Büyük fotoğraf yüklenemedi: " + up.status());
  let stored = "?";
  if (process.env.DATABASE_URL) {
    const { Client } = require("pg");
    const db = new Client({ connectionString: process.env.DATABASE_URL }); await db.connect();
    const row = (await db.query("select size_bytes from attachments where id=$1", [upJson.id])).rows[0]; await db.end();
    if (!row || row.size_bytes > 7 * 1024 * 1024) throw new Error("Saklanan dosya 7 MB sınırını aşıyor");
    stored = (row.size_bytes / 1048576).toFixed(1);
  }
  await see(tan, "Fotoğraf eklendi");
  if (!(await tan.getByAltText("Yüklenen fiş fotoğrafı").isVisible())) throw new Error("Fotoğraf önizlemesi görünmüyor");
  await see(tan, "kalemleri aşağıya yaz");
  ok(`Galeriden ${(bigBuf.length / 1048576).toFixed(1)} MB fotoğraf → ${stored} MB JPEG olarak yüklendi; kamera ve galeri ayrı`);

  // 2) Ortak fiş: kalemler → seçime aç → Can kendi kalemini seçer → Tan onaylar
  await tan.getByLabel("Başlık").fill("Meyhane hesabı");
  const rows = [["Rakı", "900"], ["Levrek", "480"], ["Künefe", "180"]];
  for (let i = 0; i < rows.length; i++) {
    if (i > 0) await tan.getByRole("button", { name: "Kalem ekle" }).click();
    await tan.getByLabel("Kalem adı").nth(i).fill(rows[i][0]);
    await tan.getByLabel("Kalem tutarı").nth(i).fill(rows[i][1]);
  }
  await tan.getByRole("button", { name: "Kaydet ve seçime aç" }).click();
  await tan.waitForURL(/\/receipts\/[0-9a-f-]{36}$/);
  const receiptUrl = BASE + new URL(tan.url()).pathname;
  await tan.getByRole("button", { name: /Rakı/ }).click();
  await tan.getByRole("button", { name: /Rakı/, pressed: true }).waitFor();
  await can.goto(receiptUrl);
  await see(can, "Kendi ürünlerini seç");
  await can.getByRole("button", { name: /Rakı/ }).click();
  await can.getByRole("button", { name: /Künefe/ }).click();
  await can.getByRole("button", { name: /Künefe/, pressed: true }).waitFor();
  await see(can, "Fişi ekleyen kişi dağılımı onaylayınca");
  ok("Can kendi telefonundan kalem seçti; onay yetkisi yok");
  await tan.reload();
  tan.once("dialog", (d) => d.accept());
  await tan.getByRole("button", { name: "Sahipsizleri herkese böl ve onayla" }).click();
  await tan.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
  await see(tan, "₺1.560,00");
  ok("Tan dağılımı onayladı; harcama ₺1.560,00");

  // 3) Metinden harcama taslağı: önce soru, sonra kişi başı hesap ve onay
  await tan.goto(group + "/quick");
  await tan.getByRole("textbox").fill("Taksiye 300 TL verdim, üçümüze böl");
  await tan.getByRole("button", { name: "Taslağı hazırla" }).click();
  await see(tan, "Kimler katılıyor?");
  await tan.getByRole("textbox").fill("Taksiye 300 TL verdim, ikimize böl");
  await tan.getByRole("button", { name: "Taslağı hazırla" }).click();
  await see(tan, "₺150,00");
  await see(tan, "Henüz hiçbir şey kaydedilmedi");
  await tan.getByRole("button", { name: "Onayla ve ekle" }).click();
  await tan.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
  ok("Metinden taslak: belirsizlikte soru, sonra kişi başı hesap; onaydan sonra kaydedildi");

  // 4) Hiçbir sayfada demo izi yok
  for (const path of ["/", "/login", "/groups", "/profile"]) {
    const html = await (await tan.request.get(BASE + path)).text();
    if (/DEMO|demo hesab/i.test(html.replace(/<script[\s\S]*?<\/script>/g, ""))) throw new Error("Sayfada demo izi: " + path);
  }
  ok("Sayfalarda demo izi yok");
  console.log("\nÖzellik akışı tamamlandı.");
} catch (e) {
  console.error("✗ BAŞARISIZ:", e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
