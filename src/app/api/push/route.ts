import { NextResponse } from "next/server";
import { getUser, sessionToken } from "@/server/session";
import { refresh, replace, sendTest, subscribe, unsubscribe } from "@/server/push";
import { rateLimit } from "@/server/ratelimit";
import { AppError } from "@/server/errors";
import { log } from "@/server/log";
import { getLocale, t, tDyn } from "@/lib/i18n";
import "@/server/locale";

/**
 * Bu cihazın telefon bildirimi kaydı. Yalnızca oturum açmış kullanıcı, yalnızca kendi cihazı için.
 * JSON zorunlu: başka bir siteden düz form ile istek atılamaz (oturum çerezi de SameSite=Lax).
 */
export async function POST(req: Request) {
  try {
    if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) throw new AppError("invalid_input", 415);
    const user = await getUser();
    if (!user) throw new AppError("auth_required", 401);
    rateLimit(`push:${user.id}`, 60, 3600);
    const body = (await req.json().catch(() => null)) as { action?: string; subscription?: unknown; endpoint?: string; oldEndpoint?: string } | null;
    const token = await sessionToken();
    switch (body?.action) {
      case "subscribe": return NextResponse.json(await subscribe(user.id, token, body.subscription, getLocale()));
      case "refresh": return NextResponse.json(await refresh(user.id, token, body.subscription, getLocale()));
      case "replace": return NextResponse.json(await replace(user.id, token, String(body.oldEndpoint ?? ""), body.subscription, getLocale()));
      case "unsubscribe": return NextResponse.json(await unsubscribe(user.id, String(body.endpoint ?? "")));
      case "test":
        rateLimit(`push-test:${user.id}`, 5, 600);
        await sendTest(user.id);
        return NextResponse.json({ ok: true });
      default: throw new AppError("invalid_input");
    }
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: tDyn(`errors.${e.code}`, t("errors.generic")), code: e.code }, { status: e.status });
    log.error("push_route_failed", e);
    return NextResponse.json({ error: t("errors.generic") }, { status: 500 });
  }
}
