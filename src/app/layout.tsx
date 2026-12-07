import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import { brand } from "@/config/brand";
import { DEFAULT_THEME, THEME_COOKIE, isThemeId, themeChrome, themeCss } from "@/config/themes";
import { env } from "@/server/env";
import { getLocale, isRtl, t } from "@/lib/i18n";
import "@/server/locale";

const OG_LOCALE = { tr: "tr_TR", en: "en_GB", de: "de_DE", es: "es_ES", ru: "ru_RU", ar: "ar_AE" } as const;

export function generateMetadata(): Metadata {
  const locale = getLocale();
  const title = `${brand.name} · ${t("meta.tagline")}`, description = t("meta.description");
  return {
    // Paylaşım önizlemeleri (WhatsApp vb.) için mutlak adres: APP_URL, ör. https://paydatr.com
    metadataBase: new URL(env.appUrl),
    openGraph: {
      type: "website", locale: OG_LOCALE[locale], alternateLocale: Object.values(OG_LOCALE).filter((l) => l !== OG_LOCALE[locale]), siteName: brand.name, title, description,
      images: [{ url: "/brand/og.png", width: 1200, height: 630, alt: brand.name }],
    },
    twitter: { card: "summary_large_image", title, description, images: ["/brand/og.png"] },
    title: { default: title, template: `%s · ${brand.name}` },
    description,
    manifest: "/manifest.webmanifest",
    appleWebApp: { capable: true, title: brand.name, statusBarStyle: "default" },
    icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/apple-touch-icon.png" },
  };
}

async function currentTheme() {
  const v = (await cookies()).get(THEME_COOKIE)?.value;
  return isThemeId(v) ? v : DEFAULT_THEME;
}
export async function generateViewport(): Promise<Viewport> {
  return { themeColor: themeChrome(await currentTheme()), width: "device-width", initialScale: 1, viewportFit: "cover" };
}

const CSS = themeCss();

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Tema sunucuda çerezden okunur: sayfa ilk açılışta doğru renkte gelir, renk "yanıp sönmez".
  const theme = await currentTheme();
  return (
    <html lang={getLocale()} dir={isRtl(getLocale()) ? "rtl" : "ltr"} data-theme={theme}>
      <head>
        <style id="pz-themes" dangerouslySetInnerHTML={{ __html: CSS }} />
      </head>
      <body className="font-sans">
        {children}
        <script dangerouslySetInnerHTML={{ __html: `if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}))}` }} />
      </body>
    </html>
  );
}
