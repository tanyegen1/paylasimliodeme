"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { MessageCircle, Send, X } from "lucide-react";
import { assistantAction, saveExpenseAction, setAssistantHiddenAction } from "@/app/actions";
import { ErrorText, useAct } from "@/components/client";
import { AttachmentPicker, type PickedFile } from "@/components/attachment-picker";
import { formatMoney } from "@/lib/money";
import { brand } from "@/config/brand";
import { t } from "@/lib/i18n";
import type { ExpenseInput } from "@/lib/expense-calc";

type Draft = {
  groupId: string; groupName: string; requireAttachment: boolean;
  input: ExpenseInput; shares: { memberId: string; amount: number }[]; members: { id: string; name: string }[];
};
type Msg = { role: "user" | "assistant"; text: string; draft?: Draft | null; note?: boolean };

const MAX_CHARS = 1500;
// Kendi gönder düğmesi sabit altta olan formlarda asistan düğmesi gizlenir (üst üste binmesin).
const HIDE_ON = /\/expenses\/(new|[^/]+\/edit)$|^\/add(\/|$)|\/receipts?(\/|$)|\/quick$/;

/** Ekranın altındaki küçük düğmeyle açılan destek asistanı. Konuşma yalnızca bu sekmede tutulur; sunucuda saklanmaz. */
export function Assistant() {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [askHide, setAskHide] = useState(false);
  const { pending, error, run } = useAct();
  const fab = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const groupId = path.match(/^\/groups\/([0-9a-f-]{36})/)?.[1] ?? null;

  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs, pending]);

  const close = () => { setOpen(false); setAskHide(false); fab.current?.focus(); };
  const send = (raw: string) => {
    const q = raw.trim().slice(0, MAX_CHARS);
    if (!q || pending) return;
    const next: Msg[] = [...msgs, { role: "user", text: q }];
    setMsgs(next); setText("");
    // Sunucuya yalnızca metinler gider (taslak kartları ve bilgi notları gitmez).
    const history = next.filter((m) => !m.note).map((m) => ({ role: m.role, text: m.text }));
    run(() => assistantAction(history, groupId), (d) => {
      const reply = d.refused ? t("assistant.refused") : d.reply ?? (d.draft ? t("assistant.draftTitle") : t("assistant.empty"));
      setMsgs((m) => [...m, { role: "assistant", text: reply, draft: d.draft }]);
    });
  };

  if (!open) {
    if (HIDE_ON.test(path)) return null;
    return (
      <button ref={fab} type="button" onClick={() => setOpen(true)} aria-label={t("assistant.open")} aria-haspopup="dialog"
        className="fixed end-4 z-30 grid h-12 w-12 place-items-center rounded-full bg-paper-card text-brand-700 shadow-lift ring-1 ring-paper-line transition active:scale-95"
        style={{ bottom: "calc(max(10px, env(safe-area-inset-bottom)) + 80px)" }}>
        <MessageCircle aria-hidden className="h-6 w-6" />
      </button>
    );
  }

  return (
    <div role="dialog" aria-modal="false" aria-labelledby="asst-title" data-testid="assistant"
      onKeyDown={(e) => { if (e.key === "Escape") close(); }}
      className="fixed inset-x-3 z-40 mx-auto flex max-h-[min(72vh,620px)] max-w-md flex-col overflow-hidden rounded-3xl bg-paper-card shadow-lift ring-1 ring-paper-line"
      style={{ bottom: "calc(max(10px, env(safe-area-inset-bottom)) + 8px)" }}>
      <header className="flex items-center gap-2 border-b border-paper-line px-4 py-3">
        <MessageCircle aria-hidden className="h-5 w-5 text-brand-700" />
        <h2 id="asst-title" className="flex-1 text-base">{t("assistant.title")}</h2>
        <span className="rounded-full bg-paper-sunk px-2 py-0.5 text-[11px] font-bold text-ink-mute">{t("assistant.aiBadge")}</span>
        <button type="button" onClick={close} aria-label={t("assistant.close")} className="grid h-10 w-10 place-items-center rounded-full hover:bg-paper-sunk"><X aria-hidden className="h-5 w-5" /></button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-3" aria-live="polite">
        {msgs.length === 0 && (
          <div className="grid gap-3">
            <p className="rounded-2xl rounded-ss-md bg-paper-sunk px-3 py-2 text-sm">{t("assistant.hello", { brand: brand.name })}</p>
            <div className="flex flex-wrap gap-2">
              {(["s1", "s2", "s3"] as const).map((k) => (
                <button key={k} type="button" className="chip !min-h-[36px] !px-3 text-start text-sm" onClick={() => send(t(`assistant.${k}`))}>{t(`assistant.${k}`)}</button>
              ))}
            </div>
          </div>
        )}
        <ul className="grid gap-2">
          {msgs.map((m, i) => (
            <li key={i} className={`grid gap-2 ${m.role === "user" ? "justify-items-end" : "justify-items-start"}`}>
              <p className={`max-w-[85%] whitespace-pre-wrap break-words px-3 py-2 text-sm ${m.role === "user" ? "rounded-2xl rounded-se-md bg-brand-600 text-white" : m.note ? "text-xs text-ink-mute" : "rounded-2xl rounded-ss-md bg-paper-sunk"}`}>
                <span className="sr-only">{m.role === "user" ? t("assistant.you") : t("assistant.bot")}: </span>{m.text}
              </p>
              {m.draft && <DraftCard draft={m.draft} onDone={(note) => setMsgs((all) => [...all.map((x, j) => (j === i ? { ...x, draft: null } : x)), { role: "assistant", text: note, note: true }])} />}
            </li>
          ))}
        </ul>
        {pending && <p className="mt-2 text-sm text-ink-mute" role="status">{t("assistant.thinking")}</p>}
        <div ref={end} />
      </div>

      <form className="grid gap-2 border-t border-paper-line px-3 pb-3 pt-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <ErrorText>{error}</ErrorText>
        <div className="flex items-end gap-2">
          <textarea ref={input} rows={1} maxLength={MAX_CHARS} value={text} aria-label={t("assistant.placeholder")} placeholder={t("assistant.placeholder")}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }}
            className="input max-h-32 min-h-[44px] flex-1 resize-none py-2.5" />
          <button type="submit" disabled={pending || !text.trim()} aria-label={t("assistant.send")} className="btn-primary grid h-11 w-11 shrink-0 place-items-center !p-0">
            <Send aria-hidden className="h-5 w-5 rtl:-scale-x-100" />
          </button>
        </div>
        <p className="text-[11px] leading-snug text-ink-mute">{t("assistant.note")}</p>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {msgs.length > 0 ? <button type="button" className="font-semibold text-brand-700" onClick={() => setMsgs([])}>{t("assistant.clear")}</button> : <span />}
          {askHide ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-ink-mute">{t("assistant.hideConfirm")}</span>
              <button type="button" className="font-semibold text-brand-700" onClick={() => run(() => setAssistantHiddenAction(true), () => { setOpen(false); router.refresh(); })}>{t("assistant.hideYes")}</button>
              <button type="button" className="font-semibold text-ink-mute" onClick={() => setAskHide(false)}>{t("common.cancel")}</button>
            </span>
          ) : <button type="button" className="font-semibold text-ink-mute" onClick={() => setAskHide(true)}>{t("assistant.hide")}</button>}
        </div>
      </form>
    </div>
  );
}

function DraftCard({ draft, onDone }: { draft: Draft; onDone: (note: string) => void }) {
  const router = useRouter();
  const { pending, error, run, setError } = useAct();
  const [file, setFile] = useState<PickedFile | null>(null);
  const [uploading, setUploading] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const name = (id: string) => draft.members.find((m) => m.id === id)?.name ?? "?";
  const { input } = draft;
  if (savedId) {
    return (
      <div className="rounded-2xl bg-brand-50 px-3 py-2 text-sm text-brand-800" role="status">
        <b>{t("assistant.saved")}</b>{" "}
        <Link className="font-semibold text-brand-700 underline" href={`/groups/${draft.groupId}/expenses/${savedId}`}>{t("assistant.view")}</Link>
      </div>
    );
  }
  const save = () => {
    if (uploading) return setError(t("attach.wait"));
    if (draft.requireAttachment && !file) return setError(t("errors.attachment_required"));
    run(() => saveExpenseAction(draft.groupId, null, file ? { ...input, attachmentId: file.id } : input), (d) => { setSavedId(d.id); router.refresh(); });
  };
  return (
    <section className="grid w-full gap-2 rounded-2xl p-3 ring-1 ring-brand-500/40" aria-label={t("assistant.draftTitle")} data-testid="assistant-draft">
      <p className="text-[11px] font-bold uppercase tracking-wide text-ink-mute">{t("assistant.draftTitle")} · {draft.groupName}</p>
      <div className="row"><b className="min-w-0 truncate">{input.title}</b><b className="shrink-0 tabular-nums">{formatMoney(input.amount, input.currency)}</b></div>
      <p className="text-sm">{t("quick.paidBy", { name: name(input.payers[0].memberId) })}</p>
      <ul className="grid gap-0.5 text-sm">
        {draft.shares.map((s) => <li key={s.memberId} className="row"><span className="text-ink-soft">{name(s.memberId)}</span><span className="tabular-nums">{formatMoney(s.amount, input.currency)}</span></li>)}
      </ul>
      {draft.requireAttachment && <AttachmentPicker groupId={draft.groupId} required value={file} onChange={(f) => { setFile(f); if (f) setError(null); }} onBusy={setUploading} />}
      <p className="text-xs text-ink-mute">{t("assistant.draftNote")}</p>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <button type="button" className="btn-primary btn-sm flex-1" disabled={pending || uploading} onClick={save}>{t("assistant.add")}</button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => onDone(t("assistant.discarded"))}>{t("assistant.discard")}</button>
      </div>
    </section>
  );
}
