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
import { AssistantToggle, DangerZone, EmailVerify, PasswordForm, PrefsForm, ProfileForm, SecureForm, UnlinkButton } from "./forms";
import { enabledProviders, listIdentities } from "@/server/oauth";
import { q1 } from "@/server/db";
import { oauthErrorKey } from "@/lib/oauth-errors";
import { twoFactorStatus } from "@/server/twofactor";
import { TwoFactorSettings } from "@/components/two-factor-settings";
import { ProviderMark, SocialButton, providerName } from "@/components/social-login";

export const generateMetadata = () => ({ title: t("meta.profile") });

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ oauth_error?: string }> }) {
  const user = await requireUser("/profile");
  const oauthError = oauthErrorKey((await searchParams).oauth_error);
  const providers = enabledProviders();
  const [identities, pw, tf] = await Promise.all([listIdentities(user.id), q1<{ has: boolean }>(`select password_hash is not null as has from users where id=$1`, [user.id]), twoFactorStatus(user.id)]);
  const hasPassword = !!pw?.has;
  const linked = (p: string) => identities.find((i) => i.provider === p);
  const [prefs, plan, used, mail, asst] = await Promise.all([getPrefs(user.id), userPlan(user.id), usage(user.id), emailStatus(user.id), assistantVisible(user.id)]);
  return (
    <Page>
      <Header title={t("profile.title")} />
      {oauthError && <p role="alert" data-testid="oauth-error" className="mb-4 rounded-2xl bg-danger-50 p-3 text-sm font-semibold text-danger-600">{t(`errors.${oauthError}`)}</p>}
      {user.is_guest && (
        <section id="secure" className="mb-4 rounded-2xl border border-brand-600/25 bg-brand-50 p-4">
          <h2 className="text-brand-800">{t("profile.secureTitle")}</h2>
          <p className="mt-1 text-sm text-brand-800">{t("profile.secureBody")}</p>
          {providers.length > 0 && (
            <div className="mt-3 grid gap-2">
              {providers.map((p) => <SocialButton key={p} p={p} href={`/auth/${p}/start?mode=link`} label={t("social.secureWith", { provider: providerName(p) })} />)}
              <p className="text-center text-xs font-semibold text-brand-800">{t("social.or")}</p>
            </div>
          )}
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
      {!user.is_guest && (providers.length > 0 || identities.length > 0) && (
        <section className="card mt-4" aria-labelledby="methods" data-testid="login-methods">
          <h2 id="methods" className="mb-1">{t("social.title")}</h2>
          <p className="muted mb-3">{t("social.lead")}</p>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
            {hasPassword && <li className="row min-h-[44px] text-sm"><span className="font-semibold">{t("social.passwordMethod")}</span><Badge tone="ok">{t("social.linked")}</Badge></li>}
            {(["google", "apple"] as const).filter((p) => providers.includes(p) || linked(p)).map((p) => {
              const l = linked(p);
              return (
                <li key={p} className="row min-h-[44px] min-w-0 gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-3"><ProviderMark p={p} /><span className="min-w-0"><b className="block">{providerName(p)}</b>{l?.email && <span className="muted block truncate text-xs">{l.email}</span>}</span></span>
                  {l
                    ? <span className="flex shrink-0 items-center gap-2"><Badge tone="ok">{t("social.linked")}</Badge><UnlinkButton provider={p} name={providerName(p)} /></span>
                    : <a href={`/auth/${p}/start?mode=link`} className="btn-secondary btn-sm">{t("social.link")}</a>}
                </li>
              );
            })}
          </ul>
          {!hasPassword && <p className="muted mt-3 text-xs">{t("social.noPassword")}</p>}
        </section>
      )}
      {!user.is_guest && <section id="twofa" className="card mt-4 scroll-mt-4"><h2 className="mb-3">{t("profile.security")}</h2><TwoFactorSettings enabled={tf.enabled} recoveryLeft={tf.recoveryLeft} /><hr className="my-5 border-paper-line" /><PasswordForm withPassword={hasPassword} /></section>}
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
