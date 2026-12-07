import { tr } from "@/locales/tr";
import { en } from "@/locales/en";
import { de } from "@/locales/de";
import { ru } from "@/locales/ru";
import { es } from "@/locales/es";
import { ar } from "@/locales/ar";

/**
 * Arayüz dilleri. Türkçe asıl dildir; diğer diller aynı anahtarları taşımak zorundadır (eksik anahtar derleme hatası verir).
 * Dil seçimi çerezde tutulur (LANG_COOKIE). Sunucu her istekte çerezi okur; tarayıcı <html lang> değerini kullanır.
 */
export const LOCALES = ["tr", "en", "de", "es", "ru", "ar"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "tr";
export const LANG_COOKIE = "pz_lang";
export const LOCALE_NAMES: Record<Locale, string> = { tr: "Türkçe", en: "English", de: "Deutsch", es: "Español", ru: "Русский", ar: "العربية" };
/** Tarih ve sayı biçimi için tam yerel ayar. İngilizcede gün-ay-yıl sırası (en-GB); Arapçada tutarlarla uyumlu olsun diye Latin rakamları. */
export const INTL_LOCALE: Record<Locale, string> = { tr: "tr-TR", en: "en-GB", de: "de-DE", es: "es-ES", ru: "ru-RU", ar: "ar-u-nu-latn" };
/** Sağdan sola yazılan diller. */
export const isRtl = (l: Locale) => l === "ar";
export const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };
export type Dict = Shape<typeof tr>;
const DICTS: Record<Locale, Dict> = { tr, en, de, es, ru, ar };

type Leaves<T, P extends string = ""> = { [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`> }[keyof T & string];
export type TKey = Leaves<Dict>;

let browserLocale: Locale | null = null;
/** Geçerli dil. Sunucuda isteğin çerezinden (bkz. server/locale.ts), tarayıcıda sayfanın <html lang> değerinden. */
export function getLocale(): Locale {
  if (typeof window !== "undefined") {
    if (!browserLocale) {
      const l = document.documentElement.lang;
      browserLocale = isLocale(l) ? l : DEFAULT_LOCALE;
    }
    return browserLocale;
  }
  const resolve = (globalThis as { __paydaLocale?: () => Locale }).__paydaLocale;
  return resolve ? resolve() : DEFAULT_LOCALE;
}
export const intlLocale = (l: Locale = getLocale()) => INTL_LOCALE[l];

function lookup(dict: unknown, key: string): string | undefined {
  let cur = dict;
  for (const part of key.split(".")) cur = (cur as Record<string, unknown>)?.[part];
  return typeof cur === "string" ? cur : undefined;
}

export function t(key: TKey, params?: Record<string, string | number>, locale: Locale = getLocale()): string {
  let s = lookup(DICTS[locale], key) ?? lookup(tr, key) ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}
/** Dinamik anahtar (ör. hata kodu). Bulunamazsa yedek metni döndürür. */
export function tDyn(key: string, fallback: string, params?: Record<string, string | number>, locale: Locale = getLocale()): string {
  const s = t(key as TKey, params, locale);
  return s === key ? fallback : s;
}
