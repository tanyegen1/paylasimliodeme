import { getLocale, tDyn, type Locale } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/format";

/** Bildirim metni ve bağlantısı tek yerde: uygulama içi liste ile telefona giden bildirim aynı cümleyi kullanır. */
export type NotifLike = { type: string; group_id: string | null; data: Record<string, unknown> };

export function notifText(n: NotifLike, locale: Locale = getLocale()): string {
  const d = n.data as Record<string, string | number | undefined>;
  return tDyn(`notif.${n.type}`, n.type, {
    amount: typeof d.amount_minor === "number" ? formatMoney(d.amount_minor, String(d.currency ?? "TRY"), { locale }) : "",
    by: String(d.by ?? ""), to: String(d.to ?? ""), group: String(d.group ?? ""), title: String(d.title ?? ""), name: String(d.name ?? ""),
    placeholder: String(d.placeholder ?? ""), date: d.date ? formatDate(String(d.date), undefined, locale) : "",
  }, locale);
}

export function notifHref(n: NotifLike): string {
  if (!n.group_id) return "/";
  const d = n.data as { expenseId?: string };
  if (d.expenseId) return `/groups/${n.group_id}/expenses/${d.expenseId}`;
  if (n.type.startsWith("claim")) return `/groups/${n.group_id}?tab=members`;
  if (n.type === "reminder") return `/groups/${n.group_id}?tab=balances`;
  return n.type.startsWith("payment") || n.type.startsWith("date") ? `/groups/${n.group_id}?tab=payments` : `/groups/${n.group_id}`;
}
