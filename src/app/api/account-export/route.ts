import { getUser } from "@/server/session";
import { exportUserData } from "@/server/auth";
import { rateLimit } from "@/server/ratelimit";
import { t } from "@/lib/i18n";
import "@/server/locale";

export async function GET() {
  const user = await getUser();
  if (!user) return new Response(t("export.loginRequired"), { status: 401 });
  try { rateLimit(`export:${user.id}`, 5, 3600); } catch { return new Response(t("export.tooMany"), { status: 429 }); }
  return new Response(JSON.stringify(await exportUserData(user.id), null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${t("export.accountFile")}.json"`, "cache-control": "private, no-store" },
  });
}
