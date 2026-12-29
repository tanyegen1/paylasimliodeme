"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { resetPasswordAction } from "@/app/actions";
import { ErrorText, Field, useAct } from "@/components/client";
import { t } from "@/lib/i18n";

export function ResetForm({ token }: { token: string }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const { pending, error, run, setError } = useAct();
  const router = useRouter();
  return (
    <form className="mt-5 grid gap-4" onSubmit={(e) => {
      e.preventDefault();
      if (pw !== pw2) return setError(t("reset.mismatch"));
      run(() => resetPasswordAction(token, pw), (d) => { router.replace(d.twoFactor ? "/login/2fa" : "/"); router.refresh(); });
    }}>
      <Field label={t("reset.password")} hint={t("auth.passwordHint")}><input className="input" type="password" required minLength={8} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      <Field label={t("reset.password2")}><input className="input" type="password" required minLength={8} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
      <p className="muted text-xs">{t("reset.sessionsNote")}</p>
      <ErrorText>{error}</ErrorText>
      <button className="btn-primary" disabled={pending}>{pending ? t("common.wait") : t("reset.submit")}</button>
    </form>
  );
}
