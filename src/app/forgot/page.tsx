import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { LanguageButton } from "@/components/language-picker";
import { Notice } from "@/components/ui";
import { emailEnabled } from "@/server/email";
import { RESET_MINUTES } from "@/server/account-email";
import { t } from "@/lib/i18n";
import { ForgotForm } from "./form";

export const generateMetadata = () => ({ title: t("forgot.title"), robots: { index: false } });

export default function ForgotPage() {
  return (
    <main className="rise mx-auto max-w-xl px-5 pb-16 pt-8">
      <div className="row"><Wordmark /><LanguageButton /></div>
      <h1 className="mt-8">{t("forgot.title")}</h1>
      {emailEnabled() ? (
        <>
          <p className="muted mt-1">{t("forgot.lead")}</p>
          <ForgotForm minutes={RESET_MINUTES} />
        </>
      ) : <div className="mt-5"><Notice tone="warn">{t("forgot.unavailable")}</Notice></div>}
      <Link href="/login" className="btn-ghost mt-6">{t("forgot.back")}</Link>
    </main>
  );
}
