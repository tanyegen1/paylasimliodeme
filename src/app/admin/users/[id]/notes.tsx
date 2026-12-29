"use client";

import { useState } from "react";
import { adminAddNoteAction, adminDeleteNoteAction } from "../../actions";
import { ErrorText, useAct } from "@/components/client";
import { t } from "@/lib/i18n";

export function NoteForm({ userId }: { userId: string }) {
  const [body, setBody] = useState("");
  const { pending, error, run } = useAct();
  return (
    <form className="mt-3 grid gap-2" onSubmit={(e) => { e.preventDefault(); run(() => adminAddNoteAction(userId, body), () => setBody("")); }}>
      <textarea className="input min-h-[88px] py-3" required maxLength={2000} value={body} aria-label={t("admin.notePh")} placeholder={t("admin.notePh")} onChange={(e) => setBody(e.target.value)} />
      <ErrorText>{error}</ErrorText>
      <button className="btn-primary btn-sm justify-self-start" disabled={pending || !body.trim()}>{pending ? t("common.wait") : t("admin.noteAdd")}</button>
    </form>
  );
}

export function NoteDelete({ noteId, userId }: { noteId: string; userId: string }) {
  const { pending, error, run } = useAct();
  return (
    <span className="flex items-center gap-2">
      {error && <span role="alert" className="text-xs text-danger-600">{error}</span>}
      <button type="button" className="text-xs font-bold text-ink-mute hover:text-danger-600" disabled={pending} onClick={() => run(() => adminDeleteNoteAction(noteId, userId))}>{t("admin.noteDelete")}</button>
    </span>
  );
}
