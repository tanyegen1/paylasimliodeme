import "server-only";
import { cookies, headers, type UnsafeUnwrappedCookies, type UnsafeUnwrappedHeaders } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { DEFAULT_LOCALE, LANG_COOKIE, isLocale, type Locale } from "@/lib/i18n";
import { countryOf, localeForCountry } from "./geo";

/** Tarayıcının dil tercihinden desteklenen ilk dil (ör. "en-US,en;q=0.9" → en). */
export function fromAcceptLanguage(h: string | null | undefined): Locale {
  for (const part of (h ?? "").split(",")) {
    const code = part.trim().split(";")[0].slice(0, 2).toLowerCase();
    if (isLocale(code)) return code;
  }
  return DEFAULT_LOCALE;
}

/** Aynı isteğin başlık nesnesi için dil bir kez hesaplanır (t() bir sayfada yüzlerce kez çağrılır). */
const perRequest = new WeakMap<object, Locale>();

/**
 * İsteğin dili: 1) kullanıcının seçimi (çerez), 2) ziyaretçinin ülkesi (IP), 3) tarayıcının dil tercihi, 4) Türkçe.
 * t() eşzamanlı çağrıldığı için çerez ve başlıklara eşzamanlı erişilir (Next 15'te desteklenir).
 * İstek dışında (derleme, zamanlanmış işler) varsayılan dil döner.
 */
export function requestLocale(): Locale {
  try {
    const c = (cookies() as unknown as UnsafeUnwrappedCookies).get(LANG_COOKIE)?.value;
    if (isLocale(c)) return c;
    const h = headers() as unknown as UnsafeUnwrappedHeaders;
    const known = perRequest.get(h);
    if (known) return known;
    const country = countryOf(h);
    const l = country ? localeForCountry(country) : fromAcceptLanguage(h.get("accept-language"));
    perRequest.set(h, l);
    return l;
  } catch (e) {
    unstable_rethrow(e);
    return DEFAULT_LOCALE;
  }
}

(globalThis as { __paydaLocale?: () => Locale }).__paydaLocale = requestLocale;
