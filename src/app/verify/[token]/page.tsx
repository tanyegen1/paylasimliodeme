import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { LanguageButton } from "@/components/language-picker";
import { verifyTokenInfo } from "@/server/account-email";
import { t } from "@/lib/i18n";
import { VerifyButton } from "./form";

export const generateMetadata = () => ({ title: t("verify.title"), robots: { index: false } });

/** Doğrulama bir düğmeyle yapılır: e-posta güvenlik tarayıcılarının bağlantıyı önceden açması adresi doğrulamaz. */
export default async function VerifyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const info = await verifyTokenInfo(token);
  return (
    <main className="rise mx-auto max-w-xl px-5 pb-16 pt-8">
      <div className="row"><Wordmark href={null} /><LanguageButton /></div>
      <div className="card mt-8 grid gap-3 text-center">
        {info ? (
          <>
            <p aria-hidden className="text-4xl">✉️</p>
            <h1 className="text-xl">{t("verify.title")}</h1>
            <p className="muted break-all">{info.email}</p>
            <VerifyButton token={token} />
          </>
        ) : (
          <>
            <p aria-hidden className="text-4xl">🔗</p>
            <h1 className="text-xl">{t("verify.invalidTitle")}</h1>
            <p className="muted">{t("verify.invalidBody")}</p>
            <Link href="/profile" className="btn-secondary">{t("verify.toProfile")}</Link>
          </>
        )}
      </div>
    </main>
  );
}
