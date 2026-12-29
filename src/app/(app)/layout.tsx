import { requireUser } from "@/server/session";
import { unreadCount } from "@/server/activity";
import { BottomNav } from "@/components/nav";
import { Assistant } from "@/components/assistant";
import { assistantVisible } from "@/server/assistant";
import { Suspense } from "react";
import { Toast } from "@/components/toast";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <>
      {children}
      <Suspense fallback={null}><Toast /></Suspense>
      <BottomNav unread={await unreadCount(user.id)} addHref="/add" />
      {(await assistantVisible(user.id)) && <Assistant />}
    </>
  );
}
