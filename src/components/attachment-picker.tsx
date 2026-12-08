"use client";

import { useState } from "react";
import { FileText, Paperclip, X } from "lucide-react";
import { prepareImage } from "@/lib/prepare-image";
import { t } from "@/lib/i18n";

const MAX = 8 * 1024 * 1024;
export type PickedFile = { id: string; label: string };

/** Harcama belgesini (fiş, fatura) seçildiği anda yükler. Fotoğraf küçültülür ve konum dahil üst verisi atılır; PDF olduğu gibi gider. */
async function upload(groupId: string, file: File): Promise<string> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  const body = isPdf ? file : await prepareImage(file).catch(() => { throw new Error(t("errors.file_type_invalid")); });
  if (body.size > MAX) throw new Error(t("errors.file_too_large"));
  const fd = new FormData();
  fd.set("file", body); fd.set("kind", "document"); fd.set("groupId", groupId);
  const res = await fetch("/api/upload", { method: "POST", body: fd }).catch(() => { throw new Error(t("errors.network")); });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? t("errors.generic"));
  return j.id as string;
}

export function AttachmentPicker({ groupId, required, value, onChange, onBusy }: {
  groupId: string; required: boolean; value: PickedFile | null; onChange: (f: PickedFile | null) => void; onBusy?: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); onBusy?.(true); setError(null);
    try { onChange({ id: await upload(groupId, file), label: file.name }); }
    catch (e) { setError(e instanceof Error ? e.message : t("errors.generic")); }
    finally { setBusy(false); onBusy?.(false); }
  };
  return (
    <div className="grid gap-1.5" data-testid="attachment-picker">
      <span className="label !mb-0">{required ? t("attach.labelRequired") : t("attach.label")}</span>
      {value ? (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-paper-card px-3 py-2 text-sm ring-1 ring-paper-line">
          <span className="flex min-w-0 items-center gap-2"><FileText aria-hidden className="h-4 w-4 shrink-0 text-brand-700" /><span className="truncate">{value.label}</span></span>
          <button type="button" className="btn-ghost btn-sm" onClick={() => onChange(null)}><X aria-hidden className="h-4 w-4" />{t("attach.remove")}</button>
        </div>
      ) : (
        <label className={`btn-secondary btn-sm w-fit ${busy ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
          <Paperclip aria-hidden className="h-4 w-4" />{busy ? t("attach.uploading") : t("attach.add")}
          <input type="file" className="sr-only" accept="image/*,application/pdf" disabled={busy} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      <span className="muted text-xs">{required ? t("attach.hintRequired") : t("attach.hint")}</span>
      {error && <p role="alert" className="text-sm font-semibold text-danger-600">{error}</p>}
    </div>
  );
}
