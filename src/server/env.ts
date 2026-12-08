import "server-only";

const e = process.env;
export const env = {
  databaseUrl: e.DATABASE_URL ?? "postgres://paydatr:paydatr@localhost:5432/paydatr_dev",
  // RENDER_EXTERNAL_URL: Render.com hizmetin herkese açık adresini kendisi verir.
  appUrl: (e.APP_URL ?? e.RENDER_EXTERNAL_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  appSecret: e.APP_SECRET ?? "",
  cronSecret: e.CRON_SECRET ?? "",
  paymentProvider: (e.PAYMENT_PROVIDER ?? "none") as "none" | "sandbox",
  paymentWebhookSecret: e.PAYMENT_WEBHOOK_SECRET ?? "",
  ocrProvider: (e.OCR_PROVIDER ?? "none") as "none" | "anthropic",
  nlpProvider: (e.NLP_PROVIDER ?? "rules") as "rules" | "anthropic",
  anthropicKey: e.ANTHROPIC_API_KEY ?? "",
  anthropicModel: e.ANTHROPIC_MODEL ?? "",
  assistantProvider: (e.ASSISTANT_PROVIDER ?? "none") as "none" | "anthropic",
  analyticsProvider: (e.ANALYTICS_PROVIDER ?? "db") as "db" | "amplitude" | "none",
  amplitudeKey: e.AMPLITUDE_API_KEY ?? "",
  fxProvider: (e.FX_PROVIDER ?? "manual") as "manual" | "tcmb",
  storageDir: e.STORAGE_DIR ?? "./storage",
  // E-posta (parola sıfırlama, doğrulama). Tanımlı değilse e-posta özellikleri kapalı görünür.
  emailProvider: (e.EMAIL_PROVIDER ?? "none") as "none" | "resend",
  resendKey: e.RESEND_API_KEY ?? "",
  emailFrom: e.EMAIL_FROM ?? "",
  isProd: e.NODE_ENV === "production",
};

export function requireSecret(): string {
  if (env.appSecret.length < 32) {
    if (env.isProd) throw new Error("APP_SECRET en az 32 karakter olmalı");
    return "insecure-dev-secret-do-not-use-in-production-000";
  }
  return env.appSecret;
}
