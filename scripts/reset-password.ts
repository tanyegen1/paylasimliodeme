/**
 * Parola sıfırlama (e-posta servisi bağlanana kadar). Render'da: hizmet → Shell →
 *   npm run user:reset-password -- kisi@ornek.com
 * Rastgele geçici bir parola üretir, kişinin tüm oturumlarını kapatır ve parolayı ekrana yazar.
 * Parolayı kişiye güvenli bir kanaldan ilet; kişi girişten sonra Profil'den değiştirsin.
 */
import { randomBytes, scrypt as _scrypt } from "node:crypto";
import { promisify } from "node:util";
import { loadEnv } from "./_env";
loadEnv();
const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

void (async () => {
  const email = (process.argv[2] ?? "").trim().toLowerCase();
  if (!email.includes("@")) {
    console.error("Kullanım: npm run user:reset-password -- <e-posta>");
    process.exit(2);
  }
  const { pool } = await import("../src/server/db");
  const u = await pool.query(`select id, display_name from users where lower(email)=$1 and deleted_at is null`, [email]);
  if (!u.rowCount) {
    console.error("Bu e-postayla hesap bulunamadı.");
    await pool.end();
    process.exit(1);
  }
  // Karışmayan harflerle okunaklı geçici parola (ör. kmtp-7xqa-2rvh)
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const temp = [0, 1, 2].map(() => Array.from(randomBytes(4), (b) => abc[b % abc.length]).join("")).join("-");
  const salt = randomBytes(16);
  const hash = `scrypt$${salt.toString("hex")}$${(await scrypt(temp, salt, 64)).toString("hex")}`;
  const id = u.rows[0].id as string;
  await pool.query(`update users set password_hash=$2, is_guest=false where id=$1`, [id, hash]);
  await pool.query(`delete from sessions where user_id=$1`, [id]);
  await pool.query(`insert into audit_events (actor_user_id, type) values ($1, 'account.password_reset_by_admin')`, [id]);
  console.log(`${u.rows[0].display_name} için geçici parola: ${temp}`);
  await pool.end();
})();
