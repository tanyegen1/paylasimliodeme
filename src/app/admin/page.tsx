import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { requireAdmin } from "@/server/admin-session";
import { adminListUsers, adminRecentAudit, adminStats, normalizeFilter, type UserFilter } from "@/server/admin";
import { ColumnChart, type Column } from "@/components/column-chart";
import { Avatar } from "@/components/ui";
import { formatDate, formatDateTime, formatShortDate } from "@/lib/format";
import { niceMax } from "@/lib/periods";
import { t, tDyn } from "@/lib/i18n";
import { AdminShell } from "./shell";

type SP = { q?: string; type?: string; activity?: string; sort?: string; page?: string };

export default async function AdminPage({ searchParams }: { searchParams: Promise<SP> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const f = normalizeFilter({ ...sp, page: Number(sp.page) } as UserFilter);
  const [s, list, audit] = await Promise.all([adminStats(), adminListUsers(f), adminRecentAudit(15)]);

  const max = Math.max(5, niceMax(Math.max(...s.daily.map((d) => d.n)) * 100) / 100);
  const columns: Column[] = s.daily.map((d, i) => ({
    label: formatShortDate(d.day), tick: i % 7 === 0 || i === s.daily.length - 1 ? formatShortDate(d.day) : null, value: d.n, display: t("admin.count", { n: d.n }),
  }));
  const href = (o: Partial<typeof f>) => {
    const u = new URLSearchParams();
    const m = { ...f, ...o };
    if (m.q) u.set("q", m.q);
    if (m.type !== "all") u.set("type", m.type);
    if (m.activity !== "all") u.set("activity", m.activity);
    if (m.sort !== "new") u.set("sort", m.sort);
    if (m.page > 1) u.set("page", String(m.page));
    const qs = u.toString();
    return qs ? `/admin?${qs}#users` : "/admin#users";
  };
  const kpis: { label: string; value: number; sub?: string }[] = [
    { label: t("admin.kTotal"), value: s.total, sub: t("admin.deletedSub", { n: s.deleted }) },
    { label: t("admin.kRegistered"), value: s.registered, sub: t("admin.guestsSub", { n: s.guests }) },
    { label: t("admin.kNew"), value: s.new7, sub: t("admin.newSub", { d: s.new1, m: s.new30 }) },
    { label: t("admin.kActive"), value: s.active7, sub: t("admin.activeSub", { d: s.active1, m: s.active30 }) },
    { label: t("admin.kGroups"), value: s.groups },
    { label: t("admin.kExpenses"), value: s.expenses30 },
  ];

  return (
    <AdminShell name={admin.display_name}>
      <h1>{t("admin.title")}</h1>
      <section aria-label={t("admin.summary")} className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {kpis.map((k) => (
          <div key={k.label} className="card !p-4">
            <p className="text-[13px] font-bold text-ink-mute">{k.label}</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums">{k.value.toLocaleString()}</p>
            {k.sub && <p className="mt-0.5 text-xs text-ink-mute">{k.sub}</p>}
          </div>
        ))}
      </section>

      <section className="card mt-4" aria-labelledby="adm-signups">
        <h2 id="adm-signups" className="mb-6 text-base">{t("admin.signups")}</h2>
        <ColumnChart columns={columns} max={max} maxLabel={String(max)} initial={columns.length - 1} title={t("admin.signups")} />
      </section>

      <section id="users" className="card mt-4" aria-labelledby="adm-users">
        <div className="row flex-wrap">
          <h2 id="adm-users" className="text-base">{t("admin.users")}</h2>
          <p className="muted" data-testid="admin-count">{t("admin.count", { n: list.total })}</p>
        </div>
        <form method="get" action="/admin" className="mt-4 grid gap-3 md:grid-cols-[1fr_auto_auto_auto_auto] md:items-end">
          <label className="grid gap-1 text-sm font-semibold">
            <span>{t("admin.search")}</span>
            <input className="input !min-h-[44px]" type="search" name="q" defaultValue={f.q} maxLength={100} />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            <span>{t("admin.typeLabel")}</span>
            <select name="type" defaultValue={f.type} className="input !min-h-[44px]">
              <option value="all">{t("admin.fAll")}</option>
              <option value="registered">{t("admin.registered")}</option>
              <option value="guest">{t("admin.guest")}</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            <span>{t("admin.activityLabel")}</span>
            <select name="activity" defaultValue={f.activity} className="input !min-h-[44px]">
              <option value="all">{t("admin.fAll")}</option>
              <option value="active7">{t("admin.fActive7")}</option>
              <option value="inactive30">{t("admin.fInactive30")}</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            <span>{t("admin.sortLabel")}</span>
            <select name="sort" defaultValue={f.sort} className="input !min-h-[44px]">
              <option value="new">{t("admin.sNew")}</option>
              <option value="seen">{t("admin.sSeen")}</option>
              <option value="name">{t("admin.sName")}</option>
            </select>
          </label>
          <button className="btn-primary btn-sm"><Search aria-hidden className="h-4 w-4" />{t("admin.searchBtn")}</button>
        </form>

        {list.rows.length === 0 ? (
          <p className="muted mt-6">{t("admin.empty")}</p>
        ) : (
          <>
            {/* Geniş ekranda tablo */}
            <div className="mt-5 hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-paper-line text-start text-[13px] text-ink-mute">
                    <th scope="col" className="py-2 pe-3 text-start font-bold">{t("admin.colName")}</th>
                    <th scope="col" className="py-2 pe-3 text-start font-bold">{t("admin.colType")}</th>
                    <th scope="col" className="py-2 pe-3 text-start font-bold">{t("admin.colJoined")}</th>
                    <th scope="col" className="py-2 pe-3 text-start font-bold">{t("admin.colSeen")}</th>
                    <th scope="col" className="py-2 pe-3 text-end font-bold">{t("admin.colGroups")}</th>
                    <th scope="col" className="py-2 text-end font-bold">{t("admin.colExpenses")}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.rows.map((u) => (
                    <tr key={u.id} className="border-b border-paper-line/60 last:border-0">
                      <td className="py-2.5 pe-3">
                        <Link href={`/admin/users/${u.id}`} className="flex items-center gap-2.5 font-semibold hover:text-brand-700">
                          <Avatar name={u.display_name} size="sm" />
                          <span className="min-w-0">
                            <span className="block truncate">{u.display_name}</span>
                            <span className="block truncate text-xs font-normal text-ink-mute">{u.email ?? t("admin.noEmail")}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="py-2.5 pe-3">{u.is_guest ? t("admin.guest") : t("admin.registered")}{!u.is_guest && <span className="block text-xs text-ink-mute">{u.verified ? t("admin.verified") : t("admin.notVerified")}</span>}</td>
                      <td className="whitespace-nowrap py-2.5 pe-3 tabular-nums">{formatDate(u.created_at)}</td>
                      <td className="whitespace-nowrap py-2.5 pe-3 tabular-nums">{u.last_seen_at ? formatDateTime(u.last_seen_at) : t("admin.never")}</td>
                      <td className="py-2.5 pe-3 text-end tabular-nums">{u.groups}</td>
                      <td className="py-2.5 text-end tabular-nums">{u.expenses}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Telefonda kartlar */}
            <ul className="mt-4 grid gap-2 md:hidden">
              {list.rows.map((u) => (
                <li key={u.id}>
                  <Link href={`/admin/users/${u.id}`} className="flex items-center gap-3 rounded-2xl p-2 ring-1 ring-paper-line">
                    <Avatar name={u.display_name} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{u.display_name}</span>
                      <span className="block truncate text-xs text-ink-mute">{u.email ?? t("admin.noEmail")} · {u.is_guest ? t("admin.guest") : t("admin.registered")}</span>
                      <span className="block text-xs text-ink-mute">{t("admin.colJoined")}: {formatDate(u.created_at)} · {t("admin.colSeen")}: {u.last_seen_at ? formatDateTime(u.last_seen_at) : t("admin.never")}</span>
                    </span>
                    <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-ink-faint rtl:-scale-x-100" />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        {list.pages > 1 && (
          <nav aria-label={t("admin.pagination")} className="mt-4 flex items-center justify-between gap-2">
            {list.page > 1 ? <Link className="btn-secondary btn-sm" href={href({ page: list.page - 1 })}><ChevronLeft aria-hidden className="h-4 w-4 rtl:-scale-x-100" />{t("admin.prev")}</Link> : <span />}
            <span className="muted">{t("admin.page", { p: list.page, n: list.pages })}</span>
            {list.page < list.pages ? <Link className="btn-secondary btn-sm" href={href({ page: list.page + 1 })}>{t("admin.next")}<ChevronRight aria-hidden className="h-4 w-4 rtl:-scale-x-100" /></Link> : <span />}
          </nav>
        )}
      </section>

      <section className="card mt-4" aria-labelledby="adm-audit">
        <h2 id="adm-audit" className="text-base">{t("admin.audit")}</h2>
        {audit.length === 0 ? <p className="muted mt-3">{t("admin.noAudit")}</p> : (
          <ul className="mt-3 grid gap-1.5 text-sm">
            {audit.map((a, i) => (
              <li key={i} className="flex flex-wrap gap-x-2">
                <span className="tabular-nums text-ink-mute">{formatDateTime(a.created_at)}</span>
                <span><b>{a.admin ?? "?"}</b> {tDyn(`admin.a_${a.action}`, a.action, { target: a.target ?? "?" })}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AdminShell>
  );
}
