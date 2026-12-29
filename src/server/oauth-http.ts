import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "./env";
import { AppError } from "./errors";

/**
 * Google/Apple giriş rotaları için ortak yardımcılar.
 * Bağlama çerezi (pz_oauth): yalnızca /auth altında, JavaScript'e kapalı, 10 dk. Apple dönüşü siteler arası POST olduğundan
 * SameSite=None + Secure gerekir (tarayıcılar localhost'ta da Secure çerezi kabul eder).
 */
export const OAUTH_COOKIE = "pz_oauth";
export const oauthCookie = (value: string, maxAge: number) =>
  ({ name: OAUTH_COOKIE, value, httpOnly: true, secure: true, sameSite: "none" as const, path: "/auth", maxAge });

export function redirectTo(path: string, status: 302 | 303 = 303) {
  return NextResponse.redirect(new URL(path, env.appUrl), status);
}

/** Hata kodunu kullanıcıya gösterilecek bilinen kodlardan birine indirger (adres çubuğuna serbest metin konmaz). */
const SHOWN = new Set(["oauth_failed", "oauth_cancelled", "oauth_expired", "oauth_email_exists", "oauth_linked_other", "oauth_already_linked", "rate_limited"]);
export function errorCode(e: unknown): string {
  const c = e instanceof AppError ? e.code : "oauth_failed";
  return SHOWN.has(c) ? c : "oauth_failed";
}

export function clientIpFrom(req: NextRequest) {
  return (req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "local").trim();
}
