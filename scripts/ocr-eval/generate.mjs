// Deneme fişlerini fotoğrafa benzeyen görüntüler olarak üretir (Playwright ile çizim, sharp ile fotoğraf etkisi).
// Kullanım: node scripts/ocr-eval/generate.mjs <çıktı klasörü>
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RECEIPTS, totalOf } from "./receipts.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const sharp = require("sharp");

const out = process.argv[2];
if (!out) throw new Error("Çıktı klasörü verin");
mkdirSync(out, { recursive: true });

const tr = (minor, cur = "TRY") => {
  const s = (Math.abs(minor) / 100).toFixed(2).split(".");
  const int = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, cur === "EUR" ? "." : ".");
  return `${minor < 0 ? "-" : ""}${int},${s[1]}`;
};
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

function html(r) {
  const cur = r.currency;
  const row = (l, rr, cls = "") => `<div class="row ${cls}"><span>${esc(l)}</span><span>${esc(rr)}</span></div>`;
  const lines = [];
  for (const [name, qty, amt] of r.items) {
    if (r.layout === "market" && qty !== 1) {
      const unit = Math.round(amt / qty);
      lines.push(`<div class="qty">${String(qty).replace(".", ",")} ${Number.isInteger(qty) ? "X" : "KG X"} ${tr(unit)}</div>`);
      lines.push(row(name, "*" + tr(amt)));
    } else if (r.layout === "market") lines.push(row(name, "*" + tr(amt)));
    else if (r.layout === "euro") lines.push(row(`${qty} x ${name}`, tr(amt, "EUR") + " A"));
    else lines.push(row(`${qty} ${name}`, tr(amt)));
  }
  const sub = r.items.reduce((a, x) => a + x[2], 0);
  const total = totalOf(r);
  const d = r.date.split("-").reverse().join(".");
  let foot = "";
  if (r.layout === "market") {
    if (r.discount) foot += row("İNDİRİM", "-" + tr(r.discount));
    foot += row("TOPKDV", "*" + tr(Math.round(total * 0.09)));
    foot += row("TOPLAM", "*" + tr(total), "big");
    foot += row("KREDİ KARTI", "*" + tr(total));
    foot += `<div class="c">KDV %1: ${tr(Math.round(total * 0.004))} &nbsp; KDV %20: ${tr(Math.round(total * 0.08))}</div><div class="c">Z NO: 0412 &nbsp; FİŞ NO: 0087</div>`;
  } else if (r.layout === "restaurant") {
    foot += row("ARA TOPLAM", tr(sub));
    if (r.discount) foot += row("İndirim", "-" + tr(r.discount));
    if (r.service) foot += row("Servis %10", tr(r.service));
    foot += row("GENEL TOPLAM", tr(total) + " TL", "big");
    foot += `<div class="c">Masa 7 · Garson: 03</div>`;
  } else {
    foot += row("SUMME EUR", tr(total, "EUR"), "big");
    foot += row("Gegeben Karte", tr(total, "EUR"));
    foot += `<div class="c">MwSt A 7% Netto ${tr(Math.round(total / 1.07), "EUR")} MwSt ${tr(total - Math.round(total / 1.07), "EUR")}</div>`;
  }
  return `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:transparent}
    .p{width:${r.id === "uzun" ? 380 : 420}px;background:${r.faded ? "#f3efe4" : "#fbfaf6"};padding:26px 22px 40px;font:${r.id === "uzun" ? 13 : 16}px/1.35 "DejaVu Sans Mono",monospace;color:${r.faded ? "#8a8780" : "#1d1d1d"};letter-spacing:.2px}
    .c{text-align:center}.h{font-weight:700;font-size:1.25em;text-align:center;margin-bottom:4px}
    .row{display:flex;justify-content:space-between;gap:12px}.big{font-weight:700;font-size:1.2em;margin:6px 0}
    .qty{padding-left:10px;font-size:.92em}.hr{border-top:1px dashed currentColor;margin:8px 0}
  </style><div class="p"><div class="h">${esc(r.merchant)}</div>
  <div class="c">Örnek Mah. Deneme Cad. No:12</div><div class="c">V.D. DENEME 1234567890</div>
  <div class="row"><span>TARİH: ${d}</span><span>SAAT: 19:42</span></div><div class="hr"></div>
  ${lines.join("")}<div class="hr"></div>${foot}<div class="c" style="margin-top:10px">${r.layout === "euro" ? "Vielen Dank!" : "TEŞEKKÜR EDERİZ"}</div></div>`;
}

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 3 });
const truth = {};
for (const r of RECEIPTS) {
  await page.setContent(html(r));
  const paper = await page.locator(".p").screenshot({ omitBackground: true });
  const meta = await sharp(paper).metadata();
  // Fotoğraf etkisi: hafif eğim, masa zemini, gölge, (soluksa) bulanıklık ve düşük kontrast
  let img = sharp(paper).rotate(r.id === "uzun" ? -1.5 : 2.5, { background: { r: 0, g: 0, b: 0, alpha: 0 } });
  if (r.faded) img = img.blur(1.1).modulate({ brightness: 1.02 }).linear(0.75, 40);
  const rotated = await img.png().toBuffer();
  const rm = await sharp(rotated).metadata();
  // Telefon fotoğrafı oranı (3:4) ve 12 MP; fiş kareyi doldurmaz
  const H = 4032, W = 3024;
  const k = Math.min((H * 0.9) / rm.height, (W * 0.75) / rm.width);
  const paperScaled = await sharp(rotated).resize(Math.round(rm.width * k), Math.round(rm.height * k)).png().toBuffer();
  const pm = await sharp(paperScaled).metadata();
  const shadow = await sharp({ create: { width: pm.width, height: pm.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0.35 } } }).png().toBuffer();
  const left = Math.round((W - pm.width) / 2), top = Math.round((H - pm.height) / 2);
  let photo = sharp({ create: { width: W, height: H, channels: 3, background: { r: 122, g: 96, b: 70 } } })
    .composite([{ input: shadow, left: left + 25, top: top + 30, blend: "over" }, { input: paperScaled, left, top }]);
  let buf = await photo.jpeg({ quality: 88 }).toBuffer();
  // Üstten alta hafif ışık düşüşü
  const grad = Buffer.from(`<svg width="${W}" height="${H}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${r.faded ? 0.35 : 0.18}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
  buf = await sharp(buf).composite([{ input: grad }]).jpeg({ quality: 86 }).toBuffer();
  if (r.rotate) buf = await sharp(buf).rotate(r.rotate).jpeg({ quality: 86 }).toBuffer();
  writeFileSync(join(out, `${r.id}.jpg`), buf);
  truth[r.id] = { merchant: r.merchant, date: r.date, currency: r.currency, items: r.items.map(([name, quantity, amount]) => ({ name, quantity, amount })), discount: r.discount, service: r.service, total: totalOf(r), note: r.note, paperPx: [meta.width, meta.height] };
}
writeFileSync(join(out, "truth.json"), JSON.stringify(truth, null, 2));
await browser.close();
console.log("Üretildi:", Object.keys(truth).join(", "));
