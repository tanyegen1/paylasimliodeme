import { readSignedFile } from "@/server/storage";
import { t } from "@/lib/i18n";
import "@/server/locale";

/** Süreli, imzalı dosya bağlantısı. İmza yalnızca grup üyesi için üretilir. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = new URL(req.url);
  try {
    const f = await readSignedFile(id, Number(u.searchParams.get("exp")), u.searchParams.get("sig") ?? "");
    // PDF indirilir: tarayıcıların PDF görüntüleyicisi "sandbox" güvenlik kuralıyla açılmıyor; görseller sayfada açılır.
    const disposition = f.mime === "application/pdf" ? `attachment; filename="${id.slice(0, 8)}.pdf"` : "inline";
    return new Response(new Uint8Array(f.bytes), { headers: { "content-type": f.mime, "cache-control": "private, no-store", "content-disposition": disposition, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" } });
  } catch {
    return new Response(t("export.linkInvalid"), { status: 404 });
  }
}
