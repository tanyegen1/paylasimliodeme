import { NextResponse } from "next/server";
import { getUser } from "@/server/session";
import { saveAttachment, writeAttachment } from "@/server/storage";
import { groupForProofUpload } from "@/server/payments";
import { clientIp } from "@/server/geo";
import { rateLimit } from "@/server/ratelimit";
import { AppError } from "@/server/errors";
import { log } from "@/server/log";
import { t, tDyn } from "@/lib/i18n";
import "@/server/locale";

export async function POST(req: Request) {
  try {
    const user = await getUser();
    rateLimit(user ? `upload:${user.id}` : `upload-anon:${clientIp(req.headers) ?? "local"}`, 30, 3600);
    if (Number(req.headers.get("content-length") ?? 0) > 9 * 1024 * 1024) throw new AppError("file_too_large", 413);
    const form = await req.formData();
    const file = form.get("file");
    const kind = String(form.get("kind") ?? "receipt");
    if (!(file instanceof File) || !["receipt", "document", "proof"].includes(kind)) throw new AppError("invalid_input");
    const payToken = form.get("payToken");
    let saved;
    if (typeof payToken === "string" && payToken) {
      // Ödeme bağlantısıyla gelen (hesabı olmayabilen) kişi yalnızca o talebin grubuna yalnızca dekont yükleyebilir.
      if (kind !== "proof") throw new AppError("invalid_input");
      rateLimit(`upload-proof:${clientIp(req.headers) ?? "local"}`, 10, 600);
      const groupId = await groupForProofUpload(payToken);
      saved = await writeAttachment(groupId, user?.id ?? null, "proof", Buffer.from(await file.arrayBuffer()));
    } else {
      if (!user) throw new AppError("auth_required", 401);
      saved = await saveAttachment(String(form.get("groupId") ?? ""), user.id, kind as "receipt", Buffer.from(await file.arrayBuffer()));
    }
    return NextResponse.json(saved);
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: tDyn(`errors.${e.code}`, t("export.uploadFailed")) }, { status: e.status });
    log.error("upload_failed", e);
    return NextResponse.json({ error: t("export.uploadFailed") }, { status: 500 });
  }
}
