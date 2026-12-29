import type { NextRequest } from "next/server";
import { getUser, safeNext } from "@/server/session";
import { isProvider, oauthEnabled, startOAuth } from "@/server/oauth";
import { clientIpFrom, errorCode, oauthCookie, redirectTo } from "@/server/oauth-http";
import { rateLimit } from "@/server/ratelimit";
import { log } from "@/server/log";

export const dynamic = "force-dynamic";

/** Google/Apple girişini başlatır: ?mode=login|link&next=/yol */
export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (!isProvider(provider) || !oauthEnabled(provider)) return redirectTo("/login", 302);
  const sp = req.nextUrl.searchParams;
  const mode = sp.get("mode") === "link" ? "link" : "login";
  const user = await getUser();
  const back = mode === "link" ? "/profile" : "/login";
  if (mode === "link" && !user) return redirectTo(`/login?next=${encodeURIComponent("/profile")}`, 302);
  if (mode === "login" && user) return redirectTo(safeNext(sp.get("next")), 302);
  try {
    rateLimit("oauth:" + clientIpFrom(req), 30, 600);
    const next = mode === "link" ? "/profile" : safeNext(sp.get("next"));
    const { url, binding } = await startOAuth({ provider, mode, next, userId: user?.id ?? null });
    const res = redirectTo(url, 302);
    res.headers.set("location", url); // sağlayıcının mutlak adresi
    res.cookies.set(oauthCookie(binding, 600));
    res.headers.set("cache-control", "no-store");
    res.headers.set("referrer-policy", "no-referrer");
    return res;
  } catch (e) {
    log.error("oauth_start_failed", e instanceof Error ? e : new Error(String(e)));
    return redirectTo(`${back}?oauth_error=${errorCode(e)}`, 302);
  }
}
