import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { fitScale, ocrViews, planTiles, VIEW_MAX_EDGE, VIEW_MAX_PIXELS } from "@/server/ocr-images";
import { finishOcr } from "@/server/providers/ai";

const blank = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#f4f1ea" } }).jpeg().toBuffer();
const within = async (b: Buffer) => {
  const m = await sharp(b).metadata();
  expect(Math.max(m.width!, m.height!)).toBeLessThanOrEqual(VIEW_MAX_EDGE);
  expect(m.width! * m.height!).toBeLessThanOrEqual(VIEW_MAX_PIXELS);
  return m;
};

describe("fiş görüntüsü hazırlığı", () => {
  it("küçük fotoğraf olduğu gibi tek görüntü gider", async () => {
    const v = await ocrViews(await blank(1200, 1600));
    expect(v.tiles).toHaveLength(0);
    const m = await within(v.full);
    expect(m.width).toBe(1200);
  });

  it("telefon fotoğrafı (12 MP): tamamı + yakın çekim şeritleri, hepsi model sınırları içinde", async () => {
    const v = await ocrViews(await blank(3024, 4032));
    expect(v.tiles.length).toBeGreaterThanOrEqual(2);
    await within(v.full);
    for (const t of v.tiles) {
      const m = await within(t);
      expect(m.width).toBeGreaterThan(1500); // tam görüntüdekinden daha yüksek çözünürlük
    }
  });

  it("çok uzun fiş: en fazla 5 şerit, şeritler fişin tamamını örter", () => {
    const p = planTiles(1500, 9000)!;
    expect(p.tops.length).toBeLessThanOrEqual(5);
    expect(p.tops[0]).toBe(0);
    expect(p.tops.at(-1)! + p.tileH).toBeGreaterThanOrEqual(9000);
    for (let i = 1; i < p.tops.length; i++) expect(p.tops[i]).toBeLessThan(p.tops[i - 1] + p.tileH); // üst üste biner
  });

  it("yan çekilmiş fotoğrafın EXIF yönü uygulanır", async () => {
    const rotated = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: "#fff" } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const v = await ocrViews(rotated);
    expect([v.width, v.height]).toEqual([1000, 2000]);
    expect(fitScale(1000, 2000)).toBe(1);
  });

  it("açılamayan dosya anlaşılır hata verir", async () => {
    await expect(ocrViews(Buffer.from("bozuk"))).rejects.toThrow();
  });
});

describe("okuma sonucunun kontrolü", () => {
  const base = { merchant: " Meyhane ", date: "2026-12-05", currency: "tl", discount_minor: 0, service_minor: 15600, total_minor: 171600 };
  it("toplam tutunca işaretlenir; TL → TRY, adlar temizlenir", () => {
    const d = finishOcr({ ...base, items: [{ name: "Rakı ", quantity: 1, amount_minor: 90000, uncertain: false }, { name: "Levrek", quantity: 2, amount_minor: 66000, uncertain: false }] });
    expect(d.totalsMatch).toBe(true);
    expect(d.currency).toBe("TRY");
    expect(d.merchant).toBe("Meyhane");
    expect(d.items[0].name).toBe("Rakı");
  });
  it("toplam tutmazsa işaretlenir; kalem yoksa hata", () => {
    expect(finishOcr({ ...base, items: [{ name: "Rakı", quantity: 1, amount_minor: 90000, uncertain: false }] }).totalsMatch).toBe(false);
    expect(finishOcr({ ...base, total_minor: null, items: [{ name: "Rakı", quantity: 1, amount_minor: 90000, uncertain: false }] }).totalsMatch).toBeNull();
    expect(() => finishOcr({ ...base, items: [] })).toThrow("ocr_no_items");
    expect(finishOcr({ ...base, date: "05.12.2026", items: [{ name: "a", quantity: 0, amount_minor: -5, uncertain: true }] })).toMatchObject({ date: null, items: [{ quantity: 1, amountMinor: 0 }] });
  });
});
