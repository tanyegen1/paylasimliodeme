import { describe, expect, it } from "vitest";
import { tr } from "@/locales/tr";
import { en } from "@/locales/en";
import { de } from "@/locales/de";
import { ru } from "@/locales/ru";
import { es } from "@/locales/es";
import { ar } from "@/locales/ar";
import { countryOf, localeForCountry } from "@/server/geo";
import { t } from "@/lib/i18n";
import { bankAmount, formatMoney, minorToInput, parseMoney } from "@/lib/money";

function leaves(o: unknown, p = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (typeof v === "string") out[p + k] = v;
    else Object.assign(out, leaves(v, `${p}${k}.`));
  }
  return out;
}
const params = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

describe("çeviriler", () => {
  const base = leaves(tr);
  for (const [name, dict] of Object.entries({ en, de, es, ru, ar })) {
    it(`${name}: her anahtar var, boş değil ve aynı yer tutucuları taşıyor`, () => {
      const got = leaves(dict);
      expect(Object.keys(got).sort()).toEqual(Object.keys(base).sort());
      for (const [k, v] of Object.entries(base)) {
        expect(got[k].trim().length, k).toBeGreaterThan(0);
        expect(params(got[k]), k).toBe(params(v));
      }
    });
  }
  it("t() istenen dili kullanır, parametreleri doldurur", () => {
    expect(t("nav.home", undefined, "en")).toBe("Home");
    expect(t("home.hello", { name: "Tan" }, "de")).toBe("Hallo Tan");
    expect(t("nav.home")).toBe("Ana Sayfa");
  });
  it("silme onay sözcükleri büyük harfle yazılmış", () => {
    for (const l of ["tr", "en", "de", "es", "ru", "ar"] as const) {
      const w = t("profile.deleteWord", undefined, l);
      expect(w.toLocaleUpperCase(l)).toBe(w);
    }
  });
});

describe("dile göre para biçimi", () => {
  it("biçimler", () => {
    expect(formatMoney(124050, "TRY", { locale: "tr" })).toBe("₺1.240,50");
    expect(formatMoney(124050, "TRY", { locale: "en" })).toBe("₺1,240.50");
    expect(formatMoney(124050, "EUR", { locale: "de" })).toBe("1.240,50 €");
    expect(formatMoney(-124050, "USD", { locale: "ru" })).toBe("−1 240,50 $");
    expect(formatMoney(124050, "EUR", { locale: "es" })).toBe("1.240,50\u00a0€");
    expect(formatMoney(-124050, "TRY", { locale: "ar" })).toBe("\u2066−1,240.50\u00a0₺\u2069");
    expect(parseMoney(formatMoney(124050, "TRY", { locale: "ar" }))).toBe(124050);
    expect(minorToInput(124050, "en")).toBe("1240.50");
    expect(minorToInput(124050, "tr")).toBe("1240,50");
    // Banka uygulamasına yapıştırılan tutar: ayıraç yok, tam tutarda kuruş yok, TL her zaman virgüllü.
    expect(bankAmount(125000, "TRY", "en")).toBe("1250");
    expect(bankAmount(124050, "TRY", "en")).toBe("1240,50");
    expect(bankAmount(124050, "EUR", "en")).toBe("1240.50");
    expect(bankAmount(5, "TRY", "tr")).toBe("0,05");
  });
  it("her yazımı okur", () => {
    expect(parseMoney("1,240.50")).toBe(124050);
    expect(parseMoney("1.240,50")).toBe(124050);
    expect(parseMoney("1 240,50")).toBe(124050);
    expect(parseMoney("1 240,50 €")).toBe(124050);
    expect(parseMoney("1240.50")).toBe(124050);
    expect(parseMoney("12,")).toBe(1200);
    expect(parseMoney("1,240.5.0")).toBeNull();
    expect(parseMoney("12.34,5")).toBeNull();
  });
});

describe("ülkeye göre varsayılan dil", () => {
  it("ülke kuralları", () => {
    const cases: [string, string][] = [["TR", "tr"], ["AZ", "tr"], ["US", "en"], ["GB", "en"], ["FR", "en"], ["NL", "en"], ["ES", "es"], ["MX", "es"], ["AR", "es"],
      ["DE", "de"], ["AT", "de"], ["RU", "ru"], ["KZ", "ru"], ["AL", "ru"], ["AE", "ar"], ["SA", "ar"], ["EG", "ar"], ["JP", "en"], ["ua", "en"]];
    for (const [c, l] of cases) expect(localeForCountry(c), c).toBe(l);
  });
  const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
  it("önce Cloudflare ülke başlığı, yoksa IP veritabanı", () => {
    expect(countryOf(h({ "cf-ipcountry": "de", "x-forwarded-for": "88.255.1.1" }))).toBe("DE");
    expect(countryOf(h({ "cf-ipcountry": "XX", "x-forwarded-for": "88.255.1.1" }))).toBe("TR");
    expect(countryOf(h({ "x-forwarded-for": "94.200.1.1, 10.0.0.1" }))).toBe("AE");
    expect(countryOf(h({ "x-forwarded-for": "80.58.61.250" }))).toBe("ES");
    expect(countryOf(h({ "cf-connecting-ip": "8.8.8.8" }))).toBe("US");
    expect(countryOf(h({ "x-forwarded-for": "127.0.0.1" }))).toBeNull();
    expect(countryOf(h({ "x-forwarded-for": "uydurma" }))).toBeNull();
    expect(countryOf(h({}))).toBeNull();
  });
});
