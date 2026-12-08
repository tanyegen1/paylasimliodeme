"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { proposeDateViaLinkAction, reportViaLinkAction, revealIbanAction, startPaymentAction } from "@/app/actions";
import { CopyButton, ErrorText, Field, useAct } from "@/components/client";
import { Badge, Notice } from "@/components/ui";
import { formatIban } from "@/lib/iban";
import { bankAmount, formatMoney, minorToInput, parseMoney } from "@/lib/money";
import { formatDate, firstName } from "@/lib/format";
import { t } from "@/lib/i18n";
import { prepareImage } from "@/lib/prepare-image";
import { Check, Copy, Paperclip, X } from "lucide-react";

const MAX_PROOF = 8 * 1024 * 1024;
/** Dekontu yükler: görsel küçültülür ve üst verisi (konum vb.) atılır; PDF olduğu gibi gider. */
async function uploadProof(token: string, file: File): Promise<string> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  const body = isPdf ? file : await prepareImage(file).catch(() => { throw new Error(t("errors.file_type_invalid")); });
  if (body.size > MAX_PROOF) throw new Error(t("errors.file_too_large"));
  const fd = new FormData();
  fd.set("file", body); fd.set("kind", "proof"); fd.set("payToken", token);
  const res = await fetch("/api/upload", { method: "POST", body: fd }).catch(() => { throw new Error(t("errors.network")); });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? t("errors.generic"));
  return j.id as string;
}

export function PayClient(p: {
  token: string; currency: string; remaining: number; reported: number; toName: string; hasIban: boolean; failed: boolean;
  provider: { id: string; methods: { id: string; labelKey: string }[]; fee: number } | null; proposedDate: string | null; proposalStatus: string | null;
}) {
  const router = useRouter();
  const { pending, error, run, setError } = useAct();
  const left = p.remaining - p.reported;
  const [amount, setAmount] = useState(minorToInput(Math.max(left, 0)));
  const [note, setNote] = useState("");
  const [date, setDate] = useState("");
  const [sent, setSent] = useState(false);
  const [proof, setProof] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  // Aynı ödeme denemesi için tek anahtar: çift tıklama ya da yeniden gönderim ikinci ödeme oluşturmaz.
  const idem = useMemo(() => `pay-${crypto.randomUUID()}`, []);
  const minor = parseMoney(amount);
  const to = firstName(p.toName);

  return (
    <div className="grid gap-4">
      {p.failed && <Notice tone="warn" title={t("pay.failedTitle")}>{t("pay.failedBody")}</Notice>}
      {p.reported > 0 && <Notice title={t("payLabel.reported")}>{t("pay.reportedBody", { amount: formatMoney(p.reported, p.currency), to })}</Notice>}
      {sent && <Notice tone="ok" title={t("pay.sentTitle")}>{t("pay.sentBody", { to })}</Notice>}

      {left > 0 && p.provider && (
        <section className="card grid gap-3">
          <div className="row"><h2>{t("pay.withProvider")}</h2></div>
          <ul className="grid gap-1 text-sm">
            <li className="row"><span>{t("pay.amount")}</span><b>{formatMoney(left, p.currency)}</b></li>
            <li className="row"><span>{t("pay.fee")}</span><b>{formatMoney(p.provider.fee, p.currency)}</b></li>
            <li className="row border-t border-paper-line pt-1 text-base"><span className="font-semibold">{t("pay.total")}</span><b>{formatMoney(left + p.provider.fee, p.currency)}</b></li>
          </ul>
          <p className="muted text-xs">{t("pay.methods")}: {p.provider.methods.map((m) => t(m.labelKey as "pay.methodTest")).join(", ")}</p>
          <button className="btn-primary" disabled={pending} onClick={() => run(() => startPaymentAction(p.token, { amount: left, idempotencyKey: idem }), (d) => { window.location.href = d.redirectUrl; })}>{t("pay.goProvider")}</button>
          <p className="muted text-xs">{t("pay.providerNote")}</p>
        </section>
      )}

      {left > 0 && (
        <section className="card grid gap-3">
          <h2>{p.provider ? t("pay.orManual") : t("pay.manualTitle")}</h2>
          {!p.provider && <p className="muted">{t("pay.manualLead", { to })}</p>}
          {p.hasIban ? (
            <IbanBox token={p.token} amountText={bankAmount(left, p.currency)} amountLabel={formatMoney(left, p.currency)} />
          ) : <Notice>{t("pay.noIban", { to })}</Notice>}

          <form className="grid gap-3 border-t border-paper-line pt-3" onSubmit={async (e) => {
            e.preventDefault();
            if (!minor) return setError(t("errors.amount_required"));
            setError(null);
            let attachmentId: string | null = null;
            if (proof) {
              setUploading(true);
              try { attachmentId = await uploadProof(p.token, proof); }
              catch (err) { return setError(err instanceof Error ? err.message : t("errors.generic")); }
              finally { setUploading(false); }
            }
            run(() => reportViaLinkAction(p.token, { amount: minor, note, attachmentId }), () => { setSent(true); setProof(null); router.refresh(); });
          }}>
            <p className="text-sm font-semibold">{t("pay.afterTransfer")}</p>
            <Field label={t("pay.paidAmount", { currency: p.currency })} hint={t("settle.partialHint")}><input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
            <Field label={t("pay.noteOptional")}><input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            <div className="grid gap-1.5">
              <span className="label">{t("pay.proofLabel")}</span>
              {proof ? (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2"><Paperclip aria-hidden className="h-4 w-4 shrink-0" /><span className="truncate">{proof.name}</span></span>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setProof(null)}><X aria-hidden className="h-4 w-4" />{t("pay.proofRemove")}</button>
                </div>
              ) : (
                <label className="btn-secondary btn-sm w-fit cursor-pointer">
                  <Paperclip aria-hidden className="h-4 w-4" />{t("pay.proofAdd")}
                  <input type="file" className="sr-only" accept="image/*,application/pdf" onChange={(e) => { setProof(e.target.files?.[0] ?? null); e.target.value = ""; }} />
                </label>
              )}
              <span className="muted text-xs">{t("pay.proofHint", { to })}</span>
            </div>
            <button className="btn-primary" disabled={pending || uploading}>{uploading ? t("pay.proofUploading") : t("pay.iPaid")}</button>
            <p className="muted text-xs">{t("pay.reportNote", { to })}</p>
          </form>
        </section>
      )}
      <ErrorText>{error}</ErrorText>

      {left > 0 && (
        <details className="card">
          <summary className="cursor-pointer text-sm font-semibold">{t("pay.proposeTitle")}</summary>
          {p.proposedDate && p.proposalStatus && <p className="mt-3 text-sm">{t(`pay.proposal_${p.proposalStatus}` as "pay.proposal_pending", { date: formatDate(p.proposedDate), to })}</p>}
          <form className="mt-3 grid gap-3" onSubmit={(e) => { e.preventDefault(); run(() => proposeDateViaLinkAction(p.token, date), () => router.refresh()); }}>
            <Field label={t("pay.proposeDate")} hint={t("pay.proposeHint", { to })}><input className="input" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <button className="btn-secondary" disabled={pending}>{t("pay.proposeSubmit")}</button>
          </form>
        </details>
      )}
    </div>
  );
}

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/**
 * Tek dokunuşla alıcının IBAN'ını alır ve panoya kopyalar; ardından banka uygulamasında yapılacakları adım adım gösterir.
 * Para her zaman kişinin kendi banka uygulamasından gönderilir: banka bağlantısı ya da yönlendirme yok.
 * IBAN yine sunucudan, kayıt altına alınarak ve hız sınırıyla istenir (revealIbanAction).
 * Safari panoya yazmayı yalnızca dokunuş anında başlarsa kabul eder: bu yüzden ClipboardItem'a sunucu yanıtının sözü verilir.
 * Kopyalama olmazsa "kopyalandı" denmez; IBAN ve ayrı kopyala düğmeleri yine görünür.
 */
function IbanBox({ token, amountText, amountLabel }: { token: string; amountText: string; amountLabel: string }) {
  const [iban, setIban] = useState<{ iban: string; holder: string } | null>(null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function revealAndCopy() {
    setBusy(true); setError(null);
    const req = revealIbanAction(token);
    let ok = false;
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        const blob = req.then((r) => { if (!r.ok) throw new Error(r.error); return new Blob([r.data.iban], { type: "text/plain" }); });
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
        ok = true;
      }
    } catch { ok = false; }
    try {
      const r = await req;
      if (!r.ok) return setError(r.error);
      if (!ok) ok = await copyText(r.data.iban);
      setIban(r.data); setCopied(ok);
    } catch {
      setError(t("errors.network"));
    } finally {
      setBusy(false);
    }
  }

  if (!iban) {
    return (
      <div className="grid gap-2">
        <button className="btn-primary" disabled={busy} onClick={revealAndCopy}><Copy aria-hidden className="h-5 w-5" />{busy ? t("common.wait") : t("pay.revealCopy")}</button>
        <p className="muted text-xs">{t("pay.revealHint")}</p>
        <ErrorText>{error}</ErrorText>
      </div>
    );
  }
  return (
    <div className="grid gap-3">
      <p role="status" className={copied ? "flex items-center gap-2 text-sm font-semibold text-brand-700" : "text-sm font-semibold"}>
        {copied && <Check aria-hidden className="h-4 w-4 shrink-0" />}{copied ? t("pay.ibanCopied") : t("pay.ibanNotCopied")}
      </p>
      <dl className="grid gap-3 rounded-xl bg-paper p-3">
        <CopyRow label={t("pay.recipient")} value={iban.holder} copyLabel={t("pay.copyName")} />
        <CopyRow label={t("pay.ibanLabel")} value={formatIban(iban.iban)} copyText={iban.iban} copyLabel={t("pay.copyIban")} mono />
        <CopyRow label={t("pay.amount")} value={amountLabel} copyText={amountText} copyLabel={t("pay.copyAmount")} />
      </dl>
      <div className="grid gap-1">
        <p className="text-sm font-semibold">{t("pay.stepsTitle")}</p>
        <ol className="grid list-decimal gap-1 ps-5 text-sm">
          <li>{t("pay.step1")}</li>
          <li>{t("pay.step2", { amount: amountLabel })}</li>
          <li>{t("pay.step3")}</li>
        </ol>
      </div>
    </div>
  );
}

function CopyRow({ label, value, copyText: text, copyLabel, mono }: { label: string; value: string; copyText?: string; copyLabel: string; mono?: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div className="min-w-0">
        <dt className="text-xs font-semibold uppercase tracking-wide text-ink-mute">{label}</dt>
        <dd className={mono ? "font-mono text-[15px] [word-spacing:-0.15em]" : "break-words font-semibold"}>{value}</dd>
      </div>
      <CopyButton text={text ?? value} label={copyLabel} />
    </div>
  );
}
