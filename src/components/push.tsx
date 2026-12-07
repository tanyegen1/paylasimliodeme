"use client";

import { useCallback, useEffect, useState } from "react";
import { BellRing, Check } from "lucide-react";
import { Notice } from "@/components/ui";
import { t } from "@/lib/i18n";

/**
 * Telefon bildirimi (Web Push). İzin yalnızca kullanıcı düğmeye bastığında istenir.
 * iPhone'da bildirim yalnızca ana ekrana eklenmiş uygulamada çalışır (iOS 16.4+); Safari sekmesinde nasıl ekleneceği anlatılır.
 */
type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function platform(): "ok" | "unsupported" | "ios-install" {
  const nav = navigator as Navigator & { standalone?: boolean };
  const ios = /iP(hone|ad|od)/.test(nav.userAgent) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
  if (!("serviceWorker" in nav) || !("PushManager" in window) || !("Notification" in window)) return ios && !standalone ? "ios-install" : "unsupported";
  return "ok";
}
const b64u = (s: string) => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
function sameKey(sub: PushSubscription, key: Uint8Array) {
  const k = sub.options?.applicationServerKey;
  if (!k) return false;
  const a = new Uint8Array(k);
  return a.length === key.length && a.every((v, i) => v === key[i]);
}
async function registration(): Promise<ServiceWorkerRegistration> {
  if (!(await navigator.serviceWorker.getRegistration())) await navigator.serviceWorker.register("/sw.js");
  return Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, no) => setTimeout(() => no(new Error("sw")), 10_000))]);
}
// Sunucu kaydı sekme oturumu boyunca hatırlanır: her sayfa açılışında sunucuya sorulmaz.
const REG = "pz_push_reg";
const remember = (endpoint: string, on: boolean) => { try { sessionStorage.setItem(REG, JSON.stringify({ endpoint, on })); } catch { /* özel pencere */ } };
const recall = (endpoint: string): boolean | null => {
  try { const v = JSON.parse(sessionStorage.getItem(REG) ?? "null"); return v?.endpoint === endpoint ? !!v.on : null; } catch { return null; }
};

async function api(body: object): Promise<{ registered?: boolean }> {
  const r = await fetch("/api/push", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || t("push.failed"));
  return j;
}

function usePush(publicKey: string) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const p = platform();
      if (p !== "ok") return setState(p);
      if (Notification.permission === "denied") return setState("denied");
      try {
        const sub = await (await registration()).pushManager.getSubscription();
        if (!sub || !sameKey(sub, b64u(publicKey))) return live && setState("off");
        const known = recall(sub.endpoint);
        if (known !== null) return live && setState(known ? "on" : "off");
        // Kayıtlıysa dil ve oturum tazelenir; kayıtlı değilse (ör. çıkış yapıp başka hesapla girildiyse) kendiliğinden kaydedilmez.
        const r = await api({ action: "refresh", subscription: sub.toJSON() });
        remember(sub.endpoint, !!r.registered);
        if (live) setState(r.registered ? "on" : "off");
      } catch {
        if (live) setState("off");
      }
    })();
    return () => { live = false; };
  }, [publicKey]);

  const act = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true); setError(null); setInfo(null);
    try { await fn(); } catch (e) { setError(e instanceof Error && e.message !== "sw" ? e.message : t("push.failed")); } finally { setBusy(false); }
  }, []);

  const enable = () => act(async () => {
    const perm = await Notification.requestPermission();
    if (perm === "denied") return setState("denied");
    if (perm !== "granted") return;
    const reg = await registration();
    const key = b64u(publicKey);
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub, key)) { await sub.unsubscribe(); sub = null; }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await api({ action: "subscribe", subscription: sub.toJSON() });
    remember(sub.endpoint, true);
    setState("on");
  });
  const disable = () => act(async () => {
    const sub = await (await registration()).pushManager.getSubscription();
    if (sub) { await api({ action: "unsubscribe", endpoint: sub.endpoint }); remember(sub.endpoint, false); await sub.unsubscribe().catch(() => {}); }
    setState("off");
  });
  const test = () => act(async () => { await api({ action: "test" }); setInfo(t("push.testSent")); });
  return { state, busy, error, info, enable, disable, test };
}

/** Profil → Bildirimler: bu cihaz için aç/kapat ve deneme bildirimi. */
export function PushSettings({ publicKey }: { publicKey: string }) {
  const p = usePush(publicKey);
  return (
    <div className="mt-3 grid gap-2 border-t border-paper-line pt-3" data-push-state={p.state}>
      <p className="text-sm font-bold">{t("push.title")}</p>
      {p.state === "loading" && <p className="muted text-xs">{t("common.wait")}</p>}
      {p.state === "unsupported" && <p className="muted text-sm">{t("push.unsupported")}</p>}
      {p.state === "ios-install" && <Notice>{t("push.iosInstall")}</Notice>}
      {p.state === "denied" && <p className="muted text-sm">{t("push.denied")}</p>}
      {p.state === "off" && (
        <>
          <p className="muted text-sm">{t("push.lead")}</p>
          <button className="btn-primary" disabled={p.busy} onClick={p.enable}><BellRing aria-hidden className="h-5 w-5" />{p.busy ? t("common.wait") : t("push.enable")}</button>
        </>
      )}
      {p.state === "on" && (
        <>
          <p className="flex items-center gap-2 text-sm font-semibold text-brand-700"><Check aria-hidden className="h-4 w-4" />{t("push.on")}</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-secondary btn-sm" disabled={p.busy} onClick={p.test}>{t("push.test")}</button>
            <button className="btn-ghost btn-sm" disabled={p.busy} onClick={p.disable}>{t("push.disable")}</button>
          </div>
          <p className="muted text-xs">{t("push.lockNote")}</p>
        </>
      )}
      {p.info && <p role="status" className="text-sm font-semibold text-brand-700">{p.info}</p>}
      {p.error && <p role="alert" className="text-sm font-semibold text-warm-700">{p.error}</p>}
    </div>
  );
}

const DISMISS = "pz_push_prompt";
/** Ana sayfa ve Hareketler'de bir kez sorulan kart. "Şimdi değil" denince bu cihazda bir daha gösterilmez. */
export function PushPrompt({ publicKey }: { publicKey: string }) {
  const p = usePush(publicKey);
  const [hidden, setHidden] = useState(true);
  useEffect(() => { try { setHidden(localStorage.getItem(DISMISS) === "1"); } catch { setHidden(false); } }, []);
  const dismiss = () => { setHidden(true); try { localStorage.setItem(DISMISS, "1"); } catch { /* özel pencere */ } };
  if (hidden || !["off", "ios-install"].includes(p.state)) return null;
  if (p.state === "off" && typeof Notification !== "undefined" && Notification.permission !== "default") return null;
  return (
    <section className="card mt-4 grid gap-3" aria-label={t("push.promptTitle")}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700"><BellRing className="h-5 w-5" /></span>
        <div><p className="font-bold">{t("push.promptTitle")}</p><p className="muted text-sm">{p.state === "ios-install" ? t("push.iosInstall") : t("push.promptBody")}</p></div>
      </div>
      <div className="flex flex-wrap gap-2">
        {p.state === "off" && <button className="btn-primary btn-sm" disabled={p.busy} onClick={p.enable}>{p.busy ? t("common.wait") : t("push.enableShort")}</button>}
        <button className="btn-ghost btn-sm" onClick={dismiss}>{p.state === "off" ? t("push.promptLater") : t("push.promptOk")}</button>
      </div>
      {p.error && <p role="alert" className="text-sm font-semibold text-warm-700">{p.error}</p>}
    </section>
  );
}
