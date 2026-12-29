"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CheckCircle2, X } from "lucide-react";
import { t } from "@/lib/i18n";

/** Adres çubuğundaki ?toast=<anahtar> ile gelen kısa "Kaydedildi" bildirimi. Yalnızca bilinen anahtarlar gösterilir. */
const KEYS = ["recurring_added", "recurring_saved", "oauth_linked"] as const;
type Key = (typeof KEYS)[number];
const SHOW_MS = 4500;

export function Toast() {
  const sp = useSearchParams();
  const path = usePathname();
  const raw = sp.get("toast");
  const [key, setKey] = useState<Key | null>(null);

  useEffect(() => {
    if (!raw || !(KEYS as readonly string[]).includes(raw)) return;
    setKey(raw as Key);
    // Bildirimi adresten kaldır (yenileyince tekrar çıkmasın); vurgu (hl) ve kaydırma yeri kalır.
    const rest = new URLSearchParams(sp.toString());
    rest.delete("toast");
    const qs = rest.toString();
    window.history.replaceState(window.history.state, "", `${path}${qs ? `?${qs}` : ""}${window.location.hash}`);
  }, [raw, sp, path]);
  useEffect(() => {
    if (!key) return;
    const timer = setTimeout(() => setKey(null), SHOW_MS);
    return () => clearTimeout(timer);
  }, [key]);

  if (!key) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4" style={{ top: "calc(env(safe-area-inset-top) + 12px)" }}>
      <div role="status" aria-live="polite" data-testid="toast"
        className="pointer-events-auto flex w-full max-w-sm animate-rise items-start gap-3 rounded-2xl bg-paper-card px-4 py-3 shadow-lift ring-1 ring-paper-line">
        <CheckCircle2 aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" />
        <p className="min-w-0 flex-1 text-sm"><b className="block">{t("toast.saved")}</b>{t(`toast.${key}`)}</p>
        <button type="button" onClick={() => setKey(null)} aria-label={t("common.close")} className="-me-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-mute hover:bg-paper-sunk">
          <X aria-hidden className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
