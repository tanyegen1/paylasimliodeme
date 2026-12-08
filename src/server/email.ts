import "server-only";
import { env } from "./env";
import { log } from "./log";

/**
 * E-posta gönderimi. Tek sağlayıcı: Resend (HTTP API). Biçim, Resend'in resmî Node paketinden doğrulandı:
 * POST https://api.resend.com/emails, "Authorization: Bearer <anahtar>", JSON { from, to, subject, text, html },
 * isteğe bağlı "Idempotency-Key" başlığı. Anahtar yalnızca sunucuda tutulur.
 * EMAIL_TEST_BASE_URL yalnızca testte, aynı makinedeki sahte servis için tanımlanır (yalnızca 127.0.0.1/localhost kabul edilir).
 */
export function emailEnabled(): boolean {
  return env.emailProvider === "resend" && !!env.resendKey && !!env.emailFrom;
}

function baseUrl() {
  const test = process.env.EMAIL_TEST_BASE_URL;
  if (test) {
    try {
      const u = new URL(test);
      if (u.protocol === "http:" && ["127.0.0.1", "localhost"].includes(u.hostname)) return u.origin;
    } catch { /* geçersiz: gerçek adres kullanılır */ }
  }
  return "https://api.resend.com";
}

export type Mail = { to: string; subject: string; text: string; html: string; idempotencyKey?: string };

/** Gönderir; başarısızlıkta false döner (çağıran kullanıcıya "gönderildi" demez). İçerik günlüğe yazılmaz. */
export async function sendEmail(m: Mail): Promise<boolean> {
  if (!emailEnabled()) return false;
  const headers: Record<string, string> = { authorization: `Bearer ${env.resendKey}`, "content-type": "application/json" };
  if (m.idempotencyKey) headers["idempotency-key"] = m.idempotencyKey;
  try {
    const res = await fetch(`${baseUrl()}/emails`, {
      method: "POST", headers, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ from: env.emailFrom, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
    });
    if (res.ok) return true;
    log.error("email_send_failed", new Error(`status ${res.status}`));
    return false;
  } catch (e) {
    log.error("email_send_failed", e);
    return false;
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Sade, metin ağırlıklı e-posta: tek düğme ve aynı bağlantının açık hali (düğme görünmezse). */
export function layout(o: { lang: string; dir: "ltr" | "rtl"; brand: string; heading: string; body: string; button: string; link: string; footer: string }) {
  const text = `${o.heading}\n\n${o.body}\n\n${o.link}\n\n${o.footer}\n\n${o.brand}`;
  const html = `<!doctype html><html lang="${esc(o.lang)}" dir="${o.dir}"><body style="margin:0;background:#f2f4f8;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#101828">
<div style="max-width:520px;margin:0 auto;padding:32px 20px">
<p style="font-size:20px;font-weight:800;margin:0 0 24px">${esc(o.brand)}</p>
<div style="background:#fff;border-radius:16px;padding:24px">
<h1 style="font-size:20px;margin:0 0 12px">${esc(o.heading)}</h1>
<p style="font-size:15px;line-height:1.55;margin:0 0 20px">${esc(o.body)}</p>
<p style="margin:0 0 20px"><a href="${esc(o.link)}" style="display:inline-block;background:#2459E8;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:12px">${esc(o.button)}</a></p>
<p style="font-size:13px;color:#475467;line-height:1.5;margin:0;word-break:break-all">${esc(o.link)}</p>
</div>
<p style="font-size:12px;color:#667085;line-height:1.5;margin:20px 4px 0">${esc(o.footer)}</p>
</div></body></html>`;
  return { text, html };
}
