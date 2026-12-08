import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Minus, X } from "lucide-react";
import { requireUser } from "@/server/session";
import { financeCurrencies, personalFinances } from "@/server/finances";
import { Header, Page } from "@/components/ui";
import { ColumnChart, type Column } from "@/components/column-chart";
import { CATEGORIES, CATEGORY_EMOJI, type Category } from "@/lib/categories";
import { formatMoney } from "@/lib/money";
import { formatShortDate, todayISO } from "@/lib/format";
import { addDays, isIsoDate, isPeriod, niceMax, periodStart, shiftPeriod, type Period } from "@/lib/periods";
import { intlLocale, t, tDyn } from "@/lib/i18n";

export const generateMetadata = () => ({ title: t("finances.title") });

/** Ay ve yıl adları dilin kendi biçimiyle; tarih "YYYY-AA-GG" takvim günü olduğu için UTC ile biçimlenir. */
const fmt = (day: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(intlLocale(), { ...o, timeZone: "UTC" }).format(new Date(day + "T00:00:00Z"));

function periodLabel(kind: Period, from: string, to: string) {
  if (kind === "year") return from.slice(0, 4);
  if (kind === "month") return fmt(from, { month: "long", year: "numeric" });
  return `${formatShortDate(from)} – ${formatShortDate(addDays(to, -1))}`;
}

export default async function FinancesPage({ searchParams }: { searchParams: Promise<{ p?: string; d?: string; c?: string; cat?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser("/finances");
  const today = todayISO(user.timezone);
  const kind: Period = isPeriod(sp.p) ? sp.p : "month";
  const anchor = isIsoDate(sp.d) ? sp.d : today;
  const currencies = await financeCurrencies(user.id);
  const currency = sp.c && currencies.includes(sp.c) ? sp.c : currencies[0] ?? "TRY";
  const f = await personalFinances(user.id, kind, anchor, currency);
  // Seçili kategori: o kategorideki harcamaların listesi (dönem değişince seçim korunur).
  const cat = (CATEGORIES as readonly string[]).includes(sp.cat ?? "") ? (sp.cat as Category) : null;
  const { from, to } = f.range;
  const href = (o: { p?: Period; d?: string; c?: string; cat?: string | null }) => {
    const u = new URLSearchParams({ p: o.p ?? kind, d: o.d ?? from });
    if ((o.c ?? currency) !== currencies[0]) u.set("c", o.c ?? currency);
    const k = o.cat === undefined ? cat : o.cat;
    if (k) u.set("cat", k);
    return `/finances?${u}`;
  };
  const prev = shiftPeriod(kind, from, -1);
  const next = shiftPeriod(kind, from, 1);
  const hasNext = next <= today;
  const money = (m: number) => formatMoney(m, currency);

  const columns: Column[] = f.range.buckets.map((b, i) => ({
    value: f.byBucket[i],
    display: money(f.byBucket[i]),
    label: kind === "year" ? fmt(b.from, { month: "long", year: "numeric" }) : fmt(b.from, { weekday: "long", day: "numeric", month: "long" }),
    tick: kind === "year" ? fmt(b.from, { month: "narrow" }) : kind === "week" ? fmt(b.from, { weekday: "short" }) : [1, 8, 15, 22, 29].includes(i + 1) ? String(i + 1) : null,
  }));
  const max = niceMax(Math.max(0, ...f.byBucket));
  // Varsayılan seçim: içinde bulunulan gün/ay; dönem geçmişteyse en yüksek sütun.
  const todayIdx = f.range.buckets.findIndex((b) => today >= b.from && today < b.to);
  const peak = f.byBucket.indexOf(Math.max(...f.byBucket));
  const initial = todayIdx >= 0 ? todayIdx : Math.max(0, peak);
  const topCat = f.byCategory[0]?.amount ?? 0;
  const topGroup = f.byGroup[0]?.amount ?? 0;
  const largest = cat
    ? f.rows.filter((x) => x.category === cat).sort((a, b) => b.expense_date.localeCompare(a.expense_date) || b.share - a.share)
    : [...f.rows].sort((a, b) => b.share - a.share).slice(0, 5);
  const catName = (k: string) => tDyn(`category.${k}`, k);
  const pct = (part: number) => (f.total > 0 ? Math.round((part / f.total) * 100) : 0);

  return (
    <Page>
      <Header title={t("finances.title")} subtitle={t("finances.lead")} />

      <nav aria-label={t("finances.periodNav")} className="grid gap-3">
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-paper-sunk p-1">
          {(["week", "month", "year"] as const).map((k) => (
            <Link key={k} href={href({ p: k, d: periodStart(k, kind === k ? from : today) })} aria-current={k === kind ? "page" : undefined}
              className={`grid min-h-[42px] place-items-center rounded-xl text-sm font-bold transition ${k === kind ? "bg-paper-card text-ink shadow-card" : "text-ink-mute"}`}>{t(`finances.period_${k}`)}</Link>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2">
          <Link href={href({ d: prev })} aria-label={t("finances.prevPeriod")} className="grid h-11 w-11 place-items-center rounded-full bg-paper-card shadow-card ring-1 ring-paper-line"><ChevronLeft aria-hidden className="h-5 w-5 rtl:-scale-x-100" /></Link>
          <p className="text-center font-bold" aria-live="polite">{periodLabel(kind, from, to)}</p>
          {hasNext
            ? <Link href={href({ d: next })} aria-label={t("finances.nextPeriod")} className="grid h-11 w-11 place-items-center rounded-full bg-paper-card shadow-card ring-1 ring-paper-line"><ChevronRight aria-hidden className="h-5 w-5 rtl:-scale-x-100" /></Link>
            : <span className="h-11 w-11" />}
        </div>
        {currencies.length > 1 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("finances.currency")}>
            {currencies.map((c) => <Link key={c} href={href({ c })} aria-current={c === currency ? "true" : undefined} className={`chip !min-h-[36px] !px-3 text-sm ${c === currency ? "chip-on" : ""}`}>{c}</Link>)}
          </div>
        )}
      </nav>

      <section className="hero mt-4" aria-label={t("finances.share")}>
        <p className="text-[13px] font-bold uppercase tracking-wider text-white/75">{t("finances.share")}</p>
        <p className="mt-1 text-[2.6rem] font-extrabold leading-tight" data-testid="fin-total">{money(f.total)}</p>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-white/90">
          {f.change == null ? <span>{f.prevTotal === 0 && f.total > 0 ? t("finances.noPrev") : t("finances.flatNone")}</span> : f.change > 0
            ? <><ArrowUpRight aria-hidden className="h-4 w-4" />{t("finances.more", { pct: f.change })}</>
            : f.change < 0 ? <><ArrowDownRight aria-hidden className="h-4 w-4" />{t("finances.less", { pct: Math.abs(f.change) })}</>
            : <><Minus aria-hidden className="h-4 w-4" />{t("finances.same")}</>}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <div className="hero-glass p-3"><p className="text-[12px] font-bold text-white/80">{t("finances.paid")}</p><p className="text-lg font-extrabold">{money(f.paid)}</p></div>
          <div className="hero-glass p-3"><p className="text-[12px] font-bold text-white/80">{t("finances.count")}</p><p className="text-lg font-extrabold">{f.count}</p></div>
        </div>
      </section>
      <p className="muted mt-2 px-1 text-xs">{t("finances.explain")}{currencies.length > 1 ? ` ${t("finances.noConvert")}` : ""}</p>

      {f.total === 0 ? (
        <section className="card mt-4 text-center"><p aria-hidden className="text-4xl">🌱</p><p className="mt-2 font-semibold">{t("finances.empty")}</p><p className="muted mt-1 text-sm">{t("finances.emptyBody")}</p></section>
      ) : (
        <>
          <section className="card mt-4">
            <h2 className="mb-3">{t(`finances.trend_${kind}`)}</h2>
            <ColumnChart key={`${kind}-${from}-${currency}`} columns={columns} max={max} maxLabel={money(max)} initial={initial} title={t(`finances.trend_${kind}`)} />
          </section>

          <section className="card mt-4" aria-labelledby="fin-cat">
            <h2 id="fin-cat" className="mb-1">{t("finances.byCategory")}</h2>
            <p className="muted mb-3 text-xs">{t("finances.catHint")}</p>
            <ul className="grid gap-3">
              {f.byCategory.map((c) => (
                <li key={c.key}>
                  <Link href={`${href({ cat: cat === c.key ? null : c.key })}#fin-top`} aria-current={cat === c.key ? "true" : undefined}
                    className={`-mx-2 grid gap-1 rounded-xl px-2 py-1.5 transition hover:bg-paper-sunk ${cat === c.key ? "bg-brand-50 ring-1 ring-brand-500/40" : ""}`}>
                    <span className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="flex min-w-0 items-center gap-2 font-semibold"><span aria-hidden>{CATEGORY_EMOJI[c.key as Category] ?? "🧾"}</span><span className="truncate">{catName(c.key)}</span></span>
                      <span className="flex shrink-0 items-center gap-1 tabular-nums"><b>{money(c.amount)}</b> <span className="text-ink-mute">· %{pct(c.amount)}</span><ChevronRight aria-hidden className="h-4 w-4 text-ink-faint rtl:-scale-x-100" /></span>
                    </span>
                    <span aria-hidden className="block h-2 rounded-full bg-paper-sunk"><span className="block h-2 rounded-full bg-brand-500" style={{ width: `${Math.max(2, Math.round((c.amount / topCat) * 100))}%` }} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="card mt-4" aria-labelledby="fin-grp">
            <h2 id="fin-grp" className="mb-3">{t("finances.byGroup")}</h2>
            <ul className="grid gap-3">
              {f.byGroup.map((g) => (
                <li key={g.key} className="grid gap-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <Link href={`/groups/${g.key}`} className="min-w-0 truncate font-semibold underline-offset-2 hover:underline">{g.name}</Link>
                    <span className="shrink-0 tabular-nums"><b>{money(g.amount)}</b> <span className="text-ink-mute">· %{pct(g.amount)}</span></span>
                  </div>
                  <div aria-hidden className="h-2 rounded-full bg-paper-sunk"><div className="h-2 rounded-full bg-brand-500" style={{ width: `${Math.max(2, Math.round((g.amount / topGroup) * 100))}%` }} /></div>
                </li>
              ))}
            </ul>
          </section>

          <section className="card mt-4 scroll-mt-4" aria-labelledby="fin-top-h" id="fin-top">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 id="fin-top-h">{cat ? t("finances.catExpenses", { category: catName(cat) }) : t("finances.largest")}</h2>
              {cat && <Link href={href({ cat: null })} className="chip !min-h-[34px] shrink-0 !px-3 text-sm"><X aria-hidden className="h-4 w-4" />{t("finances.allCategories")}</Link>}
            </div>
            {cat && largest.length === 0 && <p className="muted py-2 text-sm">{t("finances.catEmpty")}</p>}
            <ul className="divide-y divide-paper-line">
              {largest.map((x) => (
                <li key={x.expense_id}>
                  <Link href={`/groups/${x.group_id}/expenses/${x.expense_id}`} className="flex items-center gap-3 py-2.5">
                    <span aria-hidden className="text-xl">{CATEGORY_EMOJI[x.category as Category] ?? "🧾"}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{x.title}</span><span className="muted block truncate text-xs">{x.group_name} · {formatShortDate(x.expense_date)}</span></span>
                    <span className="shrink-0 text-end"><b className="block tabular-nums">{money(x.share)}</b><span className="muted text-xs">{t("finances.yourShare")}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </Page>
  );
}
