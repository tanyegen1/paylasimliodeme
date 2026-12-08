"use client";

import { useState } from "react";
import { requestResetAction } from "@/app/actions";
import { ErrorText, Field, useAct } from "@/components/client";
import { Notice } from "@/components/ui";
import { t } from "@/lib/i18n";

export function ForgotForm({ minutes }: { minutes: number }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { pending, error, run } = useAct();
  if (sent) return <div className="mt-5"><Notice tone="ok" title={t("forgot.sentTitle")}>{t("forgot.sentBody", { email, minutes })}</Notice></div>;
  return (
    <form className="mt-5 grid gap-4" onSubmit={(e) => { e.preventDefault(); run(() => requestResetAction(email), () => setSent(true)); }}>
      <Field label={t("auth.email")}><input className="input" type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <ErrorText>{error}</ErrorText>
      <button className="btn-primary" disabled={pending}>{pending ? t("common.wait") : t("forgot.submit")}</button>
    </form>
  );
}
