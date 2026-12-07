/**
 * Sunucu açılırken bir kez çalışır (Next.js instrumentation).
 * RUN_JOBS=true ise zamanlanmış işler (tekrarlayan giderler, hatırlatmalar, süresi dolan talepler)
 * uygulamanın içinde saatte bir çalışır. Ücretli Render sunucusu uyumadığı için ayrı bir cron hizmeti gerekmez.
 * İşler tekrar çalıştırılmaya dayanıklıdır (aynı dönem iki kez üretilmez). Tek sunucu örneği varsayılır;
 * birden fazla örnekte de veritabanı kilitleri çift kaydı önler.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // İstek dilini çözen işlev her sunucu kodundan önce kaydedilir (bkz. server/locale.ts).
  await import("./server/locale");
  // Telefon bildirimi kuyruğu: bildirim yazılınca hemen gönderilir; bu tarama kaçanları ve sabahı bekleyen hatırlatmaları yakalar.
  const g0 = globalThis as unknown as { __paydaPush?: boolean };
  if (!g0.__paydaPush) {
    g0.__paydaPush = true;
    setInterval(async () => {
      try { const { flushPush } = await import("./server/push"); await flushPush(); }
      catch (e) { console.error(JSON.stringify({ level: "error", msg: "push_flush_failed", error: e instanceof Error ? e.message : String(e) })); }
    }, 30_000).unref?.();
  }
  if (process.env.RUN_JOBS !== "true") return;
  const g = globalThis as unknown as { __paydaJobs?: boolean };
  if (g.__paydaJobs) return;
  g.__paydaJobs = true;

  const tick = async () => {
    try {
      const { runJobs } = await import("./server/jobs");
      const r = await runJobs();
      console.log(JSON.stringify({ level: "info", msg: "jobs_ran", data: r }));
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "jobs_failed", error: e instanceof Error ? e.message : String(e) }));
    }
  };
  setTimeout(tick, 60_000).unref?.();
  setInterval(tick, 60 * 60_000).unref?.();
}
