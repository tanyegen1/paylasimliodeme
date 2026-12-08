// Destek asistanı: alttaki düğme, sohbet, harcama taslağı → kullanıcı onayıyla kayıt, gizleme, Arapça.
// Gerçek yapay zekâ servisine istek GİTMEZ: Claude API ile aynı biçimde yanıt veren sahte sunucu bu betik içinde 127.0.0.1:9789'da açılır.
// Sunucu şu ayarlarla açık olmalı:
//   ASSISTANT_PROVIDER=anthropic ANTHROPIC_API_KEY=sk-ant-test ANTHROPIC_BASE_URL=http://127.0.0.1:9789
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { mkdirSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = new URL("./screenshots/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const ok = (m) => console.log("✓", m);
const see = (p, t) => p.getByText(t, { exact: false }).first().waitFor();
const errors = [];
let tanPage;

// Sahte Claude API. Senaryo: harcama isteğinde list_groups → draft_expense → metin; diğer sorularda kısa metin.
const requests = [];
const reply = (content, stop_reason) => ({ id: "msg_e2e", type: "message", role: "assistant", model: "claude-opus-5-5", content, stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
const api = createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    if (req.method !== "POST" || !req.url.startsWith("/v1/messages") || ![req.headers["x-api-key"], req.headers.authorization].some((h) => h === "sk-ant-test" || h === "Bearer sk-ant-test")) { res.statusCode = 401; return res.end(); }
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    requests.push(body);
    const last = body.messages.at(-1);
    const tool = Array.isArray(last.content) ? last.content.find((c) => c.type === "tool_result") : null;
    const firstUser = body.messages.filter((m) => m.role === "user" && typeof m.content === "string").at(-1)?.content ?? "";
    let out;
    if (tool) {
      const data = JSON.parse(tool.content);
      if (data.groups) {
        const g = data.groups[0];
        out = reply([{ type: "tool_use", id: "toolu_2", name: "draft_expense", input: { group_id: g.id, title: "Market", amount: 450, currency: null, payer_name: "ben", participant_names: null, category: "groceries", date: null } }], "tool_use");
      } else out = reply([{ type: "text", text: "Taslak hazır. Kaydetmek için karttaki “Harcamayı ekle” düğmesine bas." }], "end_turn");
    } else if (/450|٤٥٠/.test(firstUser)) {
      out = reply([{ type: "tool_use", id: "toolu_1", name: "list_groups", input: {} }], "tool_use");
    } else {
      out = reply([{ type: "text", text: /العربية|Arapça|Arabic/.test(body.system[1].text) ? "يمكنكم التسوية من صفحة المجموعة." : "Grup sayfasındaki Bakiyeler sekmesinden kimin kime ödeyeceğini görürsün; ödemeyi kendi banka uygulamandan yapıp “Ödeme yaptım” dersin." }], "end_turn");
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(out));
  });
});
await new Promise((r) => api.listen(9789, "127.0.0.1", r));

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
  const tan = await mk(); tanPage = tan;
  await tan.goto(BASE + "/login?mode=register");
  await tan.getByLabel("Adın").fill("Tan");
  await tan.getByLabel("E-posta", { exact: true }).fill(`tan-asst-${Date.now()}@paydatr.test`);
  await tan.getByLabel(/^Parola/).fill("asistan-parola-1");
  await tan.getByRole("checkbox").first().check();
  await tan.getByRole("button", { name: "Hesap oluştur" }).click();
  await tan.waitForURL(BASE + "/");
  await tan.goto(BASE + "/profile");
  await tan.getByLabel(/IBAN \(/).fill("TR33 0006 1005 1978 6457 8413 26");
  await tan.getByRole("button", { name: "Kaydet", exact: true }).first().click();
  await see(tan, "Kaydedildi.");
  await tan.goto(BASE + "/groups/new");
  await tan.getByLabel("Grup adı").fill("Kadıköy Ev");
  await tan.getByPlaceholder("İsim yaz").fill("Zeynep");
  await tan.getByRole("button", { name: "Ekle", exact: true }).click();
  await tan.getByRole("button", { name: "Grubu kur" }).click();
  await see(tan, "hazır");
  await tan.getByRole("link", { name: "Gruba git" }).click();
  await tan.waitForURL(/\/groups\/[0-9a-f-]{36}$/);
  const groupUrl = tan.url();

  // 1) Alttaki küçük düğme → sohbet
  const fab = tan.getByRole("button", { name: "Destek asistanını aç" });
  await fab.click();
  const panel = tan.getByRole("dialog", { name: "Destek asistanı" });
  await panel.waitFor();
  await see(tan, "Anthropic'e gönderilir");
  await noOverflow(tan, "asistan");
  await tan.screenshot({ path: OUT + "70-asistan-acik.png" });
  await panel.getByRole("button", { name: "Borçları nasıl ödeşiriz?" }).click();
  await see(tan, "Ödeme yaptım");
  ok("Alttaki düğmeyle asistan açıldı, öneriye dokununca yanıt geldi");

  // 2) Harcama taslağı → kullanıcı onayı → kayıt
  await panel.getByLabel("Bir şey sor…").fill("Bugün markete 450 TL verdim, herkese böl");
  await panel.getByRole("button", { name: "Gönder" }).click();
  const draft = tan.getByTestId("assistant-draft");
  await draft.waitFor();
  await see(tan, "Taslak hazır");
  const card = await draft.innerText();
  if (!/Market/.test(card) || !/₺450,00/.test(card) || (card.match(/₺225,00/g) ?? []).length !== 2) throw new Error("Taslak kartı beklenmedik: " + card);
  await tan.screenshot({ path: OUT + "71-asistan-taslak.png" });
  await tan.getByRole("button", { name: "Harcamayı ekle" }).click();
  await see(tan, "Harcama eklendi.");
  await tan.getByRole("link", { name: "Harcamayı gör" }).click();
  await tan.waitForURL(/\/expenses\/[0-9a-f-]{36}$/);
  await see(tan, "Market");
  await see(tan, "₺450,00");
  ok("Asistan taslak hazırladı; kayıt yalnızca kullanıcı “Harcamayı ekle”ye basınca yapıldı");

  // İstekler: sabit sistem metni önbellekli, araçlar strict; IBAN gibi alanlar gitmedi.
  const sent = JSON.stringify(requests);
  if (!requests.every((b) => b.system[0].cache_control?.type === "ephemeral" && b.tools.every((x) => x.strict))) throw new Error("İstek biçimi beklenmedik");
  if (/TR33|0006 ?1005|8413 ?26/.test(sent)) throw new Error("Asistan isteğinde kullanıcının IBAN'ı var");
  ok("Yapay zekâ isteğinde yalnızca gereken veri var (IBAN yok)");

  // 3) Form sayfalarında düğme görünmez (gönder düğmesinin üstüne binmesin)
  await tan.goto(groupUrl + "/expenses/new");
  await see(tan, "Ne kadar tuttu?");
  if (await tan.getByRole("button", { name: "Destek asistanını aç" }).count()) throw new Error("Harcama formunda asistan düğmesi görünüyor");

  // 4) Gizle → profil → yeniden aç
  await tan.goto(groupUrl);
  await tan.getByRole("button", { name: "Destek asistanını aç" }).click();
  await tan.getByRole("button", { name: "Asistanı gizle" }).click();
  await tan.getByRole("button", { name: "Gizle", exact: true }).click();
  await tan.getByRole("button", { name: "Destek asistanını aç" }).waitFor({ state: "detached" });
  await tan.goto(BASE + "/profile");
  const toggle = tan.getByLabel("Asistan düğmesini göster");
  if (await toggle.isChecked()) throw new Error("Gizlenen asistan profilde açık görünüyor");
  await toggle.check();
  await tan.getByRole("button", { name: "Destek asistanını aç" }).waitFor();
  ok("Asistan gizlenebiliyor ve profilden yeniden açılıyor");

  // 5) Arapça (sağdan sola)
  await tan.context().addCookies([{ name: "pz_lang", value: "ar", url: BASE }]);
  await tan.goto(groupUrl);
  await tan.getByRole("button", { name: "افتح مساعد الدعم" }).click();
  await tan.getByRole("button", { name: "كيف نسوّي الديون؟" }).click();
  await see(tan, "يمكنكم التسوية");
  if ((await tan.getAttribute("html", "dir")) !== "rtl") throw new Error("Arapça sayfa sağdan sola değil");
  await noOverflow(tan, "asistan (Arapça)");
  await tan.screenshot({ path: OUT + "72-asistan-ar.png" });
  ok("Asistan Arapçada sağdan sola, taşma yok");

  if (errors.length) throw new Error("Sayfa hatası: " + errors.join(" | "));
  ok("Sayfa hatası yok");
  console.log("\nDestek asistanı akışı tamam.");
} catch (e) {
  console.error("✗ BAŞARISIZ:", e.message);
  await tanPage?.screenshot({ path: OUT + "hata-asistan.png", fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  api.close();
}
