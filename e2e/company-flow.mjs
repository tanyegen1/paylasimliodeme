// Şirket giderleri senaryosu (canlı ortam ayarlarıyla, DEMO_MODE kapalı):
// Kurucu e-postayla kaydolur → "İş / Şirket" grubu kurar → Yunus ve Kerem davetle e-postayla katılır →
// herkes gider ekler → herkes tüm giderleri görür → çıkış/giriş sonrası veriler yerinde → CSV dışa aktarım (premium).
// Çalıştırma: uygulama BASE_URL'de açıkken `node e2e/company-flow.mjs` (PREMIUM_EMAILS=kurucu e-postası).
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const FOUNDER = process.env.FOUNDER_EMAIL ?? "tan@paydatr.test";
const OUT = new URL("./screenshots/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const ok = (m) => console.log("✓", m);
const browser = await chromium.launch();
const mk = async () => { const c = await browser.newContext({ ...devices["iPhone 13"], locale: "tr-TR" }); const p = await c.newPage(); p.setDefaultTimeout(15000); return p; };
const see = (p, t) => p.getByText(t, { exact: false }).first().waitFor();
const stamp = Date.now();

async function addExpense(p, groupUrl, title, amount) {
  await p.goto(groupUrl + "/expenses/new");
  await p.locator("#amount").fill(amount);
  await p.getByLabel("Ne için?").fill(title);
  await p.getByRole("button", { name: /Harcamayı ekle/ }).click();
  await p.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
}

try {
  // 1) Kurucu kaydı
  const tan = await mk();
  await tan.goto(BASE + "/login?mode=register");
  await tan.getByLabel("Adın").fill("Tan");
  await tan.getByLabel("E-posta", { exact: true }).fill(FOUNDER);
  await tan.getByLabel(/^Parola/).fill("kurucu-parola-1");
  await tan.getByRole("checkbox").first().check();
  await tan.getByRole("button", { name: "Hesap oluştur" }).click();
  await tan.waitForURL(BASE + "/");
  if (await tan.getByText("DEMO ortamı").count()) throw new Error("Canlı ortamda DEMO şeridi görünüyor");
  ok("Kurucu e-postayla kaydoldu; DEMO şeridi yok");

  // 2) Şirket grubu
  await tan.goto(BASE + "/groups/new");
  await tan.getByRole("button", { name: /Şirket/ }).click();
  await tan.getByLabel("Grup adı").fill("Şirket giderleri");
  await tan.getByRole("button", { name: "Grubu kur" }).click();
  await see(tan, "hazır");
  if (await tan.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error("Grup kurulduktan sonraki ekran yana taşıyor");
  const share = await tan.locator("p", { hasText: "/join/" }).first().innerText();
  const invite = share.match(/https?:\/\/\S+\/join\/\S+/)[0].replace(/^https?:\/\/[^/]+/, BASE);
  await tan.getByRole("link", { name: "Gruba git" }).click();
  await tan.waitForURL(/\/groups\/[0-9a-f-]{36}/);
  const groupPath = new URL(tan.url()).pathname;
  await tan.screenshot({ path: OUT + "40-sirket-grup.png" });
  ok("“İş / Şirket” grubu kuruldu, davet bağlantısı alındı");

  // 3) Yunus ve Kerem davetle, e-postayla katılır ve gider ekler
  const people = {};
  for (const [name, title, amount] of [["Yunus", "Alan adı", "450"], ["Kerem", "Sunucu", "1.200"]]) {
    const p = await mk();
    await p.goto(invite);
    await see(p, "Tan seni davet ediyor");
    await p.getByLabel("Adın").fill(name);
    await p.getByLabel("E-posta", { exact: true }).fill(`${name.toLowerCase()}-${stamp}@paydatr.test`);
    await p.getByLabel(/^Parola/).fill(`${name.toLowerCase()}-parola-1`);
    await p.getByRole("checkbox").first().check();
    await p.getByRole("button", { name: "Gruba katıl" }).click();
    await p.waitForURL(/\/groups\/[0-9a-f-]{36}/);
    await addExpense(p, BASE + groupPath, title, amount);
    people[name] = p;
    ok(`${name} e-postayla katıldı ve “${title}” giderini ekledi`);
  }
  await addExpense(tan, BASE + groupPath, "Yazılım aboneliği", "300");
  ok("Kurucu da gider ekledi");

  // 4) Herkes tüm giderleri görüyor
  for (const [who, p] of [["Tan", tan], ["Yunus", people.Yunus], ["Kerem", people.Kerem]]) {
    await p.goto(BASE + groupPath + "?tab=expenses");
    for (const t of ["Alan adı", "Sunucu", "Yazılım aboneliği"]) await see(p, t);
    ok(`${who} üç gideri de görüyor`);
  }
  await tan.goto(BASE + groupPath + "?tab=expenses");
  await tan.screenshot({ path: OUT + "41-sirket-giderler.png", fullPage: true });

  // 5) Çıkış yapıp yeniden girince her şey yerinde (kalıcı hesap)
  await people.Kerem.goto(BASE + "/profile");
  await people.Kerem.getByRole("button", { name: "Çıkış yap" }).click();
  await people.Kerem.waitForURL(BASE + "/");
  await people.Kerem.goto(BASE + "/login");
  await people.Kerem.getByLabel("E-posta", { exact: true }).fill(`kerem-${stamp}@paydatr.test`);
  await people.Kerem.getByLabel(/^Parola/).fill("kerem-parola-1");
  await people.Kerem.getByRole("button", { name: "Giriş yap" }).click();
  await people.Kerem.waitForURL(BASE + "/");
  await people.Kerem.goto(BASE + groupPath + "?tab=expenses");
  await see(people.Kerem, "Sunucu");
  ok("Kerem çıkış yapıp tekrar girince giderler yerinde");

  // 6) Aylık özet ve CSV (kurucu premium: PREMIUM_EMAILS)
  await tan.goto(BASE + groupPath + "/summary");
  await see(tan, "Aylık özet");
  const csv = await tan.request.get(BASE + groupPath.replace("/groups/", "/api/export/"));
  const body = await csv.text();
  if (csv.status() !== 200 || !body.includes("Sunucu") || !body.includes("Alan adı")) throw new Error("CSV dışa aktarım başarısız: " + csv.status());
  await tan.screenshot({ path: OUT + "42-sirket-ozet.png", fullPage: true });
  ok("Aylık özet açılıyor; CSV dışa aktarım tüm giderleri içeriyor");

  console.log(`\nŞirket akışı tamamlandı. GROUP_PATH=${groupPath}`);
} catch (e) {
  console.error("✗ BAŞARISIZ:", e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
