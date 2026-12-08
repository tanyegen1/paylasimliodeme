// Telefon bildirimi ve dekont, gerçek tarayıcıda uçtan uca:
//  - Alacaklı Profil'den bildirimleri açar, deneme bildirimi gelir.
//  - Borçlu (hesapsız, ödeme bağlantısıyla) dekont ekleyerek "Ödeme yaptım" der.
//  - Alacaklıya şifreli bildirim gider; service worker bildirimi gösterir; alacaklı dekontu görüp onaylar.
//  - iPhone'da (ana ekrana eklenmemişken) nasıl açılacağı anlatılır.
// Gerçek bildirim servisi (Google/Apple) yerine bu betiğin açtığı sahte servis kullanılır; sunucu
// PUSH_TEST_ORIGIN=http://127.0.0.1:9787 ile başlatılmış olmalı. Tarayıcının abonelik nesnesi de sahtedir;
// sunucu tarafı (şifreleme, VAPID imzası, kuyruk) ve service worker gerçektir.
// Çalıştırma: `PUSH_TEST_ORIGIN=http://127.0.0.1:9787 npm start` açıkken `npm run test:e2e:push`.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { createECDH, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const ece = require("http_ece");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const PUSH_PORT = Number(process.env.PUSH_PORT ?? 9787);
const OUT = new URL("./screenshots/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const ok = (m) => console.log("✓", m);
const errors = [];

// Sahte bildirim servisi
const inbox = [];
const server = createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => { inbox.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks) }); res.statusCode = 201; res.end(); });
});
await new Promise((r) => server.listen(PUSH_PORT, "127.0.0.1", r));
const device = createECDH("prime256v1");
device.generateKeys();
const auth = randomBytes(16);
const endpoint = `http://127.0.0.1:${PUSH_PORT}/push/tan-${Date.now()}`;
const decrypt = (body) => JSON.parse(ece.decrypt(body, { version: "aes128gcm", privateKey: device, authSecret: auth }).toString("utf8"));
async function nextPush(after) {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    const m = inbox.slice(after).find((x) => x.path.startsWith(endpoint.slice(endpoint.indexOf("/push/"))));
    if (m) return decrypt(m.body);
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Bildirim sahte servise ulaşmadı (sunucu PUSH_TEST_ORIGIN ile mi başlatıldı?)");
}

// Tam Chromium (yeni headless): bildirim izni ve service worker bildirimleri gerçek tarayıcıdaki gibi çalışır.
const browser = await chromium.launch({ channel: "chromium" });
try {
  // Alacaklı: bildirim izni verilmiş telefon; tarayıcı aboneliği sahte servise bağlı
  const tanCtx = await browser.newContext({ ...devices["Pixel 7"], locale: "tr-TR" });
  await tanCtx.grantPermissions(["notifications"], { origin: BASE });
  await tanCtx.addInitScript(({ endpoint, p256dh, auth }) => {
    const KEY = "e2e_fake_push_key";
    const make = (bytes) => ({
      endpoint, options: { applicationServerKey: new Uint8Array(bytes).buffer, userVisibleOnly: true },
      toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh, auth } }),
      unsubscribe: async () => { localStorage.removeItem(KEY); return true; },
    });
    PushManager.prototype.subscribe = async function (opts) {
      const bytes = Array.from(new Uint8Array(opts.applicationServerKey.buffer ?? opts.applicationServerKey));
      localStorage.setItem(KEY, JSON.stringify(bytes));
      return make(bytes);
    };
    PushManager.prototype.getSubscription = async function () {
      const v = localStorage.getItem(KEY);
      return v ? make(JSON.parse(v)) : null;
    };
  }, { endpoint, p256dh: device.getPublicKey().toString("base64url"), auth: auth.toString("base64url") });
  const tan = await tanCtx.newPage();
  tan.setDefaultTimeout(15000);
  tan.on("pageerror", (e) => errors.push(e.message));
  const see = (p, s) => p.getByText(s, { exact: false }).first().waitFor();

  await tan.goto(BASE + "/login?mode=register");
  await tan.getByLabel("Adın").fill("Tan");
  await tan.getByLabel("E-posta", { exact: true }).fill(`tan-push-${Date.now()}@paydatr.test`);
  await tan.getByLabel(/^Parola/).fill("tan-parola-1");
  await tan.getByRole("checkbox").first().check();
  await tan.getByRole("button", { name: "Hesap oluştur" }).click();
  await tan.waitForURL(BASE + "/");

  await tan.goto(BASE + "/profile");
  await tan.getByLabel(/IBAN \(/).fill("TR33 0006 1005 1978 6457 8413 26");
  await tan.getByRole("button", { name: "Kaydet", exact: true }).first().click();
  await see(tan, "Kaydedildi.");
  await tan.getByRole("button", { name: "Bu cihazda bildirimleri aç" }).click();
  await see(tan, "Bu cihazda açık");
  await tan.locator("[data-push-state=on]").scrollIntoViewIfNeeded();
  await tan.screenshot({ path: OUT + "push-01-profil-acik.png" });
  let mark = inbox.length;
  await tan.getByRole("button", { name: "Deneme bildirimi gönder" }).click();
  await see(tan, "Deneme bildirimi gönderildi");
  const test = await nextPush(mark);
  if (!test.body.startsWith("Bildirimler çalışıyor")) throw new Error("Deneme bildirimi metni beklenen değil: " + test.body);
  ok("Profil'den bildirim açıldı; deneme bildirimi şifreli ve Türkçe geldi");

  // Kayıt sayfa yenilenince de "açık" görünür
  await tan.reload();
  await see(tan, "Bu cihazda açık");

  // Grup + geçici üye + harcama
  await tan.goto(BASE + "/groups/new");
  await tan.getByLabel("Grup adı").fill("Bodrum");
  await tan.getByPlaceholder("İsim yaz").fill("Zeynep");
  await tan.getByRole("button", { name: "Ekle", exact: true }).click();
  await tan.getByRole("button", { name: "Grubu kur" }).click();
  await see(tan, "hazır");
  await tan.getByRole("link", { name: "İlk harcamayı ekle" }).click();
  await tan.getByLabel("Ne için?").fill("Akşam yemeği");
  await tan.getByLabel("Tutar", { exact: true }).fill("1.240,50");
  await tan.getByRole("button", { name: "Harcamayı ekle" }).last().click();
  await tan.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
  const groupUrl = tan.url().replace(/\/expenses\/.*/, "");
  await tan.goto(groupUrl + "?tab=balances");
  await tan.getByRole("button", { name: "Ödeme iste" }).first().click();
  const shareText = await tan.locator("p", { hasText: "/pay/" }).first().innerText();
  const payUrl = shareText.match(/https?:\/\/\S+\/pay\/[0-9a-f]+/)[0].replace(/^https?:\/\/[^/]+/, BASE);
  ok("Ödeme bağlantısı oluşturuldu");

  // Borçlu: hesabı yok, bağlantıyı WhatsApp'tan açtı
  const proofPage = await (await browser.newContext()).newPage();
  await proofPage.setContent(`<div style="font:20px sans-serif;padding:24px;width:360px;background:#fff">Test bankası · Örnek dekont<br><b>620,25 TL</b><br>Alıcı: Tan</div>`);
  const proofFile = OUT + "e2e-ornek-dekont.png";
  writeFileSync(proofFile, await proofPage.locator("div").screenshot());
  const zeynep = await (await browser.newContext({ ...devices["iPhone 13"], locale: "tr-TR" })).newPage();
  zeynep.setDefaultTimeout(15000);
  zeynep.on("pageerror", (e) => errors.push(e.message));
  await zeynep.goto(payUrl);
  await see(zeynep, "₺620,25");
  await zeynep.getByRole("button", { name: /Alıcının IBAN.ını kopyala/ }).click();
  await see(zeynep, "TR33 0006 1005 1978 6457 8413 26");
  await zeynep.locator("input[type=file]").setInputFiles(proofFile);
  await see(zeynep, "e2e-ornek-dekont");
  await zeynep.screenshot({ path: OUT + "push-02-dekont-ekli.png", fullPage: true });
  mark = inbox.length;
  await zeynep.getByRole("button", { name: "Ödeme yaptım" }).click();
  await see(zeynep, "Bildirimin iletildi");
  ok("Hesapsız borçlu dekontu ekleyip “Ödeme yaptım” dedi");

  // Alacaklıya bildirim: dekont ekli olduğunu söyler, ödeme sekmesini açar
  const note = await nextPush(mark);
  if (note.title !== "Bodrum" || !/Zeynep, ₺620,25 ödediğini bildirdi ve dekont ekledi/.test(note.body) || !/\/groups\/[0-9a-f-]{36}\?tab=payments$/.test(note.url)) {
    throw new Error("Bildirim içeriği beklenen değil: " + JSON.stringify(note));
  }
  ok("Alacaklıya bildirim gitti: “Zeynep, ₺620,25 ödediğini bildirdi ve dekont ekledi…”");

  // Service worker bu içeriği gerçekten bildirim olarak gösteriyor mu?
  const cdp = await tanCtx.newCDPSession(tan);
  let regs = [];
  cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => { regs = e.registrations; });
  await cdp.send("ServiceWorker.enable");
  const end = Date.now() + 5000;
  while (!regs.some((r) => !r.isDeleted) && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
  const reg = regs.find((r) => !r.isDeleted);
  if (!reg) throw new Error("Service worker kayıtlı değil");
  await cdp.send("ServiceWorker.deliverPushMessage", { origin: new URL(BASE).origin, registrationId: reg.registrationId, data: JSON.stringify(note) });
  const shown = await tan.evaluate(async () => {
    const r = await navigator.serviceWorker.ready;
    for (let i = 0; i < 50; i++) {
      const n = await r.getNotifications();
      if (n.length) return n.map((x) => ({ title: x.title, body: x.body, url: x.data?.url }));
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return [];
  });
  if (!shown.some((n) => n.title === "Bodrum" && n.body === note.body && n.url === note.url)) throw new Error("Service worker bildirimi göstermedi: " + JSON.stringify(shown));
  ok("Service worker bildirimi gösterdi (başlık: grup adı, dokununca ödemeler sekmesi)");

  // Alacaklı dekontu görür, sonra onaylar
  await tan.goto(groupUrl + "?tab=payments");
  await see(tan, "Ödendi olarak bildirildi");
  await tan.getByRole("button", { name: "Dekontu gör" }).click();
  const img = tan.getByRole("img", { name: "Dekont" });
  await img.waitFor();
  await tan.waitForFunction(() => [...document.querySelectorAll("dialog img")].some((i) => i.complete && i.naturalWidth > 0));
  await tan.waitForTimeout(400);
  await tan.screenshot({ path: OUT + "push-03-dekont-gor.png" });
  await tan.keyboard.press("Escape");
  await tan.getByRole("button", { name: "Ödemeyi aldım, onayla" }).click();
  await see(tan, "Alıcı tarafından onaylandı");
  ok("Alacaklı dekontu gördü ve ödemeyi onayladı");

  // Ana sayfadaki bildirim kartı: izin verilmemiş, yeni bir telefonda bir kez sorulur
  const fresh = await (await browser.newContext({ ...devices["Pixel 7"], locale: "tr-TR" })).newPage();
  fresh.setDefaultTimeout(15000);
  await fresh.goto(BASE + "/login?mode=register");
  await fresh.getByLabel("Adın").fill("Defne");
  await fresh.getByLabel("E-posta", { exact: true }).fill(`defne-push-${Date.now()}@paydatr.test`);
  await fresh.getByLabel(/^Parola/).fill("defne-parola-1");
  await fresh.getByRole("checkbox").first().check();
  await fresh.getByRole("button", { name: "Hesap oluştur" }).click();
  await fresh.waitForURL(BASE + "/");
  await fresh.goto(BASE + "/activity");
  await see(fresh, "Telefonuna bildirim gelsin mi?");
  await fresh.screenshot({ path: OUT + "push-04-soru-karti.png" });
  await fresh.getByRole("button", { name: "Şimdi değil" }).click();
  await fresh.reload();
  await see(fresh, "Hareketler");
  if (await fresh.getByText("Telefonuna bildirim gelsin mi?").count()) throw new Error("“Şimdi değil” sonrası kart yine çıktı");
  ok("Bildirim kartı bir kez soruluyor; “Şimdi değil” denince çıkmıyor");

  // iPhone, Safari sekmesi (ana ekrana eklenmemiş): nasıl açılacağı anlatılır
  const iosCtx = await browser.newContext({ ...devices["iPhone 13"], locale: "tr-TR" });
  await iosCtx.addInitScript(() => { delete window.PushManager; });
  const ios = await iosCtx.newPage();
  ios.setDefaultTimeout(15000);
  await ios.goto(BASE + "/login?mode=register");
  await ios.getByLabel("Adın").fill("Mert");
  await ios.getByLabel("E-posta", { exact: true }).fill(`mert-push-${Date.now()}@paydatr.test`);
  await ios.getByLabel(/^Parola/).fill("mert-parola-1");
  await ios.getByRole("checkbox").first().check();
  await ios.getByRole("button", { name: "Hesap oluştur" }).click();
  await ios.waitForURL(BASE + "/");
  await ios.goto(BASE + "/profile");
  await see(ios, "önce uygulamayı ana ekrana ekle");
  await ios.locator("[data-push-state]").scrollIntoViewIfNeeded();
  await ios.screenshot({ path: OUT + "push-05-iphone.png" });
  ok("iPhone Safari'de ana ekrana ekleme adımları gösteriliyor");

  const real = errors.filter((e) => !/favicon|Failed to load resource/.test(e));
  if (real.length) throw new Error("Tarayıcı hataları: " + real.join(" | "));
  ok("Sayfa hatası yok");
  console.log("\nBildirim ve dekont akışı tamam.");
} catch (e) {
  console.error("✗", e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
