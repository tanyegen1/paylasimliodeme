"use client";

import { useState } from "react";
import { t } from "@/lib/i18n";

export type Column = { label: string; tick: string | null; value: number; display: string };

/**
 * Tek seri sütun grafiği. Sütunlar ince (en fazla 24 px), uçları 4 px yuvarlak, taban düz; aralarında 2 px boşluk.
 * Dokunulan ya da klavyeyle seçilen sütunun adı ve değeri grafiğin üstünde METİN olarak yazılır (renk tek başına anlam taşımaz).
 * Tablo görünümü her zaman açılabilir.
 */
export function ColumnChart({ columns, max, maxLabel, initial, title }: { columns: Column[]; max: number; maxLabel: string; initial: number; title: string }) {
  const [picked, setSel] = useState(initial);
  // Dönem değişince sütun sayısı değişebilir (yıl 12, hafta 7): seçim her zaman geçerli aralıkta kalır.
  const sel = Math.min(Math.max(0, picked), columns.length - 1);
  const cur = columns[sel];
  if (!cur) return null;
  return (
    <figure className="grid gap-2" aria-label={title}>
      <p className="min-h-[1.5rem] text-sm" aria-live="polite">
        <span className="text-ink-mute">{cur.label}</span> <b className="ms-1">{cur.display}</b>
      </p>
      <div className="relative">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 border-t border-paper-line" />
        <span aria-hidden className="absolute end-0 -top-5 text-[11px] tabular-nums text-ink-mute">{maxLabel}</span>
        <div role="group" aria-label={title} className="flex h-40 items-end gap-[2px] border-b border-ink-faint/40"
          onKeyDown={(e) => {
            const dir = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
            const step = e.key === "ArrowRight" ? dir : e.key === "ArrowLeft" ? -dir : 0;
            if (!step) return;
            e.preventDefault();
            // Odak da seçilen sütuna geçer (ekran okuyucu yeni değeri okur).
            const n = Math.min(columns.length - 1, Math.max(0, sel + step));
            e.currentTarget.querySelectorAll("button")[n]?.focus();
            setSel(n);
          }}>
          {columns.map((c, i) => {
            const h = max > 0 ? Math.round((c.value / max) * 100) : 0;
            const on = i === sel;
            return (
              <button key={i} type="button" aria-label={`${c.label}: ${c.display}`} aria-pressed={on} tabIndex={on ? 0 : -1}
                onClick={() => setSel(i)} onMouseEnter={() => setSel(i)} onFocus={() => setSel(i)}
                className={`group relative flex h-full min-w-0 flex-1 items-end justify-center rounded-t outline-none ${on ? "bg-brand-50/60" : ""} focus-visible:ring-2 focus-visible:ring-brand-500`}>
                {c.value > 0 && <span className={`block w-full max-w-[24px] rounded-t-[4px] ${on ? "bg-brand-700" : "bg-brand-500"}`} style={{ height: `max(${h}%, 3px)` }} />}
              </button>
            );
          })}
        </div>
        <div aria-hidden className="mt-1 flex gap-[2px] text-[11px] text-ink-mute">
          {columns.map((c, i) => <span key={i} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center">{c.tick ?? ""}</span>)}
        </div>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold text-brand-700">{t("finances.table")}</summary>
        <table className="mt-2 w-full text-start">
          <thead><tr className="text-xs text-ink-mute"><th className="py-1 text-start font-semibold">{t("finances.colPeriod")}</th><th className="py-1 text-end font-semibold">{t("finances.colShare")}</th></tr></thead>
          <tbody>{columns.filter((c) => c.value > 0).map((c, i) => <tr key={i} className="border-t border-paper-line"><td className="py-1.5">{c.label}</td><td className="py-1.5 text-end tabular-nums">{c.display}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
