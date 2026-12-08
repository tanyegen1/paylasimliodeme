import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { LanguageButton } from "@/components/language-picker";
import { resetTokenInfo } from "@/server/account-email";
import { firstName } from "@/lib/format";
import { t } from "@/lib/i18n";
import { ResetForm } from "./form";

export const generateMetadata = () => ({ title: t("reset.title"), robots: { index: false } });

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const info = await resetTokenInfo(token);
  return (
    <main className="rise mx-auto max-w-xl px-5 pb-16 pt-8">
      <div className="row"><Wordmark href={null} /><LanguageButton /></div>
      {info ? (
        <>
          <h1 className="mt-8">{t("reset.title")}</h1>
          <p className="muted mt-1">{t("reset.lead", { name: firstName(info.name) })}</p>
          <ResetForm token={token} />
        </>
      ) : (
        <div className="card mt-8 text-center">
          <p aria-hidden className="text-4xl">🔗</p>
          <h1 className="mt-2 text-xl">{t("reset.invalidTitle")}</h1>
          <p className="muted mt-2">{t("reset.invalidBody")}</p>
          <Link href="/forgot" className="btn-secondary mt-4">{t("reset.again")}</Link>
        </div>
      )}
    </main>
  );
}
