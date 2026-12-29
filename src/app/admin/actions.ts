"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as admin from "@/server/admin";
import { adminOrNull, adminToken, clearAdminCookie, setAdminCookie } from "@/server/admin-session";
import { clientIp, getUser } from "@/server/session";
import { AppError } from "@/server/errors";
import { log } from "@/server/log";
import { rateLimit } from "@/server/ratelimit";
import { tDyn } from "@/lib/i18n";
import type { Result } from "@/app/actions";

async function run<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, code: e.code, error: tDyn(`errors.${e.code}`, tDyn("errors.generic", "Bir şeyler ters gitti.")) };
    if ((e as { digest?: string })?.digest?.startsWith("NEXT_")) throw e;
    log.error("admin_action_failed", e);
    return { ok: false, code: "generic", error: tDyn("errors.generic", "Bir şeyler ters gitti.") };
  }
}
async function need() {
  const u = await adminOrNull();
  if (!u) throw new AppError("admin_session_expired", 401);
  return u;
}

export async function adminLoginAction(password: string) {
  return run(async () => {
    const ip = await clientIp();
    rateLimit(`admin:${ip}`, 10, 900);
    const s = await admin.adminLogin(await getUser(), password, ip);
    await setAdminCookie(s.token, s.expires);
  });
}
export async function adminLogoutAction() {
  const u = await getUser();
  await admin.adminLogout(await adminToken(), u?.id ?? null);
  await clearAdminCookie();
  redirect("/admin/login");
}
export async function adminAddNoteAction(userId: string, body: string) {
  return run(async () => {
    const a = await need();
    await admin.adminAddNote(a.id, userId, body);
    revalidatePath(`/admin/users/${userId}`);
  });
}
export async function adminDeleteNoteAction(noteId: string, userId: string) {
  return run(async () => {
    const a = await need();
    await admin.adminDeleteNote(a.id, noteId);
    revalidatePath(`/admin/users/${userId}`);
  });
}
