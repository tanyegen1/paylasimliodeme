"use client";

import { useState } from "react";
import Link from "next/link";
import { verifyEmailAction } from "@/app/actions";
import { ErrorText, useAct } from "@/components/client";
import { Notice } from "@/components/ui";
import { t } from "@/lib/i18n";

export function VerifyButton({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  const { pending, error, run } = useAct();
  if (done) return <><Notice tone="ok" title={t("verify.doneTitle")}>{t("verify.doneBody")}</Notice><Link href="/" className="btn-secondary">{t("verify.home")}</Link></>;
  return (
    <>
      <button className="btn-primary" disabled={pending} onClick={() => run(() => verifyEmailAction(token), () => setDone(true))}>{pending ? t("common.wait") : t("verify.submit")}</button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
