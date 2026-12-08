/**
 * Kişisel harcama raporu için dönem hesapları. Tüm tarihler "YYYY-AA-GG" takvim günüdür (saat dilimi kayması yok).
 * Hafta pazartesi başlar. Bitiş tarihleri dahil değildir (to = sonraki dönemin ilk günü).
 */
export const PERIODS = ["week", "month", "year"] as const;
export type Period = (typeof PERIODS)[number];
export const isPeriod = (v: unknown): v is Period => typeof v === "string" && (PERIODS as readonly string[]).includes(v);

const d = (iso: string) => new Date(iso + "T00:00:00Z");
const iso = (x: Date) => x.toISOString().slice(0, 10);
export const isIsoDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(d(v).getTime()) && iso(d(v)) === v;

export function addDays(day: string, n: number) { const x = d(day); x.setUTCDate(x.getUTCDate() + n); return iso(x); }
function addMonths(day: string, n: number) { const x = d(day); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + n); return iso(x); }

/** Dönemin ilk günü. */
export function periodStart(kind: Period, day: string): string {
  const x = d(day);
  if (kind === "week") { const dow = (x.getUTCDay() + 6) % 7; return addDays(day, -dow); }
  if (kind === "month") return `${day.slice(0, 7)}-01`;
  return `${day.slice(0, 4)}-01-01`;
}
/** Bir sonraki/önceki dönemin ilk günü. */
export function shiftPeriod(kind: Period, start: string, n: number): string {
  if (kind === "week") return addDays(start, 7 * n);
  if (kind === "month") return addMonths(start, n);
  return `${Number(start.slice(0, 4)) + n}-01-01`;
}

export type Bucket = { from: string; to: string };
/** Grafik dilimleri: hafta → 7 gün, ay → günler, yıl → 12 ay. */
export function buckets(kind: Period, start: string): Bucket[] {
  const end = shiftPeriod(kind, start, 1);
  const out: Bucket[] = [];
  if (kind === "year") for (let i = 0; i < 12; i++) out.push({ from: addMonths(start, i), to: addMonths(start, i + 1) });
  else for (let day = start; day < end; day = addDays(day, 1)) out.push({ from: day, to: addDays(day, 1) });
  return out;
}

export function periodRange(kind: Period, anchor: string) {
  const from = periodStart(kind, anchor);
  const to = shiftPeriod(kind, from, 1);
  const prevFrom = shiftPeriod(kind, from, -1);
  return { from, to, prevFrom, prevTo: from, buckets: buckets(kind, from) };
}

/** Değişim yüzdesi; önceki dönem sıfırsa karşılaştırma yapılmaz (null). */
export function changePct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Eksen için yuvarlak üst sınır: 1, 2, 2,5 ve 5'in on katları (kuruş cinsinden değil, tam birim cinsinden yuvarlar). */
export function niceMax(minor: number): number {
  if (minor <= 0) return 100;
  const units = minor / 100;
  const pow = 10 ** Math.floor(Math.log10(units));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * pow >= units)!;
  return Math.round(step * pow * 100);
}
