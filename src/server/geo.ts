import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isIP } from "node:net";
import { Reader, type Response } from "mmdb-lib";
import type { Locale } from "@/lib/i18n";

/**
 * Ziyaretçinin ülkesi → varsayılan arayüz dili. Yalnızca kullanıcı henüz dil seçmemişken kullanılır.
 * Ülke, önce önümüzdeki Cloudflare'in gönderdiği başlıktan (varsa), yoksa sunucudaki çevrimdışı veritabanından bulunur.
 * IP adresi hiçbir dış hizmete gönderilmez, saklanmaz, kaydedilmez.
 * Veritabanı: @ip-location-db/geo-whois-asn-country-mmdb (CC0, kaynak gösterme gerekmez). Paket güncellenerek tazelenir.
 */
const BY_COUNTRY: Record<string, Locale> = {};
const set = (l: Locale, codes: string) => codes.split(" ").forEach((c) => (BY_COUNTRY[c] = l));
// Türkçe: Türkiye; Azerice Türkçeye çok yakın olduğu için Azerbaycan da.
set("tr", "TR AZ");
// İspanyolca: İspanya ve İspanyolca konuşulan Amerika ülkeleri.
set("es", "ES MX AR CO CL PE VE EC GT CU BO DO HN PY SV NI CR PA UY PR GQ");
// Almanca: Almanya, Avusturya, İsviçre, Lihtenştayn.
set("de", "DE AT CH LI");
// Rusça: Rusya ve Rusçanın yaygın olduğu ülkeler; Arnavutluk kullanıcı isteğiyle.
set("ru", "RU BY KZ KG TJ TM UZ AM AL");
// Arapça: Arap ülkeleri (BAE/Dubai dahil).
set("ar", "AE SA QA KW BH OM YE IQ JO LB SY PS EG LY TN DZ MA SD MR");
/** Listede olmayan her ülke (ABD, İngiltere, Avrupa'nın geri kalanı…) İngilizce. */
export const localeForCountry = (country: string): Locale => BY_COUNTRY[country.toUpperCase()] ?? "en";

let reader: Reader<Response> | null | undefined;
function db() {
  if (reader === undefined) {
    try {
      const file = join(process.cwd(), "node_modules/@ip-location-db/geo-whois-asn-country-mmdb/geo-whois-asn-country.mmdb");
      reader = new Reader(readFileSync(file));
    } catch {
      reader = null; // veritabanı yoksa tarayıcı diline düşülür
    }
  }
  return reader;
}

/** İstemcinin IP'si: Cloudflare/Render'ın eklediği başlıklar. Uydurulabilir; yalnızca dil tahmini için kullanılır, güvenlik için değil. */
export function clientIp(h: { get(name: string): string | null }): string | null {
  const raw = h.get("cf-connecting-ip") ?? h.get("true-client-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip");
  const ip = raw?.trim().replace(/^::ffff:/, "") ?? "";
  return isIP(ip) ? ip : null;
}

/** İki harfli ülke kodu ya da bilinmiyorsa null (yerel ağ, bilinmeyen IP). */
export function countryOf(h: { get(name: string): string | null }): string | null {
  const cf = h.get("cf-ipcountry")?.trim().toUpperCase();
  if (cf && /^[A-Z]{2}$/.test(cf) && cf !== "XX" && cf !== "T1") return cf;
  const ip = clientIp(h);
  if (!ip) return null;
  try {
    const c = (db()?.get(ip) as { country_code?: string } | null | undefined)?.country_code;
    return c && /^[A-Z]{2}$/.test(c) ? c : null;
  } catch {
    return null;
  }
}
