import "server-only";
import { type Db, pool } from "./db";
import { schedulePushFlush } from "./push";

export type NotifCategory = "reminders" | "payment_updates" | "group_activity";

/**
 * Bildirim katmanı. Uygulama içi kanal her zaman çalışır.
 * Kullanıcının telefon bildirimi açık bir cihazı varsa aynı bildirim Web Push ile de gönderilir (server/push.ts).
 * E-posta ve WhatsApp Business kanalları sağlayıcı bekliyor (docs/INTEGRATIONS.md); gönderilmiş gibi davranılmaz.
 */
export async function notify(
  db: Db | null,
  n: { userId: string | null | undefined; groupId?: string | null; type: string; category: NotifCategory; data?: Record<string, unknown> },
): Promise<boolean> {
  if (!n.userId) return false;
  const d = db ?? pool;
  const pref = await d.query(`select reminders, payment_updates, group_activity from notification_prefs where user_id=$1`, [n.userId]);
  if (pref.rows[0] && pref.rows[0][n.category] === false) return false;
  const r = await d.query(
    `insert into notifications (user_id, group_id, type, data, push_status)
     values ($1,$2,$3,$4, case when exists (select 1 from push_subscriptions where user_id=$1) then 'pending' end) returning push_status`,
    [n.userId, n.groupId ?? null, n.type, JSON.stringify(n.data ?? {})]);
  if (r.rows[0]?.push_status === "pending") schedulePushFlush();
  return true;
}
