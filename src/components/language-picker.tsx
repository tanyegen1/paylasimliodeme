"use client";

import { useState } from "react";
import { Check, Languages } from "lucide-react";
import { Sheet } from "@/components/client";
import { LANG_COOKIE, LOCALES, LOCALE_NAMES, getLocale, t, type Locale } from "@/lib/i18n";

/** Dili bu cihazda bir yıl hatırlar ve sayfayı yeniden çizer (metinler sunucuda da seçilen dille üretilir). */
function applyLocale(l: Locale) {
  document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
  window.location.reload();
}

export function LanguagePicker() {
  const current = getLocale();
  const [busy, setBusy] = useState<Locale | null>(null);
  return (
    <div role="radiogroup" aria-label={t("language.title")} className="grid gap-2">
      {LOCALES.map((l) => {
        const on = current === l;
        return (
          <button key={l} type="button" role="radio" aria-checked={on} disabled={busy !== null}
            onClick={() => { if (on) return; setBusy(l); applyLocale(l); }}
            className={`flex min-h-[52px] items-center justify-between gap-3 rounded-2xl bg-paper-card px-4 text-start transition active:scale-[0.98] ${on ? "ring-2 ring-brand-500" : "ring-1 ring-paper-line hover:ring-brand-200"}`}>
            <span lang={l} className="font-bold">{LOCALE_NAMES[l]}</span>
            <span className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase text-ink-mute">{l}</span>
              {on && <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-600 text-white"><Check aria-hidden className="h-4 w-4" strokeWidth={3} /></span>}
              {busy === l && <span className="text-xs text-ink-mute">{t("common.wait")}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Giriş ve davet sayfalarındaki küçük dil düğmesi: seçiciyi alttan açılan pencerede gösterir. */
export function LanguageButton() {
  const [open, setOpen] = useState(false);
  const current = getLocale();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`${t("language.title")}: ${LOCALE_NAMES[current]}`}
        className="flex h-11 items-center gap-1.5 rounded-full bg-paper-card px-3.5 text-sm font-bold text-ink-soft shadow-card ring-1 ring-paper-line transition active:scale-95">
        <Languages aria-hidden className="h-5 w-5" /><span className="uppercase">{current}</span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("language.title")}>
        <LanguagePicker />
        <p className="muted mt-4 text-xs">{t("language.note")}</p>
      </Sheet>
    </>
  );
}
