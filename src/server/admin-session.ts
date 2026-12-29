import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getUser } from "./session";
import { env } from "./env";
import { isAdminUser, validAdminSession } from "./admin";
import type { User } from "./auth";

/** Yönetici oturum çerezi: yalnızca /admin altında, JavaScript'e kapalı, başka siteden gelen isteklerde gönderilmez. */
export const ADMIN_COOKIE = "pz_admin";

export async function adminToken() {
  return (await cookies()).get(ADMIN_COOKIE)?.value;
}
export async function setAdminCookie(token: string, expires: Date) {
  (await cookies()).set(ADMIN_COOKIE, token, { httpOnly: true, sameSite: "strict", secure: env.isProd, path: "/admin", expires });
}
export async function clearAdminCookie() {
  (await cookies()).set(ADMIN_COOKIE, "", { httpOnly: true, sameSite: "strict", secure: env.isProd, path: "/admin", maxAge: 0 });
}

/** Yönetici değilse sayfa hiç yokmuş gibi 404; yönetici ama panel parolasıyla girmemişse giriş sayfasına. */
export async function requireAdmin(): Promise<User> {
  const u = await getUser();
  if (!isAdminUser(u)) notFound();
  if (!(await validAdminSession(await adminToken(), u))) redirect("/admin/login");
  return u;
}
/** Sunucu eylemleri için: yönetici oturumu yoksa null (eylem hata döner). */
export async function adminOrNull(): Promise<User | null> {
  const u = await getUser();
  if (!isAdminUser(u)) return null;
  return (await validAdminSession(await adminToken(), u)) ? u : null;
}
