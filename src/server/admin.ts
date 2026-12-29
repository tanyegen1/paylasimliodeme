import "server-only";
import { q, q1 } from "./db";
import { AppError } from "./errors";
import { hashToken, hmac, newToken } from "./tokens";
import { verifyPassword, type User } from "./auth";

/**
 * Yönetici paneli (iç CRM). İki katmanlı giriş:
 *  1) Kişi, e-postası ADMIN_EMAILS listesinde olan bir hesapla normal giriş yapmış olmalı (yoksa /admin hiç görünmez, 404).
 *  2) Ayrıca yöneticiye özel parola (ADMIN_PASSWORD_HASH, yalnızca scrypt özeti; düz parola hiçbir yerde saklanmaz).
 * Yönetici oturumu ayrı ve kısa ömürlüdür: 8 saat, 30 dakika işlem yapılmazsa kapanır.
 * Panel kişinin IBAN'ını, harcama başlıklarını, grup adlarını, fiş ya da dekont içeriğini GÖSTERMEZ; yalnızca hesap bilgisi ve sayılar.
 */
export const ADMIN_LIMITS = { lockFails: 5, lockMinutes: 15, idleMinutes: 30, sessionHours: 8, noteChars: 2000, pageSize: 50 };
const HASH_RE = /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/;
const HASH_FIND = /scrypt\$[0-9a-fA-F]{32}\$[0-9a-fA-F]{128}(?![0-9a-fA-F])/g;

const adminEmails = () => (process.env.ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
/** Panele yapıştırırken araya kopyalanan fazlalığı (tırnak, boşluk, satır sonu, Shell'in komut satırı) yok say: değerin içinden
 *  tam olarak BİR scrypt özeti çıkıyorsa onu kullan. Birden fazla özet varsa hangisinin kastedildiği belli olmadığından panel kapalı kalır. */
const adminHash = () => {
  const found = (process.env.ADMIN_PASSWORD_HASH ?? "").match(HASH_FIND) ?? [];
  return found.length === 1 ? found[0]!.toLowerCase() : "";
};

/** Panel yalnızca hem yönetici e-postası hem geçerli parola özeti tanımlıysa açıktır. */
export function adminEnabled(): boolean {
  return adminEmails().length > 0 && HASH_RE.test(adminHash());
}
export function isAdminUser(u: Pick<User, "email" | "is_guest"> | null | undefined): u is User {
  return !!u && !u.is_guest && !!u.email && adminEnabled() && adminEmails().includes(u.email.toLowerCase());
}

const ipHash = (ip: string) => hmac("admin-ip:" + ip).slice(0, 16);
type Action = "login_ok" | "login_fail" | "login_locked" | "logout" | "view_user" | "note_add" | "note_delete";
async function auditAdmin(userId: string, action: Action, target: string | null = null, ip: string | null = null) {
  await q(`insert into admin_audit (user_id, action, target_user_id, ip_hash) values ($1,$2,$3,$4)`, [userId, action, target, ip ? ipHash(ip) : null]);
}

export async function adminLogin(user: User | null, password: unknown, ip: string): Promise<{ token: string; expires: Date }> {
  if (!isAdminUser(user)) throw new AppError("not_found", 404);
  const fails = await q1<{ n: number }>(
    `select count(*)::int n from admin_audit where user_id=$1 and action='login_fail' and created_at > now() - make_interval(mins => $2)
       and created_at > coalesce((select max(created_at) from admin_audit where user_id=$1 and action='login_ok'), '-infinity')`,
    [user.id, ADMIN_LIMITS.lockMinutes]);
  if ((fails?.n ?? 0) >= ADMIN_LIMITS.lockFails) {
    await auditAdmin(user.id, "login_locked", null, ip);
    throw new AppError("admin_locked", 429);
  }
  const ok = typeof password === "string" && password.length > 0 && password.length <= 200 && (await verifyPassword(password, adminHash()).catch(() => false));
  if (!ok) {
    await auditAdmin(user.id, "login_fail", null, ip);
    throw new AppError("admin_login_failed", 401);
  }
  const token = newToken();
  const expires = new Date(Date.now() + ADMIN_LIMITS.sessionHours * 3_600_000);
  await q(`delete from admin_sessions where expires_at < now() or last_seen_at < now() - make_interval(mins => $1)`, [ADMIN_LIMITS.idleMinutes]);
  await q(`insert into admin_sessions (token_hash, user_id, expires_at) values ($1,$2,$3)`, [hashToken(token), user.id, expires]);
  await auditAdmin(user.id, "login_ok", null, ip);
  return { token, expires };
}

/** Geçerli yönetici oturumu mu? Geçerliyse son işlem zamanını yeniler (30 dk boşta kalınca kapanır). */
export async function validAdminSession(token: string | undefined, user: User | null): Promise<boolean> {
  if (!token || token.length < 20 || !isAdminUser(user)) return false;
  const r = await q1(
    `update admin_sessions set last_seen_at=now() where token_hash=$1 and user_id=$2 and expires_at > now()
       and last_seen_at > now() - make_interval(mins => $3) returning id`, [hashToken(token), user.id, ADMIN_LIMITS.idleMinutes]);
  return !!r;
}
export async function adminLogout(token: string | undefined, userId: string | null) {
  if (token) await q(`delete from admin_sessions where token_hash=$1`, [hashToken(token)]);
  if (userId) await auditAdmin(userId, "logout");
}

// ---------- Veriler ----------

export async function adminStats() {
  type Counts = { total: number; registered: number; guests: number; new1: number; new7: number; new30: number; active1: number; active7: number; active30: number; deleted: number };
  const u = await q1<Counts>(
    `select count(*) filter (where deleted_at is null)::int total,
            count(*) filter (where deleted_at is null and not is_guest)::int registered,
            count(*) filter (where deleted_at is null and is_guest)::int guests,
            count(*) filter (where deleted_at is null and created_at > now() - interval '1 day')::int new1,
            count(*) filter (where deleted_at is null and created_at > now() - interval '7 days')::int new7,
            count(*) filter (where deleted_at is null and created_at > now() - interval '30 days')::int new30,
            count(*) filter (where deleted_at is null and last_seen_at > now() - interval '1 day')::int active1,
            count(*) filter (where deleted_at is null and last_seen_at > now() - interval '7 days')::int active7,
            count(*) filter (where deleted_at is null and last_seen_at > now() - interval '30 days')::int active30,
            count(*) filter (where deleted_at is not null)::int deleted
       from users`);
  const g = await q1<{ groups: number; expenses30: number }>(
    `select (select count(*)::int from groups where archived_at is null) groups,
            (select count(*)::int from expenses where deleted_at is null and created_at > now() - interval '30 days') expenses30`);
  const daily = await q<{ day: string; n: number }>(
    `select to_char(d, 'YYYY-MM-DD') as day, count(u.id)::int as n
       from generate_series((now() at time zone 'Europe/Istanbul')::date - 29, (now() at time zone 'Europe/Istanbul')::date, interval '1 day') d
       left join users u on (u.created_at at time zone 'Europe/Istanbul')::date = d::date and u.deleted_at is null
      group by d order by d`);
  return { ...(u as Counts), ...(g as { groups: number; expenses30: number }), daily };
}

export type UserFilter = { q?: string; type?: string; activity?: string; sort?: string; page?: number };
export type AdminUserRow = {
  id: string; display_name: string; email: string | null; is_guest: boolean; verified: boolean; marketing_opt_in: boolean;
  created_at: Date; last_seen_at: Date | null; groups: number; expenses: number;
};
const SORTS: Record<string, string> = {
  new: "u.created_at desc",
  seen: "u.last_seen_at desc nulls last, u.created_at desc",
  name: "lower(u.display_name) asc, u.created_at desc",
};

export function normalizeFilter(f: UserFilter) {
  return {
    q: String(f.q ?? "").trim().slice(0, 100),
    type: ["registered", "guest"].includes(String(f.type)) ? String(f.type) : "all",
    activity: ["active7", "inactive30"].includes(String(f.activity)) ? String(f.activity) : "all",
    sort: String(f.sort) in SORTS ? String(f.sort) : "new",
    page: Math.max(1, Math.min(10_000, Math.floor(Number(f.page) || 1))),
  };
}

export async function adminListUsers(raw: UserFilter): Promise<{ rows: AdminUserRow[]; total: number; page: number; pages: number }> {
  const f = normalizeFilter(raw);
  const like = f.q ? "%" + f.q.replace(/[\\%_]/g, (c) => "\\" + c) + "%" : "";
  const rows = await q<AdminUserRow & { total: number }>(
    `select u.id, u.display_name, u.email, u.is_guest, (u.email_verified_at is not null) verified, u.marketing_opt_in, u.created_at, u.last_seen_at,
            (select count(*)::int from members m join groups g on g.id=m.group_id where m.user_id=u.id and m.status='active' and g.archived_at is null) groups,
            (select count(*)::int from expenses e join members m on m.id=e.created_by where m.user_id=u.id and e.deleted_at is null) expenses,
            count(*) over ()::int total
       from users u
      where u.deleted_at is null
        and ($1 = '' or u.display_name ilike $1 or u.email ilike $1)
        and ($2 = 'all' or ($2 = 'guest') = u.is_guest)
        and ($3 = 'all' or ($3 = 'active7' and u.last_seen_at > now() - interval '7 days')
                        or ($3 = 'inactive30' and (u.last_seen_at is null or u.last_seen_at < now() - interval '30 days')))
      order by ${SORTS[f.sort]}
      limit ${ADMIN_LIMITS.pageSize} offset $4`,
    [like, f.type, f.activity, (f.page - 1) * ADMIN_LIMITS.pageSize]);
  const total = rows[0]?.total ?? 0;
  return { rows: rows.map(({ total: _, ...r }) => r), total, page: f.page, pages: Math.max(1, Math.ceil(total / ADMIN_LIMITS.pageSize)) };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function adminUserDetail(adminId: string, userId: string) {
  if (!UUID_RE.test(userId)) return null;
  const u = await q1<{
    id: string; display_name: string; email: string | null; is_guest: boolean; verified_at: Date | null; marketing_opt_in: boolean;
    marketing_opt_in_at: Date | null; terms_accepted_at: Date | null; created_at: Date; last_seen_at: Date | null; deleted_at: Date | null;
    has_iban: boolean; assistant_hidden: boolean; has_password: boolean; providers: string[] | null; two_factor: boolean;
  }>(
    `select id, display_name, email, is_guest, email_verified_at verified_at, marketing_opt_in, marketing_opt_in_at, terms_accepted_at,
            created_at, last_seen_at, deleted_at, (iban is not null) has_iban, assistant_hidden, (password_hash is not null) has_password, (totp_enabled_at is not null) two_factor,
            (select array_agg(provider order by provider) from user_identities where user_id=users.id) providers
       from users where id=$1`, [userId]);
  if (!u) return null;
  const counts = await q1<{ sessions: number; devices_push: number; expenses: number; expenses30: number; premium: boolean }>(
    `select (select count(*)::int from sessions where user_id=$1 and expires_at > now()) sessions,
            (select count(*)::int from push_subscriptions where user_id=$1) devices_push,
            (select count(*)::int from expenses e join members m on m.id=e.created_by where m.user_id=$1 and e.deleted_at is null) expenses,
            (select count(*)::int from expenses e join members m on m.id=e.created_by where m.user_id=$1 and e.deleted_at is null
               and e.created_at > now() - interval '30 days') expenses30,
            exists (select 1 from entitlements where user_id=$1 and plan='premium' and (valid_until is null or valid_until > now())) premium`, [userId]);
  // Grup adları gösterilmez (kullanıcının yazdığı içerik): yalnızca tür, rol, kişi sayısı, kuran o mu, tarih.
  const groups = await q<{ type: string; role: string; status: string; members: number; founder: boolean; archived: boolean; joined_at: Date }>(
    `select g.type, m.role, m.status, (g.created_by = $1) founder, (g.archived_at is not null) archived, m.joined_at,
            (select count(*)::int from members x where x.group_id=g.id and x.status='active') members
       from members m join groups g on g.id=m.group_id
      where m.user_id=$1 order by m.joined_at`, [userId]);
  const notes = await q<{ id: string; body: string; created_at: Date; author: string | null; mine: boolean }>(
    `select n.id, n.body, n.created_at, a.display_name author, (n.author_user_id = $2) mine
       from admin_notes n left join users a on a.id=n.author_user_id where n.user_id=$1 order by n.created_at desc limit 100`, [userId, adminId]);
  await auditAdmin(adminId, "view_user", userId);
  const premiumByEmail = !!u.email && (process.env.PREMIUM_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).includes(u.email.toLowerCase());
  return {
    user: u,
    ...(counts as NonNullable<typeof counts>),
    premium: !!counts?.premium || premiumByEmail,
    // İlk grubuna başkasının davetiyle mi katıldı, yoksa kendisi mi kurdu?
    source: groups.length === 0 ? "none" : groups[0].founder ? "self" : "invite",
    groups,
    notes,
  };
}

export async function adminAddNote(adminId: string, userId: string, body: unknown) {
  const text = String(body ?? "").trim();
  if (!text) throw new AppError("admin_note_empty");
  if (text.length > ADMIN_LIMITS.noteChars) throw new AppError("admin_note_long");
  if (!UUID_RE.test(userId) || !(await q1(`select 1 from users where id=$1`, [userId]))) throw new AppError("not_found", 404);
  await q(`insert into admin_notes (user_id, author_user_id, body) values ($1,$2,$3)`, [userId, adminId, text]);
  await auditAdmin(adminId, "note_add", userId);
}
/** Yönetici yalnızca kendi yazdığı notu silebilir. */
export async function adminDeleteNote(adminId: string, noteId: string) {
  if (!UUID_RE.test(noteId)) throw new AppError("not_found", 404);
  const r = await q1<{ user_id: string }>(`delete from admin_notes where id=$1 and author_user_id=$2 returning user_id`, [noteId, adminId]);
  if (!r) throw new AppError("not_found", 404);
  await auditAdmin(adminId, "note_delete", r.user_id);
}

/** Son yönetici işlemleri (kim, ne zaman, ne yaptı). */
export async function adminRecentAudit(limit = 20) {
  return q<{ action: Action; created_at: Date; admin: string | null; target: string | null; target_id: string | null }>(
    `select a.action, a.created_at, u.display_name admin, t.display_name target, a.target_user_id target_id
       from admin_audit a left join users u on u.id=a.user_id left join users t on t.id=a.target_user_id
      order by a.created_at desc limit $1`, [limit]);
}
