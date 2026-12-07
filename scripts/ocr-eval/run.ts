// Fiş okuma doğruluk ölçümü (ücretli API çağrısı yapar; her fiş ≈ 1–2 istek).
// Kullanım: OCR_PROVIDER=anthropic ANTHROPIC_API_KEY=... npx tsx --conditions=react-server scripts/ocr-eval/run.ts <klasör> [fiş-id ...]
// Klasör generate.mjs ile üretilir; gerçek fiş fotoğrafları için aynı biçimde truth.json yazılabilir.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { extractReceipt } from "../../src/server/providers/ai";

type Truth = Record<string, { items: { name: string; quantity: number; amount: number }[]; discount: number; service: number; total: number; currency: string; date: string; note: string }>;
const dir = process.argv[2];
const only = process.argv.slice(3);
const truth: Truth = JSON.parse(readFileSync(join(dir, "truth.json"), "utf8"));
const norm = (s: string) => s.toLocaleLowerCase("tr-TR").replace(/[^\p{L}\p{N}]/gu, "");

let perfect = 0, n = 0;
for (const [id, t] of Object.entries(truth)) {
  if (only.length && !only.includes(id)) continue;
  n++;
  const started = Date.now();
  try {
    const d = await extractReceipt(readFileSync(join(dir, `${id}.jpg`)), "image/jpeg");
    const got = d.items.map((i) => i.amountMinor).sort((a, b) => a - b);
    const want = t.items.map((i) => i.amount).sort((a, b) => a - b);
    const amountsOk = JSON.stringify(got) === JSON.stringify(want);
    const namesOk = t.items.every((ti) => d.items.some((i) => norm(i.name).includes(norm(ti.name).slice(0, 6))));
    const extrasOk = d.discountMinor === t.discount && d.serviceMinor === t.service && d.totalMinor === t.total;
    const ok = amountsOk && extrasOk && namesOk;
    if (ok) perfect++;
    console.log(`${ok ? "✓" : "✗"} ${id} (${t.note}) ${((Date.now() - started) / 1000).toFixed(0)} sn — kalem ${d.items.length}/${t.items.length}, tutarlar ${amountsOk ? "doğru" : "HATALI"}, adlar ${namesOk ? "doğru" : "eksik"}, indirim/servis/toplam ${extrasOk ? "doğru" : `HATALI (${d.discountMinor}/${d.serviceMinor}/${d.totalMinor} ≠ ${t.discount}/${t.service}/${t.total})`}, toplam kontrolü ${d.totalsMatch}, para ${d.currency}, tarih ${d.date === t.date ? "doğru" : d.date}, belirsiz ${d.items.filter((i) => i.uncertain).length}`);
    if (!amountsOk) {
      const missing = want.filter((x) => !got.includes(x)), extra = got.filter((x) => !want.includes(x));
      console.log(`    eksik: ${missing.join(", ") || "-"} · fazla/yanlış: ${extra.join(", ") || "-"}`);
    }
  } catch (e) {
    console.log(`✗ ${id}: ${e instanceof Error ? e.message : e}`);
  }
}
console.log(`\n${perfect}/${n} fiş kusursuz okundu.`);
