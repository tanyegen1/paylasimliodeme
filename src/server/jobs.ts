import "server-only";
import { expireRequests } from "./payments";
import { runRecurring } from "./recurring";
import { runReminders } from "./reminders";
import { pool } from "./db";
import { cleanupPush, flushPush } from "./push";
import { cleanupOrphanProofs } from "./storage";
import { cleanupEmailTokens } from "./account-email";

/** Tüm zamanlanmış işler. Tekrar çalıştırılması güvenlidir (idempotent). */
export async function runJobs() {
  await expireRequests();
  const recurring = await runRecurring();
  const reminders = await runReminders();
  await pool.query(`delete from sessions where expires_at < now()`);
  await pool.query(`delete from webhook_events where received_at < now() - interval '90 days'`);
  await cleanupPush();
  await cleanupEmailTokens();
  const proofsRemoved = await cleanupOrphanProofs();
  const pushed = await flushPush();
  return { recurring, reminders, pushed, proofsRemoved };
}
