import { describe, expect, it } from "vitest";
import { tr } from "@/locales/tr";
import { en } from "@/locales/en";
import { de } from "@/locales/de";
import { ru } from "@/locales/ru";
import { t } from "@/lib/i18n";
import { formatMoney, minorToInput, parseMoney } from "@/lib/money";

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
  for (const [name, dict] of Object.entries({ en, de, ru })) {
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
    for (const l of ["tr", "en", "de", "ru"] as const) {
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
    expect(minorToInput(124050, "en")).toBe("1240.50");
    expect(minorToInput(124050, "tr")).toBe("1240,50");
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
