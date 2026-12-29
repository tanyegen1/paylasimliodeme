import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSession, destroySession, getUserBySessionToken, type User } from "./auth";
import { env } from "./env";

export const COOKIE = "pz_s";
/** Oturum çerezinin ayarları (rota işleyicilerinde yanıtın üzerine yazmak için). */
export const sessionCookieOptions = (expires: Date) => ({ httpOnly: true, sameSite: "lax" as const, secure: env.isProd, path: "/", expires });

export const getUser = cache(async (): Promise<User | null> => {
  return getUserBySessionToken((await cookies()).get(COOKIE)?.value);
});
export async function requireUser(next?: string): Promise<User> {
  const u = await getUser();
  if (!u) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  return u;
}
export async function startSession(userId: string) {
  const s = await createSession(userId);
  (await cookies()).set(COOKIE, s.token, { httpOnly: true, sameSite: "lax", secure: env.isProd, path: "/", expires: s.expires });
}
/** İkinci adım bekleyen giriş: kısa ömürlü çerez (yalnızca belirteç; özeti veritabanında). */
export const TWOFA_COOKIE = "pz_2fa";
export const twoFactorCookieOptions = () => ({ httpOnly: true, sameSite: "lax" as const, secure: env.isProd, path: "/", maxAge: 600 });
export async function setTwoFactorCookie(token: string) {
  (await cookies()).set(TWOFA_COOKIE, token, twoFactorCookieOptions());
}
export async function twoFactorToken() {
  return (await cookies()).get(TWOFA_COOKIE)?.value;
}
export async function clearTwoFactorCookie() {
  (await cookies()).delete(TWOFA_COOKIE);
}
export async function endSession() {
  const jar = await cookies();
  const tok = jar.get(COOKIE)?.value;
  if (tok) await destroySession(tok);
  jar.delete(COOKIE);
}
export async function sessionToken() {
  return (await cookies()).get(COOKIE)?.value ?? "";
}
export async function clientIp() {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim();
}
/** Yalnızca site içi yollara yönlendir (açık yönlendirme engeli). */
export function safeNext(next: unknown, fallback = "/"): string {
  return typeof next === "string" && /^\/(?!\/)[\w\-./?=&%]*$/.test(next) ? next : fallback;
}
