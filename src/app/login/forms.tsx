"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { loginAction, registerAction, startGuestAction } from "@/app/actions";
import { ErrorText, Field, useAct } from "@/components/client";
import { Notice } from "@/components/ui";
import { SocialLogin, type SocialProvider } from "@/components/social-login";
import { t } from "@/lib/i18n";

type Mode = "start" | "login" | "register";

export function AuthForms({ next, initial, canReset, providers = [], oauthError = null }: { next: string; initial: Mode; canReset: boolean; providers?: SocialProvider[]; oauthError?: string | null }) {
  const [mode, setMode] = useState<Mode>(initial);
  const [f, setF] = useState({ name: "", email: "", password: "", terms: false, marketing: false });
  const { pending, error, run, setError } = useAct();
  const router = useRouter();
  const done = () => { router.push(next); router.refresh(); };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "login") run(() => loginAction({ email: f.email, password: f.password }, next), (d) => { if (d.twoFactor) router.push("/login/2fa"); else done(); });
    else if (mode === "register") run(() => registerAction(f), done);
    else run(() => startGuestAction({ name: f.name, terms: f.terms }), done);
  };
  const tabs: Mode[] = ["start", "login", "register"];
  return (
    <div className="mt-8">
      <h1>{t(`auth.title_${mode}`)}</h1>
      <p className="muted mt-1">{t(`auth.lead_${mode}`)}</p>
      {oauthError && <p role="alert" data-testid="oauth-error" className="mt-4 rounded-2xl bg-danger-50 p-3 text-sm font-semibold text-danger-600">{t(`errors.${oauthError}` as "errors.oauth_failed")}</p>}
      <SocialLogin providers={providers} next={next} />
      <div role="tablist" className="mt-6 grid grid-cols-3 gap-1 rounded-2xl bg-paper-sunk p-1">
        {tabs.map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} type="button" onClick={() => { setMode(m); setError(null); }}
            className={`min-h-[42px] rounded-xl text-sm font-bold transition ${mode === m ? "bg-paper-card text-ink shadow-card" : "text-ink-mute"}`}>{t(`auth.tab_${m}`)}</button>
        ))}
      </div>
      <form onSubmit={submit} className="mt-5 grid gap-4">
        {mode !== "login" && <Field label={t("auth.name")}><input className="input" required maxLength={60} autoComplete="given-name" value={f.name} onChange={set("name")} placeholder={t("auth.namePh")} /></Field>}
        {mode !== "start" && (
          <>
            <Field label={t("auth.email")}><input className="input" type="email" required autoComplete="email" inputMode="email" value={f.email} onChange={set("email")} /></Field>
            <Field label={t("auth.password")} hint={mode === "register" ? t("auth.passwordHint") : undefined}>
              <input className="input" type="password" required minLength={mode === "register" ? 8 : 1} autoComplete={mode === "register" ? "new-password" : "current-password"} value={f.password} onChange={set("password")} />
            </Field>
          </>
        )}
        {mode !== "login" && (
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" required checked={f.terms} onChange={set("terms")} /><span>{t("auth.terms")}</span></label>
        )}
        {mode === "register" && (
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={f.marketing} onChange={set("marketing")} /><span>{t("auth.marketing")}</span></label>
        )}
        {mode === "start" && <Notice>{t("auth.guestNote")}</Notice>}
        <ErrorText>{error}</ErrorText>
        <button className="btn-primary" disabled={pending}>{pending ? t("common.wait") : t(`auth.submit_${mode}`)}</button>
        {mode === "login" && canReset && <Link href="/forgot" className="justify-self-center text-sm font-bold text-brand-700">{t("auth.forgot")}</Link>}
      </form>
    </div>
  );
}
