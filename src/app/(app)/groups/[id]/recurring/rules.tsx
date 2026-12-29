"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createRuleAction, deleteRuleAction, updateRuleAction } from "@/app/actions";
import { ActButton, ErrorText, Field, Sheet, useAct } from "@/components/client";
import { Badge } from "@/components/ui";
import { CATEGORY_EMOJI, type Category } from "@/lib/categories";
import { CURRENCY_CODES, formatMoney, minorToInput, parseMoney } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { BACKDATE_DAYS, FREQUENCIES, PER_YEAR, type Frequency } from "@/lib/recurrence";
import { intlLocale, t } from "@/lib/i18n";

type M = { id: string; name: string };
type Rule = {
  id: string; title: string; category: string; amount_minor: number | null; currency: string; payer_member_id: string; frequency: string;
  next_run: string; prorate_by_days: boolean; active: boolean; participant_member_ids: string[] | null;
};
type PresetKey = keyof ReturnType<typeof presetNames>;
type Preset = { key: PresetKey; category: Category; variable: boolean; frequency?: Frequency };
const presetNames = () => ({
  server: t("recurring.presets.server"), domain: t("recurring.presets.domain"), software: t("recurring.presets.software"), accounting: t("recurring.presets.accounting"),
  ads: t("recurring.presets.ads"), rent: t("recurring.presets.rent"), internet: t("recurring.presets.internet"), electricity: t("recurring.presets.electricity"),
  gas: t("recurring.presets.gas"), water: t("recurring.presets.water"), streaming: t("recurring.presets.streaming"), gym: t("recurring.presets.gym"), shared: t("recurring.presets.shared"),
});

const WORK_PRESETS: Preset[] = [
  { key: "server", category: "hosting", variable: false }, { key: "domain", category: "hosting", variable: false, frequency: "yearly" },
  { key: "software", category: "software", variable: false }, { key: "accounting", category: "legal", variable: false },
  { key: "ads", category: "marketing", variable: true },
];
const HOME_PRESETS: Preset[] = [
  { key: "rent", category: "rent", variable: false }, { key: "internet", category: "internet", variable: false },
  { key: "electricity", category: "utilities", variable: true }, { key: "gas", category: "utilities", variable: true }, { key: "water", category: "utilities", variable: true },
  { key: "streaming", category: "software", variable: false },
];
const OTHER_PRESETS: Preset[] = [
  { key: "streaming", category: "software", variable: false }, { key: "gym", category: "health", variable: false },
  { key: "shared", category: "other", variable: false },
];
const presetsFor = (type: string) => (type === "work" ? WORK_PRESETS : type === "home" ? HOME_PRESETS : OTHER_PRESETS);

const freqLabel = (f: string) => t(`recurring.${f}` as "recurring.monthly");
const dateOf = (d: string) => new Date(d + "T00:00:00Z");
function startHint(freq: Frequency, d: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return t("recurring.startHint");
  if (freq === "daily") return t("recurring.startHintDaily");
  if (freq === "weekly") return t("recurring.startHintWeekly", { weekday: new Intl.DateTimeFormat(intlLocale(), { weekday: "long", timeZone: "UTC" }).format(dateOf(d)) });
  if (freq === "yearly") return t("recurring.startHintYearly", { date: new Intl.DateTimeFormat(intlLocale(), { day: "numeric", month: "long", timeZone: "UTC" }).format(dateOf(d)) });
  return t("recurring.startHintMonthly", { day: String(+d.slice(8, 10)) });
}
const minusDays = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") - n * 86_400_000).toISOString().slice(0, 10);

/** "Kimler arasında bölünsün?" — null: tüm üyeler (sonradan katılanlar dahil). */
function Participants({ members, value, onChange }: { members: M[]; value: string[] | null; onChange: (v: string[] | null) => void }) {
  const some = value !== null;
  return (
    <fieldset className="grid gap-2">
      <legend className="label">{t("recurring.who")}</legend>
      <label className="flex min-h-[44px] items-start gap-3 text-sm"><input type="radio" name="who" checked={!some} onChange={() => onChange(null)} /><span><b>{t("recurring.whoAll")}</b><span className="muted block">{t("recurring.whoAllBody")}</span></span></label>
      <label className="flex min-h-[44px] items-start gap-3 text-sm"><input type="radio" name="who" checked={some} onChange={() => onChange(members.map((m) => m.id))} /><span><b>{t("recurring.whoSome")}</b></span></label>
      {some && (
        <div className="flex flex-wrap gap-2 ps-7">
          {members.map((m) => {
            const on = value.includes(m.id);
            return <button type="button" key={m.id} aria-pressed={on} className={`chip ${on ? "chip-on" : ""}`} onClick={() => onChange(on ? value.filter((x) => x !== m.id) : [...value, m.id])}>{on ? "✓ " : ""}{m.name}</button>;
          })}
        </div>
      )}
      {some && value.length === 0 && <p className="ps-7 text-sm font-semibold text-danger-600">{t("recurring.whoPick")}</p>}
    </fieldset>
  );
}

function Summary({ amount, currency, frequency, heads }: { amount: number | null; currency: string; frequency: Frequency; heads: number }) {
  if (!amount) return null;
  const perYear = amount * PER_YEAR[frequency];
  const lines = [heads > 1 ? t("recurring.perHead", { amount: formatMoney(Math.round(amount / heads), currency) }) : null,
    frequency === "yearly" ? t("recurring.perMonth", { amount: formatMoney(Math.round(amount / 12), currency) }) : t("recurring.perYear", { amount: formatMoney(perYear, currency) })].filter(Boolean);
  return <p className="rounded-2xl bg-brand-50 p-3 text-sm font-semibold text-brand-800">{lines.join(" · ")}</p>;
}

export function RuleForm({ groupId, members, meId, today, currency, groupType }: { groupId: string; members: M[]; meId: string; today: string; currency: string; groupType: string }) {
  const presets = presetsFor(groupType);
  const names = presetNames();
  const [f, setF] = useState({
    title: "", category: (groupType === "work" ? "software" : groupType === "home" ? "rent" : "other") as Category, variable: false, amount: "",
    currency, payerMemberId: meId, frequency: "monthly" as Frequency, startDate: today, prorateByDays: false, participantIds: null as string[] | null,
  });
  const { pending, error, run, setError } = useAct();
  const router = useRouter();
  const amount = f.variable ? null : parseMoney(f.amount);
  return (
    <form className="card grid gap-4" onSubmit={(e) => {
      e.preventDefault();
      if (!f.variable && !amount) return setError(t("errors.amount_required"));
      if (f.participantIds?.length === 0) return setError(t("recurring.whoPick"));
      // Kaydedilince: ilk harcama oluştuysa grubun harcama listesine (yeni kayıt vurgulu), oluşmadıysa bu sayfanın üstündeki listeye; kısa "Kaydedildi" bildirimiyle.
      run(() => createRuleAction(groupId, { ...f, amount, variable: undefined, participantIds: f.participantIds ?? [] }), (d) => {
        setF({ ...f, title: "", amount: "" });
        router.push(d.expenseId ? `/groups/${groupId}?toast=recurring_added&hl=${d.expenseId}#hl-item` : `/groups/${groupId}/recurring?toast=recurring_saved&hl=${d.ruleId}#hl-item`);
      });
    }}>
      <h2>{t("recurring.new")}</h2>
      <div className="flex flex-wrap gap-2">{presets.map((p) => { const title = names[p.key]; return <button type="button" key={p.key} className={`chip ${f.title === title ? "chip-on" : ""}`} onClick={() => setF({ ...f, title, category: p.category, variable: p.variable, frequency: p.frequency ?? f.frequency })}><span aria-hidden>{CATEGORY_EMOJI[p.category]}</span>{title}</button>; })}</div>
      <Field label={t("expense.title")}><input className="input" required maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>

      <fieldset className="grid gap-2">
        <legend className="label">{t("recurring.frequency")}</legend>
        <div className="grid grid-cols-4 gap-1 rounded-2xl bg-paper-sunk p-1">
          {FREQUENCIES.map((fr) => (
            <button type="button" key={fr} aria-pressed={f.frequency === fr} onClick={() => setF({ ...f, frequency: fr })}
              className={`min-h-[42px] rounded-xl px-1 text-sm font-bold transition ${f.frequency === fr ? "bg-paper-card text-ink shadow-sm" : "text-ink-soft"}`}>{freqLabel(fr)}</button>
          ))}
        </div>
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="label">{t("recurring.kind")}</legend>
        <label className="flex min-h-[44px] items-start gap-3 text-sm"><input type="radio" name="kind" checked={!f.variable} onChange={() => setF({ ...f, variable: false })} /><span><b>{t("recurring.fixed")}</b><span className="muted block">{t("recurring.fixedBody")}</span></span></label>
        <label className="flex min-h-[44px] items-start gap-3 text-sm"><input type="radio" name="kind" checked={f.variable} onChange={() => setF({ ...f, variable: true })} /><span><b>{t("recurring.variable")}</b><span className="muted block">{t("recurring.variableBody")}</span></span></label>
      </fieldset>
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        {!f.variable
          ? <Field label={t("expense.amount")}><input className="input" inputMode="decimal" placeholder={minorToInput(0)} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          : <span />}
        <Field label={t("expense.currency")}><select className="input" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{CURRENCY_CODES.map((c) => <option key={c}>{c}</option>)}</select></Field>
      </div>
      {f.currency !== currency && <p className="muted -mt-2 text-xs">{t("recurring.currencyHint")}</p>}

      <Field label={t("expense.paidBy")}><select className="input" value={f.payerMemberId} onChange={(e) => setF({ ...f, payerMemberId: e.target.value })}>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
      <Participants members={members} value={f.participantIds} onChange={(participantIds) => setF({ ...f, participantIds })} />
      <Field label={t("recurring.start")} hint={`${startHint(f.frequency, f.startDate)} ${f.startDate <= today ? t("recurring.firstNow") : ""}`}>
        <input className="input" type="date" required min={minusDays(today, BACKDATE_DAYS[f.frequency])} value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} />
      </Field>
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={f.prorateByDays} onChange={(e) => setF({ ...f, prorateByDays: e.target.checked })} /><span><b>{t("recurring.prorate")}</b><span className="muted block">{t("recurring.prorateBody")}</span></span></label>
      <Summary amount={amount} currency={f.currency} frequency={f.frequency} heads={f.participantIds?.length || members.length} />
      <ErrorText>{error}</ErrorText>
      <button className="btn-primary" disabled={pending}>{t("recurring.submit")}</button>
    </form>
  );
}

export function RuleRow({ groupId, rule, members, canEdit, highlight = false }: { groupId: string; rule: Rule; members: M[]; canEdit: boolean; highlight?: boolean }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    title: rule.title, amount: rule.amount_minor ? minorToInput(rule.amount_minor) : "", payerMemberId: rule.payer_member_id,
    prorateByDays: rule.prorate_by_days,
    participantIds: rule.participant_member_ids?.length ? rule.participant_member_ids.filter((id) => members.some((m) => m.id === id)) : null,
  });
  const { pending, error, run, setError } = useAct();
  const router = useRouter();
  const save = (active: boolean) => f.participantIds?.length === 0 ? setError(t("recurring.whoPick")) : run(() => updateRuleAction(groupId, rule.id, {
    title: f.title, amount: f.amount.trim() ? parseMoney(f.amount) : null, payerMemberId: f.payerMemberId, prorateByDays: f.prorateByDays, active, participantIds: f.participantIds ?? [],
  }), () => { setOpen(false); router.refresh(); });
  const who = rule.participant_member_ids?.length
    ? members.filter((m) => rule.participant_member_ids!.includes(m.id)).map((m) => m.name).join(", ") || t("recurring.everyone")
    : t("recurring.everyone");
  return (
    <li id={highlight ? "hl-item" : undefined} className={`card grid scroll-mt-24 gap-2 ${rule.active ? "" : "opacity-70"} ${highlight ? "ring-2 ring-brand-500" : ""}`}>
      <div className="row">
        <p className="font-semibold"><span aria-hidden>{CATEGORY_EMOJI[rule.category as Category] ?? "🧾"}</span> {rule.title}</p>
        <p className="font-bold">{rule.amount_minor ? formatMoney(rule.amount_minor, rule.currency) : <Badge tone="warn">{t("recurring.variableShort")}</Badge>}</p>
      </div>
      <p className="muted text-xs">
        {freqLabel(rule.frequency)} · {members.find((m) => m.id === rule.payer_member_id)?.name ?? "?"} <span aria-hidden className="inline-block rtl:-scale-x-100">→</span> {who} · {rule.active ? t("recurring.next", { date: formatDate(rule.next_run) }) : t("recurring.stopped")}{rule.prorate_by_days ? ` · ${t("recurring.prorateShort")}` : ""}
      </p>
      {canEdit && <button className="btn-secondary btn-sm justify-self-start" onClick={() => setOpen(true)}>{t("common.edit")}</button>}
      <Sheet open={open} onClose={() => setOpen(false)} title={rule.title}>
        <div className="grid gap-4">
          <Field label={t("expense.title")}><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label={`${t("expense.amount")} (${rule.currency})`} hint={t("recurring.amountHint")}><input className="input" inputMode="decimal" placeholder={minorToInput(0)} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label={t("expense.paidBy")}><select className="input" value={f.payerMemberId} onChange={(e) => setF({ ...f, payerMemberId: e.target.value })}>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
          <Participants members={members} value={f.participantIds} onChange={(participantIds) => setF({ ...f, participantIds })} />
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={f.prorateByDays} onChange={(e) => setF({ ...f, prorateByDays: e.target.checked })} /><span>{t("recurring.prorate")}</span></label>
          <ErrorText>{error}</ErrorText>
          <button className="btn-primary" disabled={pending} onClick={() => save(true)}>{rule.active ? t("common.save") : t("recurring.resume")}</button>
          {rule.active && <button className="btn-secondary" disabled={pending} onClick={() => save(false)}>{t("recurring.stop")}</button>}
          <ActButton className="btn-danger" label={t("common.delete")} confirm={t("recurring.deleteConfirm")} action={deleteRuleAction.bind(null, groupId, rule.id)} />
          <p className="muted text-xs">{t("recurring.editNote")}</p>
        </div>
      </Sheet>
    </li>
  );
}
