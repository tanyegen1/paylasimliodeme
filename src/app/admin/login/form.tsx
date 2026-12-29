"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { adminLoginAction } from "../actions";
import { ErrorText, Field, useAct } from "@/components/client";
import { t } from "@/lib/i18n";

export function AdminLoginForm() {
  const [pw, setPw] = useState("");
  const { pending, error, run } = useAct();
  const router = useRouter();
  return (
    <form className="mt-5 grid gap-4" onSubmit={(e) => { e.preventDefault(); run(() => adminLoginAction(pw), () => { setPw(""); router.replace("/admin"); router.refresh(); }); }}>
      <Field label={t("admin.password")}>
        <input className="input" type="password" required maxLength={200} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
      </Field>
      <ErrorText>{error}</ErrorText>
      <button className="btn-primary" disabled={pending}>{pending ? t("common.wait") : t("admin.loginBtn")}</button>
    </form>
  );
}
