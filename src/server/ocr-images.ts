import "server-only";
import sharp, { type Sharp } from "sharp";

/**
 * Fiş okuma için görüntü hazırlığı.
 * Model en fazla ~2576 px uzun kenar ve ~3,7 milyon piksel görür; daha büyük görüntüler küçültülür ve
 * küçük yazılar okunmaz hale gelebilir. Bu yüzden modele iki tür görüntü gönderilir:
 *  1) Fişin tamamı (genel düzen, toplam, mağaza adı için)
 *  2) Büyük fotoğraflarda: fişin yukarıdan aşağıya, üst üste binen yakın çekim şeritleri (küçük yazılar için)
 * Yön (EXIF) düzeltilir, saydamlık beyaza boyanır, şeritlerde kontrast hafifçe açılır.
 */
export const VIEW_MAX_EDGE = 2576;
export const VIEW_MAX_PIXELS = 3_600_000;
const TILE_MAX_WIDTH = 2000;
const MAX_TILES = 5;
const OVERLAP = 0.18;

export type OcrViews = { full: Buffer; tiles: Buffer[]; width: number; height: number };

const jpeg = (img: Sharp) => img.jpeg({ quality: 88, mozjpeg: true }).toBuffer();

/** Bir görüntü kutusunu sınırlara sığdıracak ölçek (1'den büyük olmaz). */
export function fitScale(w: number, h: number, maxEdge = VIEW_MAX_EDGE, maxPixels = VIEW_MAX_PIXELS) {
  return Math.min(1, maxEdge / Math.max(w, h), Math.sqrt(maxPixels / (w * h)));
}

/** Şerit planı: (ölçeklenmiş genişlik, şeritlerin üst kenarları ve yüksekliği) — özgün piksel cinsinden. */
export function planTiles(w: number, h: number) {
  // Tam görüntü zaten sınırlar içindeyse yakın çekime gerek yok.
  if (fitScale(w, h) > 0.92) return null;
  let tw = Math.min(w, TILE_MAX_WIDTH);
  for (;;) {
    const k = tw / w; // özgün → şerit ölçeği
    const tileH = Math.floor(Math.min(VIEW_MAX_EDGE, VIEW_MAX_PIXELS / tw) / k); // özgün piksel
    const step = Math.floor(tileH * (1 - OVERLAP));
    const n = h <= tileH ? 1 : 1 + Math.ceil((h - tileH) / step);
    if (n <= MAX_TILES || tw <= 900) {
      const tops = Array.from({ length: Math.min(n, MAX_TILES) }, (_, i) => Math.min(i * step, Math.max(0, h - tileH)));
      return { scale: k, tileH: Math.min(tileH, h), tops: [...new Set(tops)] };
    }
    tw = Math.floor(tw * 0.85);
  }
}

export async function ocrViews(bytes: Buffer): Promise<OcrViews> {
  const base = sharp(bytes, { failOn: "none" }).rotate().flatten({ background: "#ffffff" });
  const { data, info } = await base.toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  const k = fitScale(w, h);
  const full = await jpeg(sharp(data).resize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))));
  const plan = planTiles(w, h);
  const tiles: Buffer[] = [];
  if (plan && plan.tops.length > 0) {
    for (const top of plan.tops) {
      const region = { left: 0, top, width: w, height: Math.min(plan.tileH, h - top) };
      tiles.push(await jpeg(sharp(data).extract(region)
        .resize(Math.round(w * plan.scale), Math.round(region.height * plan.scale))
        .normalise({ lower: 1, upper: 99 }).sharpen({ sigma: 0.6 })));
    }
  }
  return { full, tiles, width: w, height: h };
}
