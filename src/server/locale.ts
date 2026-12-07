import "server-only";
import { cookies, headers, type UnsafeUnwrappedCookies, type UnsafeUnwrappedHeaders } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { DEFAULT_LOCALE, LANG_COOKIE, isLocale, type Locale } from "@/lib/i18n";

/** Tarayıcının dil tercihinden desteklenen ilk dil (ör. "en-US,en;q=0.9" → en). */
export function fromAcceptLanguage(h: string | null | undefined): Locale {
  for (const part of (h ?? "").split(",")) {
    const code = part.trim().split(";")[0].slice(0, 2).toLowerCase();
    if (isLocale(code)) return code;
  }
  return DEFAULT_LOCALE;
}

/**
 * İsteğin dili: önce çerez (kullanıcının seçimi), yoksa tarayıcının dil tercihi.
 * t() eşzamanlı çağrıldığı için çerezlere eşzamanlı erişilir (Next 15'te desteklenir).
 * İstek dışında (derleme, zamanlanmış işler) varsayılan dil döner.
 */
export function requestLocale(): Locale {
  try {
    const c = (cookies() as unknown as UnsafeUnwrappedCookies).get(LANG_COOKIE)?.value;
    if (isLocale(c)) return c;
    return fromAcceptLanguage((headers() as unknown as UnsafeUnwrappedHeaders).get("accept-language"));
  } catch (e) {
    unstable_rethrow(e);
    return DEFAULT_LOCALE;
  }
}

(globalThis as { __paydaLocale?: () => Locale }).__paydaLocale = requestLocale;
