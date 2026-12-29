import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { ThemeButton } from "@/components/theme-picker";
import { LanguageButton } from "@/components/language-picker";
import { redirect } from "next/navigation";
import { getUser, safeNext } from "@/server/session";
import { emailEnabled } from "@/server/email";
import { enabledProviders } from "@/server/oauth";
import { oauthErrorKey } from "@/lib/oauth-errors";
import { env } from "@/server/env";
import { q } from "@/server/db";
import { brand } from "@/config/brand";
import { t } from "@/lib/i18n";
import { AuthForms } from "./forms";

export const generateMetadata = () => ({ title: t("meta.login") });

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; mode?: string; oauth_error?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  if (await getUser()) redirect(next);
  return (
    <main className="rise mx-auto max-w-xl px-5 pb-16 pt-8">
      <div className="row"><Wordmark /><div className="flex gap-2"><LanguageButton /><ThemeButton /></div></div>
      <AuthForms next={next} initial={sp.mode === "start" ? "start" : sp.mode === "register" ? "register" : "login"} canReset={emailEnabled()} providers={enabledProviders()} oauthError={oauthErrorKey(sp.oauth_error)} />
      <p className="muted mt-8 text-xs">{t("auth.legalNote")} <Link className="underline" href="/legal/terms">{t("legal.terms")}</Link> · <Link className="underline" href="/legal/privacy">{t("legal.privacy")}</Link> · <Link className="underline" href="/legal/kvkk">{t("legal.kvkk")}</Link></p>
    </main>
  );
}
