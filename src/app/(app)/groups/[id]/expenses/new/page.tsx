import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, MessageSquareText, ReceiptText, Repeat } from "lucide-react";
import { requireUser } from "@/server/session";
import { getGroupContext } from "@/server/groups";
import { env } from "@/server/env";
import { ExpenseForm } from "@/components/expense-form";
import { Header, Page } from "@/components/ui";
import { todayISO } from "@/lib/format";
import { t } from "@/lib/i18n";

export const generateMetadata = () => ({ title: t("meta.add") });

export default async function NewExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/groups/${id}/expenses/new`);
  const ctx = await getGroupContext(id, user.id).catch(() => notFound());
  return (
    <Page>
      <Header title={t("expense.newTitle")} back={`/groups/${id}`} subtitle={ctx.group.name} />
      <div className="mb-5 grid grid-cols-2 gap-2">
        <Link href={`/groups/${id}/quick`} className="btn-secondary btn-sm"><MessageSquareText aria-hidden className="h-4 w-4" />{t("group.quickAdd")}</Link>
        <Link href={`/groups/${id}/receipts/new`} className="btn-secondary btn-sm"><ReceiptText aria-hidden className="h-4 w-4" />{t("group.shareReceipt")}</Link>
      </div>
      <Link href={`/groups/${id}/recurring`} className="card mb-5 flex items-center gap-3 p-3 text-sm">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700"><Repeat aria-hidden className="h-5 w-5" /></span>
        <span className="min-w-0 flex-1"><b className="block">{t("recurring.cta")}</b><span className="muted">{t("recurring.ctaBody")}</span></span>
        <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-ink-faint rtl:-scale-x-100" />
      </Link>
      <ExpenseForm groupId={id} groupType={ctx.group.type} groupCurrency={ctx.group.currency} meId={ctx.me.id} today={todayISO(user.timezone)} fxEnabled={env.fxProvider !== "manual"} requireAttachment={ctx.group.require_attachment}
        members={ctx.members.filter((m) => m.status === "active").map((m) => ({ id: m.id, name: m.display_name }))} />
    </Page>
  );
}
