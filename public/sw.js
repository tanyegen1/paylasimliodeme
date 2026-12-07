// Asgari service worker: uygulamanın ana ekrana eklenebilmesi, çevrimdışıyken sade bir uyarı ve telefon bildirimleri için.
// Finansal veriler ÖNBELLEĞE ALINMAZ; her istek ağa gider.
const OFFLINE = "/offline.html";
self.addEventListener("install", (e) => { e.waitUntil(caches.open("pz-v1").then((c) => c.add(OFFLINE))); self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
});

// Telefon bildirimi: içerik sunucuda kullanıcının dilinde hazırlanır, uçtan uca şifreli gelir.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = {}; }
  const url = typeof d.url === "string" && d.url.startsWith("/") && !d.url.startsWith("//") ? d.url : "/activity";
  e.waitUntil(self.registration.showNotification(d.title || "", {
    body: d.body || "", tag: d.tag || undefined, icon: "/icon-192.png", badge: "/icon-192.png", lang: d.lang || undefined, data: { url },
  }));
});

// Bildirime dokununca: uygulama açıksa o pencereye geçilir, değilse yeni pencere açılır. Yalnızca site içi adres.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/activity", self.location.origin).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin && "focus" in c) {
        await c.focus();
        if ("navigate" in c) await c.navigate(url).catch(() => {});
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});

// Tarayıcı aboneliği yenilerse sunucudaki kayıt da güncellenir. Eski adres bu hesapta kayıtlı değilse yeni kayıt açılmaz.
self.addEventListener("pushsubscriptionchange", (e) => {
  e.waitUntil((async () => {
    const key = e.oldSubscription && e.oldSubscription.options && e.oldSubscription.options.applicationServerKey;
    const sub = e.newSubscription || (key ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : null);
    if (!sub) return;
    if (!e.oldSubscription) return;
    await fetch("/api/push", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "replace", oldEndpoint: e.oldSubscription.endpoint, subscription: sub.toJSON() }) }).catch(() => {});
  })());
});
