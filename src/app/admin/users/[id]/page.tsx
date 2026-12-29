import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireAdmin } from "@/server/admin-session";
import { adminUserDetail } from "@/server/admin";
import { Avatar } from "@/components/ui";
import { GROUP_EMOJI } from "@/lib/group-types";
import { formatDate, formatDateTime } from "@/lib/format";
import { t, tDyn } from "@/lib/i18n";
import { AdminShell } from "../../shell";
import { NoteDelete, NoteForm } from "./notes";

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const d = await adminUserDetail(admin.id, id);
  if (!d) notFound();
  const { user: u } = d;
  const yesNo = (v: boolean) => (v ? t("admin.yes") : t("admin.no"));
  const rows: [string, string][] = [
    [t("admin.colType"), u.is_guest ? t("admin.guest") : `${t("admin.registered")} · ${u.verified_at ? t("admin.verified") : t("admin.notVerified")}`],
    [t("admin.joined"), formatDateTime(u.created_at)],
    [t("admin.lastSeen"), u.last_seen_at ? formatDateTime(u.last_seen_at) : t("admin.never")],
    [t("admin.source"), t(`admin.source_${d.source as "self" | "invite" | "none"}`)],
    [t("admin.loginMethods"), [u.has_password ? t("admin.methodPassword") : null, ...(u.providers ?? []).map((p) => (p === "google" ? "Google" : p === "apple" ? "Apple" : p))].filter(Boolean).join(" · ") || t("admin.methodDevice")],
    [t("admin.twofa"), yesNo(u.two_factor)],
    [t("admin.termsAt"), u.terms_accepted_at ? formatDate(u.terms_accepted_at) : t("admin.no")],
    [t("admin.marketing"), u.marketing_opt_in ? t("admin.marketingYes", { date: u.marketing_opt_in_at ? formatDate(u.marketing_opt_in_at) : "–" }) : t("admin.no")],
    [t("admin.iban"), yesNo(u.has_iban)],
    [t("admin.premium"), yesNo(d.premium)],
    [t("admin.sessions"), String(d.sessions)],
    [t("admin.push"), String(d.devices_push)],
    [t("admin.assistant"), u.assistant_hidden ? t("admin.assistantHidden") : t("admin.assistantShown")],
    [t("admin.expenses"), t("admin.expensesLine", { n: d.expenses, m: d.expenses30 })],
  ];
  return (
    <AdminShell name={admin.display_name}>
      <Link href="/admin#users" className="inline-flex items-center gap-1 text-sm font-bold text-brand-700">
        <ChevronLeft aria-hidden className="h-4 w-4 rtl:-scale-x-100" />{t("admin.backToList")}
      </Link>
      <header className="mt-4 flex items-center gap-3">
        <Avatar name={u.display_name} size="lg" />
        <div className="min-w-0">
          <h1 className="truncate">{u.display_name}</h1>
          <p className="muted truncate">{u.email ?? t("admin.noEmail")}</p>
        </div>
      </header>
      {u.deleted_at && <p className="mt-3 rounded-xl bg-paper-sunk px-3 py-2 text-sm">{t("admin.deleted", { date: formatDate(u.deleted_at) })}</p>}

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <section className="card" aria-labelledby="adm-account">
          <h2 id="adm-account" className="text-base">{t("admin.account")}</h2>
          <dl className="mt-3 grid gap-2 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="row border-b border-paper-line/60 pb-2 last:border-0">
                <dt className="text-ink-mute">{k}</dt><dd className="text-end font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <div className="grid content-start gap-4">
          <section className="card" aria-labelledby="adm-groups">
            <h2 id="adm-groups" className="text-base">{t("admin.groups")}</h2>
            <p className="muted mt-0.5 text-xs">{t("admin.groupsNote")}</p>
            {d.groups.length === 0 ? <p className="muted mt-3">{t("admin.noGroups")}</p> : (
              <ul className="mt-3 grid gap-2 text-sm">
                {d.groups.map((g, i) => (
                  <li key={i} className="flex items-center gap-2.5">
                    <span aria-hidden className="text-lg">{GROUP_EMOJI[g.type] ?? "👥"}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{t("admin.groupLine", { type: tDyn(`groupTypeShort.${g.type}`, g.type), n: g.members })}</span>
                      <span className="block text-xs text-ink-mute">
                        {[g.founder ? t("admin.founder") : tDyn(`admin.role_${g.role}`, g.role), g.status === "left" ? t("admin.left") : null, g.archived ? t("admin.archived") : null, t("admin.joinedOn", { date: formatDate(g.joined_at) })].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card" aria-labelledby="adm-notes">
            <h2 id="adm-notes" className="text-base">{t("admin.notes")}</h2>
            <p className="muted mt-0.5 text-xs">{t("admin.notesNote")}</p>
            <NoteForm userId={u.id} />
            {d.notes.length === 0 ? <p className="muted mt-3">{t("admin.noNotes")}</p> : (
              <ul className="mt-4 grid gap-3" data-testid="admin-notes">
                {d.notes.map((n) => (
                  <li key={n.id} className="rounded-2xl bg-paper-sunk px-3 py-2">
                    <p className="whitespace-pre-wrap break-words text-sm">{n.body}</p>
                    <div className="row mt-1">
                      <span className="text-xs text-ink-mute">{t("admin.noteBy", { name: n.author ?? "?", date: formatDateTime(n.created_at) })}</span>
                      {n.mine && <NoteDelete noteId={n.id} userId={u.id} />}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </AdminShell>
  );
}
