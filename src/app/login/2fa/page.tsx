import { redirect } from "next/navigation";
import { Wordmark } from "@/components/wordmark";
import { LanguageButton } from "@/components/language-picker";
import { ThemeButton } from "@/components/theme-picker";
import { getUser, twoFactorToken } from "@/server/session";
import { challengeInfo } from "@/server/twofactor";
import { t } from "@/lib/i18n";
import { TwoFactorForm } from "./form";

export const dynamic = "force-dynamic";
export const generateMetadata = () => ({ title: t("twofa.loginTitle") });

/** Parola (ya da Google/Apple) doğru; doğrulama uygulamasındaki kod ya da kurtarma kodu bekleniyor. */
export default async function TwoFactorPage() {
  if (await getUser()) redirect("/");
  if (!(await challengeInfo(await twoFactorToken()))) redirect("/login");
  return (
    <main className="rise mx-auto max-w-xl px-5 pb-16 pt-8">
      <div className="row"><Wordmark /><div className="flex gap-2"><LanguageButton /><ThemeButton /></div></div>
      <div className="mt-8">
        <h1>{t("twofa.loginTitle")}</h1>
        <p className="muted mt-1">{t("twofa.loginLead")}</p>
        <TwoFactorForm />
      </div>
    </main>
  );
}
