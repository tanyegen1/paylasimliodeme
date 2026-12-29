import { t } from "@/lib/i18n";

// Yönetici sayfaları arama motorlarına kapalı, her istekte sunucuda yeniden hesaplanır (önbellek yok).
export const dynamic = "force-dynamic";
export const generateMetadata = () => ({ title: t("admin.title"), robots: { index: false, follow: false } });

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh">{children}</div>;
}
