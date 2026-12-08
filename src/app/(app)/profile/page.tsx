import Link from "next/link";
import { requireUser } from "@/server/session";
import { getPrefs } from "@/server/auth";
import { emailStatus } from "@/server/account-email";
import { vapidKeys } from "@/server/push";
import { PushSettings } from "@/components/push";
import { userPlan, usage } from "@/server/entitlements";
import { PLANS } from "@/config/plans";
import { Badge, Header, Page } from "@/components/ui";
import { logoutAction } from "@/app/actions";
import { brand } from "@/config/brand";
import { ThemePicker } from "@/components/theme-picker";
import { LanguagePicker } from "@/components/language-picker";
import { t } from "@/lib/i18n";
import { assistantStatus, assistantVisible } from "@/server/assistant";
import { AssistantToggle, DangerZone, EmailVerify, PasswordForm, PrefsForm, ProfileForm, SecureForm } from "./forms";

export const generateMetadata = () => ({ title: t("meta.profile") });

export default async function ProfilePage() {
  const user = await requireUser("/profile");
  const [prefs, plan, used, mail, asst] = await Promise.all([getPrefs(user.id), userPlan(user.id), usage(user.id), emailStatus(user.id), assistantVisible(user.id)]);
  return (
    <Page>
      <Header title={t("profile.title")} />
      {user.is_guest && (
        <section id="secure" className="mb-4 rounded-2xl border border-brand-600/25 bg-brand-50 p-4">
          <h2 className="text-brand-800">{t("profile.secureTitle")}</h2>
          <p className="mt-1 text-sm text-brand-800">{t("profile.secureBody")}</p>
          <SecureForm />
        </section>
      )}
      <section className="card"><h2 className="mb-3">{t("profile.account")}</h2>
        {!user.is_guest && (
          <div className="mb-3 grid gap-2">
            <p className="muted break-all">{user.email}</p>
            {mail.enabled && (mail.verified
              ? <Badge tone="ok">{t("verify.verifiedBadge")}</Badge>
              : <EmailVerify />)}
          </div>
        )}
        <ProfileForm initial={{ name: user.display_name, iban: user.iban ?? "", ibanHolder: user.iban_holder ?? "", marketing: user.marketing_opt_in }} />
      </section>
      <section className="card mt-4"><h2 className="mb-1">{t("theme.title")}</h2><p className="muted mb-4">{t("theme.lead")}</p><ThemePicker /></section>
      <section className="card mt-4"><h2 className="mb-1">{t("language.title")}</h2><p className="muted mb-4">{t("language.lead")}</p><LanguagePicker /><p className="muted mt-3 text-xs">{t("language.note")}</p></section>
      <section className="card mt-4"><h2 className="mb-1">{t("profile.notifications")}</h2><p className="muted mb-3">{t("profile.notificationsBody")}</p><PrefsForm initial={prefs} /><PushSettings publicKey={vapidKeys().publicKey} /></section>
      {assistantStatus() !== "none" && (
        <section className="card mt-4" aria-labelledby="asst-pref"><h2 id="asst-pref" className="mb-1">{t("assistant.profileTitle")}</h2><p className="muted mb-2">{t("assistant.profileBody")}</p><AssistantToggle visible={asst} /></section>
      )}
      <section className="card mt-4">
        <div className="row"><h2>{t("premium.title")}</h2><Badge tone={plan === "premium" ? "ok" : "neutral"}>{plan === "premium" ? t("premium.active") : t("premium.free")}</Badge></div>
        <p className="muted mt-1">{t("profile.usage", { ocr: used.ocr ?? 0, ocrMax: PLANS[plan].ocrScansPerMonth, nl: used.nl ?? 0, nlMax: PLANS[plan].nlDraftsPerMonth })}</p>
        <Link href="/premium" className="btn-secondary btn-sm mt-3">{t("premium.learn")}</Link>
      </section>
      {!user.is_guest && <section className="card mt-4"><h2 className="mb-3">{t("profile.security")}</h2><PasswordForm /></section>}
      <section className="card mt-4"><h2 className="mb-1">{t("profile.data")}</h2><p className="muted mb-3">{t("profile.dataBody")}</p>
        <a href="/api/account-export" className="btn-secondary btn-sm">{t("profile.export")}</a>
        <DangerZone />
      </section>
      <form action={logoutAction} className="mt-4"><button className="btn-secondary w-full">{t("profile.logout")}</button></form>
      {user.is_guest && <p className="muted mt-2 text-xs">{t("profile.logoutGuestWarn")}</p>}
      <p className="muted mt-6 flex flex-wrap gap-3 text-xs"><Link className="underline" href="/legal/privacy">{t("legal.privacy")}</Link><Link className="underline" href="/legal/terms">{t("legal.terms")}</Link><Link className="underline" href="/legal/kvkk">{t("legal.kvkk")}</Link><span>{brand.name}</span></p>
    </Page>
  );
}
