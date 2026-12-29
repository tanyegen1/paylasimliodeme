"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { beginTwoFactorAction, confirmTwoFactorAction, disableTwoFactorAction, regenerateRecoveryAction } from "@/app/actions";
import { ErrorText, Field, useAct } from "@/components/client";
import { Badge } from "@/components/ui";
import { brand } from "@/config/brand";
import { t } from "@/lib/i18n";

/** Profil → Güvenlik: doğrulama uygulamasıyla iki adımlı doğrulama. */
export function TwoFactorSettings({ enabled, recoveryLeft }: { enabled: boolean; recoveryLeft: number }) {
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState("");
  const { pending, error, run, setError } = useAct();
  const router = useRouter();
  const digits = (v: string) => v.replace(/[^\dA-Za-z\s-]/g, "").slice(0, 24);

  if (codes) return <RecoveryCodes codes={codes} onDone={() => { setCodes(null); setSetup(null); setCode(""); router.refresh(); }} />;

  if (enabled) {
    return (
      <div className="grid gap-3" data-testid="twofa-on">
        <div className="row"><b>{t("twofa.title")}</b><Badge tone="ok">{t("twofa.on")}</Badge></div>
        <p className={`text-sm ${recoveryLeft <= 3 ? "font-semibold text-warm-700" : "muted"}`}>{t("twofa.recoveryLeft", { n: recoveryLeft })}</p>
        <Field label={t("twofa.codeOrRecovery")}>
          <input className="input font-mono" inputMode="text" autoComplete="one-time-code" value={code} onChange={(e) => setCode(digits(e.target.value))} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" disabled={pending || !code.trim()}
            onClick={() => run(() => regenerateRecoveryAction(code), (d) => { setCode(""); setCodes(d.codes); })}>{t("twofa.regenerate")}</button>
          <button type="button" className="btn-danger btn-sm" disabled={pending || !code.trim()}
            onClick={() => { if (window.confirm(t("twofa.disableConfirm"))) run(() => disableTwoFactorAction(code), () => { setCode(""); router.refresh(); }); }}>{t("twofa.disable")}</button>
        </div>
      </div>
    );
  }

  if (!setup) {
    return (
      <div className="grid gap-3" data-testid="twofa-off">
        <div className="row"><b>{t("twofa.title")}</b><Badge tone="neutral">{t("twofa.off")}</Badge></div>
        <p className="muted text-sm">{t("twofa.lead")}</p>
        <ErrorText>{error}</ErrorText>
        <button type="button" className="btn-secondary btn-sm justify-self-start" disabled={pending} onClick={() => run(() => beginTwoFactorAction(), (d) => setSetup(d))}>{t("twofa.enable")}</button>
      </div>
    );
  }

  return (
    <form className="grid gap-4" data-testid="twofa-setup" onSubmit={(e) => { e.preventDefault(); run(() => confirmTwoFactorAction(code), (d) => { setCode(""); setCodes(d.codes); }); }}>
      <b>{t("twofa.setupTitle")}</b>
      <ol className="muted grid list-decimal gap-1 ps-5 text-sm">
        <li>{t("twofa.step1")}</li>
        <li>{t("twofa.step2", { name: brand.name })}</li>
        <li>{t("twofa.step3")}</li>
      </ol>
      {/* QR kod tarayıcıda değil sunucuda üretilir; anahtar hiçbir dış hizmete gitmez. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={setup.qr} alt={t("twofa.qrAlt")} width={200} height={200} className="justify-self-center rounded-xl bg-white p-2" />
      <div className="grid gap-1">
        <span className="label">{t("twofa.manualKey")}</span>
        <code data-testid="twofa-secret" dir="ltr" className="select-all break-words rounded-xl bg-paper-sunk p-3 text-center font-mono text-sm tracking-wider">{setup.secret.match(/.{1,4}/g)!.join(" ")}</code>
      </div>
      <Field label={t("twofa.codeLabel")}>
        <input className="input text-center font-mono text-xl tracking-[0.3em]" required inputMode="numeric" autoComplete="one-time-code" maxLength={7} dir="ltr"
          value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))} placeholder="000000" />
      </Field>
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary btn-sm" disabled={pending}>{t("twofa.confirm")}</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => { setSetup(null); setCode(""); setError(null); }}>{t("common.cancel")}</button>
      </div>
    </form>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `${brand.name} — ${t("twofa.recoveryTitle")}\n\n${codes.join("\n")}\n`;
  return (
    <div className="grid gap-3" data-testid="twofa-codes">
      <b>{t("twofa.recoveryTitle")}</b>
      <p className="text-sm font-semibold text-warm-700">{t("twofa.recoveryWarn")}</p>
      <ul dir="ltr" className="grid grid-cols-2 gap-2 rounded-2xl bg-paper-sunk p-3 font-mono text-sm">
        {codes.map((c) => <li key={c} className="text-center">{c}</li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary btn-sm" onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true)).catch(() => {})}>{copied ? t("twofa.copied") : t("twofa.copy")}</button>
        <a className="btn-secondary btn-sm" download={`${brand.name.toLowerCase()}-2fa-recovery.txt`} href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}>{t("twofa.download")}</a>
        <button type="button" className="btn-primary btn-sm" onClick={onDone}>{t("twofa.savedDone")}</button>
      </div>
    </div>
  );
}
