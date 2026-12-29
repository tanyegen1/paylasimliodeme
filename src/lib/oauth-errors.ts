/** Adres çubuğundan gelen ?oauth_error değerini yalnızca bilinen hata anahtarlarına indirger. */
const KEYS = ["oauth_failed", "oauth_cancelled", "oauth_expired", "oauth_email_exists", "oauth_linked_other", "oauth_already_linked", "rate_limited"] as const;
export type OAuthErrorKey = (typeof KEYS)[number];
export function oauthErrorKey(v: unknown): OAuthErrorKey | null {
  return typeof v === "string" && (KEYS as readonly string[]).includes(v) ? (v as OAuthErrorKey) : null;
}
