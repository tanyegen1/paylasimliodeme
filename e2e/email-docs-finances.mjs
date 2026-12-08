// E-posta (doğrulama, parola sıfırlama), harcamaya belge (grup kuralı) ve Finansım sayfası.
// Sunucu şu ayarlarla açık olmalı (sahte e-posta servisi bu betik içinde 127.0.0.1:9788'de açılır):
//   EMAIL_PROVIDER=resend RESEND_API_KEY=re_test EMAIL_FROM="Payda <bildirim@paydatr.test>" EMAIL_TEST_BASE_URL=http://127.0.0.1:9788
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = new URL("./screenshots/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const ok = (m) => console.log("✓", m);
const see = (p, t) => p.getByText(t, { exact: false }).first().waitFor();
const stamp = Date.now();
const errors = [];
let tanPage; // hata anında ekran görüntüsü için

// Sahte e-posta servisi: Resend ile aynı istek biçimini kabul eder ve gelen e-postaları saklar.
const inbox = [];
const mailServer = createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    if (req.method === "POST" && req.url === "/emails" && req.headers.authorization === "Bearer re_test") {
      inbox.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      res.setHeader("content-type", "application/json"); res.end('{"id":"e2e"}');
    } else { res.statusCode = 401; res.end(); }
  });
});
await new Promise((r) => mailServer.listen(9788, "127.0.0.1", r));
async function mailFor(email, kind) {
  for (let i = 0; i < 100; i++) {
    const m = inbox.find((x) => x.to[0] === email && x.text.includes(`/${kind}/`));
    if (m) return m.text.match(new RegExp(`https?://\\S+/${kind}/[A-Za-z0-9_-]+`))[0].replace(/^https?:\/\/[^/]+/, BASE);
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`${kind} e-postası gelmedi: ${email}`);
}

const browser = await chromium.launch();
const mk = async (locale = "tr-TR") => {
  const c = await browser.newContext({ ...devices["iPhone 13"], locale });
  const p = await c.newPage(); p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
};
const noOverflow = async (p, where) => {
  if (await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error(`Yatay taşma: ${where}`);
};

try {
  // 1) Kayıt → doğrulama e-postası → doğrula
  const email = `tan-${stamp}@paydatr.test`;
  const tan = await mk(); tanPage = tan;
  await tan.goto(BASE + "/login?mode=register");
  await tan.getByLabel("Adın").fill("Tan");
  await tan.getByLabel("E-posta", { exact: true }).fill(email);
  await tan.getByLabel(/^Parola/).fill("eski-parola-1");
  await tan.getByRole("checkbox").first().check();
  await tan.getByRole("button", { name: "Hesap oluştur" }).click();
  await tan.waitForURL(BASE + "/");
  await tan.goto(BASE + "/profile");
  await see(tan, "E-posta adresin henüz doğrulanmadı");
  const verifyUrl = await mailFor(email, "verify");
  await tan.goto(verifyUrl);
  await see(tan, email);
  await tan.getByRole("button", { name: "E-postamı doğrula" }).click();
  await see(tan, "E-postan doğrulandı");
  await tan.goto(BASE + "/profile");
  await see(tan, "E-posta doğrulandı");
  ok("Kayıttan sonra doğrulama e-postası geldi; bağlantı ve düğmeyle adres doğrulandı");

  // 2) Parolamı unuttum → e-posta → yeni parola → giriş
  await tan.getByRole("button", { name: "Çıkış yap" }).click();
  await tan.waitForURL(BASE + "/");
  await tan.goto(BASE + "/login");
  await tan.getByRole("link", { name: "Parolamı unuttum" }).click();
  await tan.waitForURL("**/forgot");
  await tan.getByLabel("E-posta").fill(email);
  await tan.getByRole("button", { name: "Bağlantıyı gönder" }).click();
  await see(tan, "E-postanı kontrol et");
  await tan.screenshot({ path: OUT + "60-parola-sifirlama-istendi.png" });
  const resetUrl = await mailFor(email, "reset");
  // Kayıtlı olmayan adres de aynı yanıtı alır (hangi e-postanın kayıtlı olduğu anlaşılmaz).
  const stranger = await mk();
  await stranger.goto(BASE + "/forgot");
  await stranger.getByLabel("E-posta").fill(`yok-${stamp}@paydatr.test`);
  await stranger.getByRole("button", { name: "Bağlantıyı gönder" }).click();
  await see(stranger, "E-postanı kontrol et");
  await tan.goto(resetUrl);
  await see(tan, "Yeni parola belirle");
  await tan.getByLabel(/^Yeni parola(?! \(tekrar)/).fill("yeni-parola-2");
  await tan.getByLabel("Yeni parola (tekrar)").fill("yeni-parola-3");
  await tan.getByRole("button", { name: "Parolayı kaydet" }).click();
  await see(tan, "İki parola aynı değil");
  await tan.getByLabel("Yeni parola (tekrar)").fill("yeni-parola-2");
  await tan.screenshot({ path: OUT + "61-yeni-parola.png" });
  await tan.getByRole("button", { name: "Parolayı kaydet" }).click();
  await tan.waitForURL(BASE + "/");
  await tan.goto(resetUrl);
  await see(tan, "Bu bağlantı artık geçerli değil");
  await tan.goto(BASE + "/profile");
  await tan.getByRole("button", { name: "Çıkış yap" }).click();
  await tan.waitForURL(BASE + "/");
  await tan.goto(BASE + "/login");
  await tan.getByLabel("E-posta", { exact: true }).fill(email);
  await tan.getByLabel(/^Parola/).fill("eski-parola-1");
  await tan.getByRole("button", { name: "Giriş yap" }).click();
  await see(tan, "E-posta ya da parola");
  await tan.getByLabel(/^Parola/).fill("yeni-parola-2");
  await tan.getByRole("button", { name: "Giriş yap" }).click();
  await tan.waitForURL(BASE + "/");
  ok("Parolamı unuttum: e-postadaki bağlantıyla yeni parola belirlendi; bağlantı ikinci kez çalışmıyor; eski parola geçersiz");

  // 3) Belgesi zorunlu grup
  await tan.goto(BASE + "/groups/new");
  await tan.getByRole("button", { name: /Şirket/ }).click();
  await tan.getByLabel("Grup adı").fill("Ofis giderleri");
  await tan.locator("summary", { hasText: "Para birimi ve hatırlatmalar" }).click();
  await tan.getByLabel(/Her harcamaya belge zorunlu olsun/).check();
  await tan.getByRole("button", { name: "Grubu kur" }).click();
  await see(tan, "hazır");
  await tan.getByRole("link", { name: "Gruba git" }).click();
  await tan.waitForURL(/\/groups\/[0-9a-f-]{36}$/);
  const groupUrl = tan.url();
  await tan.goto(groupUrl + "/expenses/new");
  await see(tan, "Belge (bu grupta zorunlu)");
  await tan.locator("#amount").fill("1.250");
  await tan.getByLabel("Ne için?").fill("Toner");
  await tan.getByRole("button", { name: /Harcamayı ekle/ }).click();
  await see(tan, "her harcamaya belge");
  const shot = await (await browser.newContext()).newPage();
  await shot.setContent(`<div style="font:20px sans-serif;padding:24px;width:360px;background:#fff">Örnek fatura · Toner<br><b>1.250,00 TL</b></div>`);
  const docFile = OUT + "e2e-ornek-fatura.png";
  writeFileSync(docFile, await shot.locator("div").screenshot());
  await tan.locator('[data-testid="attachment-picker"] input[type=file]').setInputFiles(docFile);
  await see(tan, "e2e-ornek-fatura");
  if (await tan.getByRole("alert").filter({ hasText: "belge" }).count()) throw new Error("Belge seçildikten sonra uyarı kalmış");
  await tan.screenshot({ path: OUT + "62-belge-zorunlu.png", fullPage: true });
  await tan.getByRole("button", { name: /Harcamayı ekle/ }).click();
  await tan.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
  await tan.getByRole("img", { name: "Belge" }).waitFor();
  await tan.screenshot({ path: OUT + "63-harcama-belgeli.png", fullPage: true });
  await tan.goto(groupUrl + "?tab=expenses");
  await tan.getByLabel("Belge ekli").first().waitFor();
  ok("Belgesi zorunlu grupta belgesiz harcama reddedildi; fatura eklenince kaydedildi ve görünüyor");

  // İsteğe bağlı grup: belge sorulur ama zorunlu değil
  await tan.goto(BASE + "/groups/new");
  await tan.getByLabel("Grup adı").fill("Ev");
  await tan.getByRole("button", { name: "Grubu kur" }).click();
  await see(tan, "hazır");
  await tan.getByRole("link", { name: "Gruba git" }).click();
  await tan.waitForURL(/\/groups\/[0-9a-f-]{36}$/);
  const homeUrl = tan.url();
  for (const [title, amount, cat] of [["Market", "840", /Market/], ["Elektrik", "1.200", /Fatura/]]) {
    await tan.goto(homeUrl + "/expenses/new");
    await see(tan, "Belge (isteğe bağlı)");
    await tan.locator("#amount").fill(amount);
    await tan.getByLabel("Ne için?").fill(title);
    await tan.getByRole("group", { name: "Kategori" }).getByRole("button", { name: cat }).click();
    await tan.getByRole("button", { name: /Harcamayı ekle/ }).click();
    await tan.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
  }
  ok("Kural kapalı grupta belgesiz harcama eklenebiliyor");

  // 4) Ana sayfadaki "Bu ay harcamaların" kartı → Finansım
  await tan.goto(BASE + "/");
  await see(tan, "Bu ay harcamaların");
  const homeTotal = await tan.getByTestId("home-spend-total").innerText();
  if (!homeTotal.includes("3.290")) throw new Error(`Ana sayfa harcama özeti beklenmedik: ${homeTotal}`);
  await noOverflow(tan, "Ana sayfa");
  await tan.locator('section[aria-labelledby="home-spend"]').screenshot({ path: OUT + "66-anasayfa-harcamalarim.png" });
  await tan.getByRole("link", { name: "Harcamalarımı gör" }).click();
  await tan.waitForURL("**/finances");
  ok("Ana sayfada bu ayın harcama özeti ve “Harcamalarımı gör” tuşu var");
  await tan.goto(BASE + "/");
  await tan.getByRole("link", { name: "Finansım" }).click();
  await tan.waitForURL("**/finances");
  await see(tan, "Payına düşen");
  const total = await tan.getByTestId("fin-total").innerText();
  if (!total.includes("3.290")) throw new Error(`Finansım toplamı beklenmedik: ${total}`);
  await see(tan, "Kategoriye göre");
  await see(tan, "Ofis giderleri");
  await see(tan, "En büyük harcamaların");
  await noOverflow(tan, "Finansım");
  await tan.waitForTimeout(1200); // açılış animasyonu bitsin
  await tan.screenshot({ path: OUT + "64-finansim-ay.png", fullPage: true });
  await tan.getByText("Tablo olarak gör").click();
  await tan.getByRole("cell", { name: /₺3\.290,00/ }).waitFor();
  // Kategoriye dokununca o kategorideki harcamalar listelenir
  await tan.locator('section[aria-labelledby="fin-cat"]').getByRole("link", { name: /^Market/ }).click();
  await see(tan, "Market harcamaların");
  const catList = await tan.locator("#fin-top").innerText();
  if (!catList.includes("Market") || catList.includes("Elektrik") || catList.includes("Toner")) throw new Error("Kategori listesi beklenmedik: " + catList);
  await tan.waitForTimeout(600);
  await tan.screenshot({ path: OUT + "67-finansim-kategori.png", fullPage: true });
  await tan.getByRole("link", { name: "Tümü" }).click();
  await see(tan, "En büyük harcamaların");
  ok("Finansım: kategoriye dokununca o kategorideki harcamalar listeleniyor");
  await tan.getByRole("link", { name: "Yıl" }).click();
  await see(tan, "Aylara göre");
  await tan.getByRole("link", { name: "Hafta" }).click();
  await see(tan, "Günlere göre");
  await tan.getByRole("link", { name: "Önceki dönem" }).click();
  await see(tan, "Bu dönemde payına düşen harcama yok");
  ok("Finansım: dönem toplamı, kategori ve grup kırılımı, grafik ve tablo görünümü; hafta/ay/yıl geçişi");

  // Arapça (sağdan sola)
  await tan.context().addCookies([{ name: "pz_lang", value: "ar", url: BASE }]);
  await tan.goto(BASE + "/finances");
  await see(tan, "حصتك");
  if ((await tan.getAttribute("html", "dir")) !== "rtl") throw new Error("Arapça Finansım sağdan sola değil");
  await noOverflow(tan, "Finansım (Arapça)");
  await tan.waitForTimeout(1200);
  await tan.screenshot({ path: OUT + "65-finansim-ar.png", fullPage: true });
  ok("Finansım Arapçada sağdan sola, taşma yok");

  if (errors.length) throw new Error("Sayfa hatası: " + errors.join(" | "));
  ok("Sayfa hatası yok");
  console.log("\nE-posta, belge ve Finansım akışı tamam.");
} catch (e) {
  console.error("✗ BAŞARISIZ:", e.message);
  await tanPage?.screenshot({ path: OUT + "hata-email-docs-finances.png", fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  mailServer.close();
}
