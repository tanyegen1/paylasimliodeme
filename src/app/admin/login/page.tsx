import { notFound, redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { Wordmark } from "@/components/wordmark";
import { getUser } from "@/server/session";
import { isAdminUser, validAdminSession } from "@/server/admin";
import { adminToken } from "@/server/admin-session";
import { t } from "@/lib/i18n";
import { AdminLoginForm } from "./form";

export default async function AdminLoginPage() {
  const user = await getUser();
  // Yönetici olmayan için bu sayfa yok.
  if (!isAdminUser(user)) notFound();
  if (await validAdminSession(await adminToken(), user)) redirect("/admin");
  return (
    <main className="rise mx-auto max-w-md px-5 pb-16 pt-8">
      <Wordmark href="/" />
      <div className="card mt-8">
        <span aria-hidden className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700"><ShieldCheck className="h-6 w-6" /></span>
        <h1 className="mt-3">{t("admin.loginTitle")}</h1>
        <p className="muted mt-1">{t("admin.loginLead")}</p>
        <p className="mt-3 text-sm">{t("admin.signedInAs", { name: user.display_name })}</p>
        <AdminLoginForm />
      </div>
      <p className="muted mt-4 text-xs">{t("admin.sessionNote")}</p>
    </main>
  );
}
