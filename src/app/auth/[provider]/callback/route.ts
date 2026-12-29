import type { NextRequest } from "next/server";
import { createSession } from "@/server/auth";
import { COOKIE, TWOFA_COOKIE, getUser, sessionCookieOptions, twoFactorCookieOptions } from "@/server/session";
import { createChallenge, requiresTwoFactor } from "@/server/twofactor";
import { completeOAuth, isProvider, takeState, type Provider } from "@/server/oauth";
import { OAUTH_COOKIE, clientIpFrom, errorCode, oauthCookie, redirectTo } from "@/server/oauth-http";
import { rateLimit } from "@/server/ratelimit";
import { AppError } from "@/server/errors";
import { log } from "@/server/log";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ provider: string }> };

/** Google dönüşü (GET, sorgu dizgisinde). */
export async function GET(req: NextRequest, { params }: Params) {
  const sp = req.nextUrl.searchParams;
  return finish(req, (await params).provider, { code: sp.get("code"), state: sp.get("state"), error: sp.get("error"), appleUser: null }, 302);
}

/** Apple dönüşü (form_post: gövdede). */
export async function POST(req: NextRequest, { params }: Params) {
  const f = await req.formData().catch(() => null);
  const s = (k: string) => { const v = f?.get(k); return typeof v === "string" ? v : null; };
  return finish(req, (await params).provider, { code: s("code"), state: s("state"), error: s("error"), appleUser: s("user") }, 303);
}

async function finish(req: NextRequest, provider: string, i: { code: string | null; state: string | null; error: string | null; appleUser: string | null }, status: 302 | 303) {
  if (!isProvider(provider)) return redirectTo("/login", status);
  const binding = req.cookies.get(OAUTH_COOKIE)?.value ?? null;
  const done = (path: string) => {
    const res = redirectTo(path, status);
    res.cookies.set(oauthCookie("", 0)); // bağlama çerezi tek kullanımlık
    res.headers.set("cache-control", "no-store");
    res.headers.set("referrer-policy", "no-referrer");
    return res;
  };
  let mode: "login" | "link" = "login";
  try {
    rateLimit("oauth:" + clientIpFrom(req), 30, 600);
    const st = await takeState(provider as Provider, i.state, binding);
    if (!st) throw new AppError("oauth_expired");
    mode = st.mode;
    // Bağlama, başlatan oturumla aynı hesapta tamamlanmalı.
    if (st.mode === "link" && (await getUser())?.id !== st.user_id) throw new AppError("oauth_expired");
    const r = await completeOAuth({ provider: provider as Provider, ...i, binding }, st);
    if (r.mode === "link") return done(`/profile?toast=oauth_linked`);
    // İki adımlı doğrulama açıksa Google/Apple girişi de ikinci adımdan geçer.
    if (await requiresTwoFactor(r.userId)) {
      const res = done("/login/2fa");
      res.cookies.set(TWOFA_COOKIE, await createChallenge(r.userId, r.next), twoFactorCookieOptions());
      return res;
    }
    const s = await createSession(r.userId);
    const res = done(r.next);
    res.cookies.set(COOKIE, s.token, sessionCookieOptions(s.expires));
    return res;
  } catch (e) {
    if (!(e instanceof AppError)) log.error("oauth_callback_failed", e instanceof Error ? e : new Error(String(e)));
    const loggedIn = mode === "link" || !!(await getUser().catch(() => null));
    return done(`${loggedIn ? "/profile" : "/login"}?oauth_error=${errorCode(e)}`);
  }
}
