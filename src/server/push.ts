import "server-only";
import { createECDH, hkdfSync } from "node:crypto";
import webpush from "web-push";
import { z } from "zod";
import { pool, q, q1 } from "./db";
import { env, requireSecret } from "./env";
import { AppError } from "./errors";
import { hashToken } from "./tokens";
import { log } from "./log";
import { brand } from "@/config/brand";
import { isLocale, t, type Locale } from "@/lib/i18n";
import { notifHref, notifText } from "@/lib/notif";

/**
 * Telefona anlık bildirim (Web Push, standart tarayıcı özelliği; ücretli servis yok).
 * İçerik uçtan uca şifreli gider: Google/Apple/Mozilla'nın aktarım sunucuları metni okuyamaz.
 * Gönderim anahtarı (VAPID) yalnızca sunucuda; ayrıca tanımlanmadıysa APP_SECRET'tan türetilir.
 */

let keys: { publicKey: string; privateKey: string } | null = null;
export function vapidKeys() {
  if (keys) return keys;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    return keys;
  }
  const secret = requireSecret();
  for (let i = 0; !keys; i++) {
    const priv = Buffer.from(hkdfSync("sha256", secret, "payda-web-push", `vapid-p256-${i}`, 32));
    try {
      const ecdh = createECDH("prime256v1");
      ecdh.setPrivateKey(priv); // eğri dışındaki (çok düşük olasılıklı) değerde hata verir, sonraki denenir
      keys = { publicKey: ecdh.getPublicKey().toString("base64url"), privateKey: priv.toString("base64url") };
    } catch { /* sonraki sayaç */ }
  }
  return keys;
}
const subject = () => (env.appUrl.startsWith("https://") ? env.appUrl : "https://paydatr.com");

/**
 * Sunucu yalnızca bilinen bildirim servislerine istek atar (iç ağa istek attırılmasın).
 * PUSH_TEST_ORIGIN yalnızca uçtan uca testte, aynı makinedeki sahte servis için tanımlanır.
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
export function endpointAllowed(raw: string): boolean {
  try {
    const u = new URL(raw);
    const test = process.env.PUSH_TEST_ORIGIN;
    if (test && u.origin === test && ["127.0.0.1", "localhost"].includes(u.hostname)) return true;
    return u.protocol === "https:" && !u.port && !u.username && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}

const subSchema = z.object({
  endpoint: z.string().max(1000).refine(endpointAllowed, "push_endpoint_invalid"),
  keys: z.object({ p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}={0,2}$/), auth: z.string().regex(/^[A-Za-z0-9_-]{16,32}={0,2}$/) }),
});
function parseSub(raw: unknown) {
  const r = subSchema.safeParse(raw);
  if (!r.success) throw new AppError(r.error.issues[0]?.message === "push_endpoint_invalid" ? "push_endpoint_invalid" : "invalid_input");
  return r.data;
}
async function sessionId(userId: string, token: string) {
  const s = await q1(`select id from sessions where token_hash=$1 and user_id=$2 and expires_at > now()`, [hashToken(token), userId]);
  if (!s) throw new AppError("auth_required", 401);
  return s.id as string;
}

/** Bu cihazı bu oturum için kaydeder. Aynı cihaz başka hesapla kayıtlıysa yeni hesaba geçer. */
export async function subscribe(userId: string, token: string, raw: unknown, locale: Locale) {
  const s = parseSub(raw);
  const sid = await sessionId(userId, token);
  await q(
    `insert into push_subscriptions (user_id, session_id, endpoint, p256dh, auth, locale) values ($1,$2,$3,$4,$5,$6)
     on conflict (endpoint) do update set user_id=excluded.user_id, session_id=excluded.session_id, p256dh=excluded.p256dh, auth=excluded.auth, locale=excluded.locale`,
    [userId, sid, s.endpoint, s.keys.p256dh, s.keys.auth, locale]);
  // Kişi başına en fazla 10 cihaz; eskiler düşer.
  await q(`delete from push_subscriptions where user_id=$1 and id not in (select id from push_subscriptions where user_id=$1 order by created_at desc limit 10)`, [userId]);
  return { registered: true };
}

/** Bu cihaz bu hesap için kayıtlı mı? Kayıtlıysa dil, anahtar ve oturum tazelenir; kayıtlı değilse kendiliğinden kaydedilmez. */
export async function refresh(userId: string, token: string, raw: unknown, locale: Locale) {
  const s = parseSub(raw);
  const sid = await sessionId(userId, token);
  const r = await pool.query(
    `update push_subscriptions set session_id=$3, p256dh=$4, auth=$5, locale=$6 where endpoint=$1 and user_id=$2`,
    [s.endpoint, userId, sid, s.keys.p256dh, s.keys.auth, locale]);
  return { registered: (r.rowCount ?? 0) > 0 };
}

/** Tarayıcı aboneliği yenilediğinde: eski adres bu hesapta kayıtlıysa yenisiyle değiştirilir. */
export async function replace(userId: string, token: string, oldEndpoint: string, raw: unknown, locale: Locale) {
  const s = parseSub(raw);
  const sid = await sessionId(userId, token);
  const r = await pool.query(
    `update push_subscriptions set endpoint=$3, p256dh=$4, auth=$5, locale=$6, session_id=$7 where endpoint=$1 and user_id=$2
       and not exists (select 1 from push_subscriptions x where x.endpoint=$3)`,
    [String(oldEndpoint).slice(0, 1000), userId, s.endpoint, s.keys.p256dh, s.keys.auth, locale, sid]);
  return { registered: (r.rowCount ?? 0) > 0 };
}

export async function unsubscribe(userId: string, endpoint: string) {
  await q(`delete from push_subscriptions where endpoint=$1 and user_id=$2`, [String(endpoint).slice(0, 1000), userId]);
  return { registered: false };
}

type Sub = { id: string; endpoint: string; p256dh: string; auth: string; locale: string };
type Outcome = "ok" | "gone" | "retry";

async function deliver(sub: Sub, payload: object): Promise<Outcome> {
  if (!endpointAllowed(sub.endpoint)) return "gone";
  const k = vapidKeys();
  const det = webpush.generateRequestDetails({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), {
    vapidDetails: { subject: subject(), publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 24 * 3600, contentEncoding: "aes128gcm", urgency: "normal",
  });
  const headers: Record<string, string> = {};
  for (const [h, v] of Object.entries(det.headers)) if (h.toLowerCase() !== "content-length") headers[h] = String(v);
  try {
    const res = await fetch(det.endpoint, { method: "POST", headers, body: det.body ? new Uint8Array(det.body) : undefined, signal: AbortSignal.timeout(10_000) });
    if (res.ok) return "ok";
    // 404/410: abonelik bitmiş. 400/403: anahtar uyuşmuyor ya da abonelik bozuk; yeniden denemek işe yaramaz.
    if ([400, 403, 404, 410, 413].includes(res.status)) return "gone";
    return "retry";
  } catch {
    return "retry";
  }
}

async function sendToUser(userId: string, build: (locale: Locale) => object): Promise<Outcome[]> {
  const subs = await q<Sub>(`select id, endpoint, p256dh, auth, locale from push_subscriptions where user_id=$1`, [userId]);
  return Promise.all(subs.map(async (s) => {
    const r = await deliver(s, build(isLocale(s.locale) ? s.locale : "tr"));
    if (r === "gone") await q(`delete from push_subscriptions where id=$1`, [s.id]);
    if (r === "ok") await q(`update push_subscriptions set last_used_at=now() where id=$1`, [s.id]);
    return r;
  }));
}

/** Kullanıcının kendi isteğiyle, yalnızca kendi cihazlarına deneme bildirimi. Bildirim kutusuna yazılmaz. */
export async function sendTest(userId: string) {
  const out = await sendToUser(userId, (l) => ({ title: brand.name, body: t("push.testBody", undefined, l), url: "/profile", tag: "test", lang: l }));
  if (!out.includes("ok")) throw new AppError(out.length ? "push_send_failed" : "push_not_registered");
}

let timer: NodeJS.Timeout | null = null;
let running = false;
/** Bildirim yazıldıktan kısa süre sonra (işlem tamamlanınca) gönderimi tetikler. Ayrıca her 30 saniyede bir kuyruk taranır. */
export function schedulePushFlush(delayMs = 1000) {
  if (timer) return;
  timer = setTimeout(() => { timer = null; void flushPush().catch((e) => log.error("push_flush_failed", e)); }, delayMs);
  timer.unref?.();
}

/**
 * Kuyruktaki bildirimleri gönderir. Birden fazla sunucu aynı satırı alamaz (skip locked).
 * Hatırlatmalar gece gönderilmez: kullanıcının saat diliminde 09:00–21:00 arasında gider, öncesinde bekler.
 */
export async function flushPush(): Promise<number> {
  if (running) { schedulePushFlush(2000); return 0; }
  running = true;
  let sent = 0;
  const seen: string[] = []; // bu turda denenen satır tekrar alınmaz; yeniden deneme bir sonraki tura kalır
  try {
    for (;;) {
      const rows = await q<{ id: string; user_id: string; group_id: string | null; type: string; data: Record<string, unknown>; push_attempts: number; group_name: string | null }>(
        `update notifications n set push_status='sending', push_attempts=n.push_attempts+1
         where n.id in (
           select x.id from notifications x join users u on u.id=x.user_id
           where x.push_status='pending' and x.created_at > now() - interval '1 day' and not (x.id = any($1::uuid[]))
             and (x.type <> 'reminder' or extract(hour from now() at time zone coalesce(nullif(u.timezone, ''), 'Europe/Istanbul')) between 9 and 20)
           order by x.created_at limit 50 for update of x skip locked)
         returning n.id, n.user_id, n.group_id, n.type, n.data, n.push_attempts, (select name from groups g where g.id=n.group_id) as group_name`, [seen]);
      if (!rows.length) break;
      for (const n of rows) {
        seen.push(n.id);
        const out = await sendToUser(n.user_id, (l) => ({ title: n.group_name ?? brand.name, body: notifText(n, l), url: notifHref(n), tag: n.id, lang: l }));
        const status = out.includes("ok") ? "sent" : out.includes("retry") && n.push_attempts < 3 ? "pending" : "failed";
        if (status === "sent") sent++;
        await q(`update notifications set push_status=$2 where id=$1`, [n.id, status]);
      }
      if (rows.length < 50) break;
    }
  } finally {
    running = false;
  }
  return sent;
}

/** Yarıda kalan gönderimler (sunucu yeniden başladıysa) bir saat sonra kapatılır. */
export async function cleanupPush() {
  await q(`update notifications set push_status='failed' where push_status='sending' and created_at < now() - interval '1 hour'`);
}
