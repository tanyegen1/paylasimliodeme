import type { MetadataRoute } from "next";
import { brand } from "@/config/brand";
import { getLocale, t } from "@/lib/i18n";
import "@/server/locale";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: brand.name, short_name: brand.name, description: t("meta.description"), lang: getLocale(),
    start_url: "/", display: "standalone", background_color: "#F2F5FA", theme_color: brand.themeColor,
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
