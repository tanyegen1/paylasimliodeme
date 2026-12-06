/**
 * Canlı ortamda (DEMO_MODE kapalıyken) eski demo verisini kaldırır: is_demo işaretli gruplar ve demo hesapları.
 * Demo hesaplarının parolaları kaynak kodda yazılı olduğu için canlı sitede kalmamalıdır.
 * Gerçek kullanıcılara ve gruplarına dokunmaz. Her yayından önce çalışır; tekrar çalışması güvenlidir.
 */
import { loadEnv } from "./_env";
loadEnv();

void (async () => {
  if (process.env.DEMO_MODE === "true") {
    console.log("DEMO_MODE açık: demo verisi korunuyor.");
    return;
  }
  const { pool } = await import("../src/server/db");
  const client = await pool.connect();
  try {
    await client.query("begin");
    const ids = (await client.query(`select id from groups where is_demo`)).rows.map((r) => r.id as string);
    // Bağımlılık sırasıyla: önce üyelere bağlı kayıtlar, sonra grubun kendisi (üyeler ve diğerleri zincirle gider).
    for (const table of ["payments", "manual_payment_reports", "payment_requests", "expenses", "receipts", "recurring_rules"]) {
      await client.query(`delete from ${table} where group_id = any($1)`, [ids]);
    }
    const groups = await client.query(`delete from groups where id = any($1) returning id`, [ids]);
    const users = await client.query(`delete from users where is_demo returning id`);
    await client.query("commit");
    console.log(`Demo temizliği: ${groups.rowCount} grup, ${users.rowCount} demo hesabı kaldırıldı.`);
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
})();
