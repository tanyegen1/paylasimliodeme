/**
 * Para: her zaman para biriminin en küçük biriminde (kuruş, cent) TAM SAYI.
 * Kayan noktalı aritmetik kullanılmaz; ayrıştırma metin üzerinden yapılır.
 */
import { getLocale, type Locale } from "@/lib/i18n";
export const CURRENCIES = {
  TRY: { symbol: "₺", name: "Türk lirası", decimals: 2 },
  EUR: { symbol: "€", name: "Euro", decimals: 2 },
  USD: { symbol: "$", name: "ABD doları", decimals: 2 },
  GBP: { symbol: "£", name: "İngiliz sterlini", decimals: 2 },
} as const;
export type Currency = keyof typeof CURRENCIES;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as Currency[];
export const isCurrency = (c: string): c is Currency => c in CURRENCIES;

/** En fazla ~90 trilyon kuruş; JS güvenli tam sayı aralığının çok altında tutulur. */
export const MAX_MINOR = 1_000_000_000_00;

/** Dile göre yazım: tr "₺1.240,50" · en "₺1,240.50" · de/es "1.240,50 ₺" · ru "1 240,50 ₺" · ar "1,240.50 ₺" (soldan sağa yalıtılmış). Sayı biçimi elle kurulur (sunucu ve tarayıcı aynı sonucu verir). */
const MONEY_STYLE: Record<Locale, { group: string; decimal: string; symbolAfter: boolean; isolate?: boolean }> = {
  tr: { group: ".", decimal: ",", symbolAfter: false },
  en: { group: ",", decimal: ".", symbolAfter: false },
  de: { group: ".", decimal: ",", symbolAfter: true },
  es: { group: ".", decimal: ",", symbolAfter: true },
  ru: { group: "\u00a0", decimal: ",", symbolAfter: true },
  // Sağdan sola metinde tutar bozulmasın: LRI…PDI ile soldan sağa yalıtılır (görünmez karakterler).
  ar: { group: ",", decimal: ".", symbolAfter: true, isolate: true },
};

export function formatMoney(minor: number, currency: string = "TRY", opts: { sign?: boolean; locale?: Locale } = {}): string {
  const cur = CURRENCIES[currency as Currency] ?? { symbol: currency + " ", decimals: 2 };
  const st = MONEY_STYLE[opts.locale ?? getLocale()];
  const neg = minor < 0;
  const abs = Math.abs(Math.trunc(minor));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, st.group);
  const num = `${grouped}${st.decimal}${frac}`;
  const s = st.symbolAfter ? `${num}\u00a0${cur.symbol.trim()}` : `${cur.symbol}${num}`;
  const out = neg ? `−${s}` : opts.sign && minor > 0 ? `+${s}` : s;
  return st.isolate ? `\u2066${out}\u2069` : out;
}

/**
 * Yazılan tutarı kuruşa çevirir: "1.240,50" → 124050, "1,240.50" → 124050, "1240" → 124000, "12,5" → 1250, "12.50" → 1250.
 * İki ayraç birlikteyse sondaki ondalıktır. Tek noktalı ve 1-2 haneli kesirli yazım ondalık, "1.240" binlik sayılır.
 * Yalnız virgüllü 3 haneli kesir ("1,234") belirsiz olduğu için reddedilir. Geçersizse null.
 */
export function parseMoney(input: string): number | null {
  const s = input.trim().replace(/[₺€$£\s\u00a0\u202f\u2066-\u2069]|TL|tl/g, "");
  if (!s || !/^\d[\d.,]*$/.test(s)) return null;
  let whole: string;
  let frac = "";
  const lastComma = s.lastIndexOf(","), lastDot = s.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    const dec = lastComma > lastDot ? "," : ".", grp = dec === "," ? "." : ",";
    const parts = s.split(dec);
    if (parts.length !== 2) return null;
    const groups = parts[0].split(grp);
    if (!/^\d{1,3}$/.test(groups[0]) || !groups.slice(1).every((g) => /^\d{3}$/.test(g))) return null;
    whole = groups.join("");
    frac = parts[1];
  } else if (lastComma >= 0) {
    const parts = s.split(",");
    if (parts.length !== 2) return null;
    [whole, frac] = parts;
  } else if ((s.match(/\./g) ?? []).length === 1 && /\.\d{1,2}$/.test(s)) {
    [whole, frac] = s.split(".");
  } else {
    if (s.includes(".") && !/^\d{1,3}(\.\d{3})+$/.test(s)) return null;
    whole = s.replace(/\./g, "");
  }
  if (frac.length > 2 || !/^\d+$/.test(whole) || (frac && !/^\d+$/.test(frac))) return null;
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, "0") || 0);
  if (!Number.isSafeInteger(minor) || minor > MAX_MINOR) return null;
  return minor;
}

/** Form alanında gösterim: 124050 → "1240,50" (İngilizcede "1240.50") */
export function minorToInput(minor: number, locale: Locale = getLocale()): string {
  const abs = Math.abs(minor);
  return `${minor < 0 ? "-" : ""}${Math.floor(abs / 100)}${MONEY_STYLE[locale].decimal}${String(abs % 100).padStart(2, "0")}`;
}

/**
 * Kur çevirimi. Kur ondalık METİN olarak verilir ("41,2530" veya "41.2530"), 6 haneye kadar.
 * Sonuç BigInt ile hesaplanır, yarım yukarı yuvarlanır.
 */
export function parseRate(input: string): bigint | null {
  const s = input.trim().replace(",", ".");
  if (!/^\d{1,6}(\.\d{1,6})?$/.test(s)) return null;
  const [w, f = ""] = s.split(".");
  const micro = BigInt(w) * 1_000_000n + BigInt(f.padEnd(6, "0"));
  return micro > 0n ? micro : null;
}
export function convertMinor(amountMinor: number, rate: string): number | null {
  const micro = parseRate(rate);
  if (micro === null) return null;
  const out = (BigInt(amountMinor) * micro + 500_000n) / 1_000_000n;
  const n = Number(out);
  return Number.isSafeInteger(n) && n <= MAX_MINOR ? n : null;
}

/**
 * Banka uygulamasına yapıştırmak için tutar: binlik ayıracı yok, kuruşsuzsa yalnızca tam sayı.
 * Bazı uygulamalar virgülü yok sayıp "1250,00"ı 125000 okuyabildiği için tam tutarda kuruş eklenmez.
 * TL tutarı her zaman Türk biçimiyle (virgül) verilir; diğer para birimleri arayüz diline göre.
 */
export function bankAmount(minor: number, currency: string, locale: Locale = getLocale()): string {
  const abs = Math.abs(minor);
  if (abs % 100 === 0) return String(abs / 100);
  return minorToInput(abs, currency === "TRY" ? "tr" : locale);
}
