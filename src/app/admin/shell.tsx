import Link from "next/link";
import { LogOut, ShieldCheck } from "lucide-react";
import { Wordmark } from "@/components/wordmark";
import { adminLogoutAction } from "./actions";
import { t } from "@/lib/i18n";

/** Yönetici sayfalarının ortak üst kısmı: logo, panel adı, giriş yapan hesap, çıkış. */
export function AdminShell({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <main className="rise mx-auto w-full max-w-6xl px-4 pb-16 pt-5">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Wordmark href="/" height={26} />
          <Link href="/admin" className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-sm font-bold text-brand-800">
            <ShieldCheck aria-hidden className="h-4 w-4" />{t("admin.title")}
          </Link>
        </div>
        <div className="flex items-center gap-3">
          <span className="muted">{t("admin.signedInAs", { name })}</span>
          <form action={adminLogoutAction}>
            <button className="btn-secondary btn-sm"><LogOut aria-hidden className="h-4 w-4 rtl:-scale-x-100" />{t("admin.logout")}</button>
          </form>
        </div>
      </header>
      {children}
      <p className="muted mt-10 text-xs">{t("admin.privacyNote")} {t("admin.sessionNote")}</p>
    </main>
  );
}
