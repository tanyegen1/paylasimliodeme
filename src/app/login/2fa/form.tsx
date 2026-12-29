"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { verifyTwoFactorAction } from "@/app/actions";
import { ErrorText, Field, useAct } from "@/components/client";
import { t } from "@/lib/i18n";

export function TwoFactorForm() {
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const { pending, error, run, setError } = useAct();
  const router = useRouter();
  return (
    <form className="mt-6 grid gap-4" onSubmit={(e) => {
      e.preventDefault();
      run(() => verifyTwoFactorAction(code), (d) => { router.replace(d.recoveryUsed ? "/profile#twofa" : d.next); router.refresh(); });
    }}>
      {recovery
        ? <Field label={t("twofa.recoveryLabel")} hint={t("twofa.recoveryHint")}>
            <input className="input font-mono" required autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={24} value={code} onChange={(e) => setCode(e.target.value)} placeholder="abcde-fghij" />
          </Field>
        : <Field label={t("twofa.codeLabel")} hint={t("twofa.codeHint")}>
            <input className="input text-center font-mono text-2xl tracking-[0.4em]" required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7}
              value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))} placeholder="000000" dir="ltr" />
          </Field>}
      <ErrorText>{error}</ErrorText>
      <button className="btn-primary" disabled={pending}>{pending ? t("common.wait") : t("twofa.verify")}</button>
      <button type="button" className="btn-ghost justify-self-center text-sm" onClick={() => { setRecovery(!recovery); setCode(""); setError(null); }}>
        {recovery ? t("twofa.useApp") : t("twofa.useRecovery")}
      </button>
      <Link href="/login" className="justify-self-center text-sm text-ink-mute underline">{t("twofa.backToLogin")}</Link>
    </form>
  );
}
