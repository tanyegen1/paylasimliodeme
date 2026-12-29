import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "@/server/db";
import { createSession, hashPassword, deleteAccount } from "@/server/auth";
import {
  adminAddNote, adminDeleteNote, adminEnabled, adminListUsers, adminLogin, adminLogout, adminRecentAudit, adminStats,
  adminUserDetail, isAdminUser, validAdminSession,
} from "@/server/admin";
import { createGroup } from "@/server/groups";
import { groupWith, user } from "./helpers";

const PW = "yonetici-parolasi-cok-gizli-1";
let admin: Awaited<ReturnType<typeof user>>;

beforeAll(async () => {
  admin = await user("Tan");
  process.env.ADMIN_EMAILS = ` ${admin.email!.toUpperCase()} , baska@test.local`;
  process.env.ADMIN_PASSWORD_HASH = await hashPassword(PW);
});
afterAll(async () => {
  delete process.env.ADMIN_EMAILS;
  delete process.env.ADMIN_PASSWORD_HASH;
  await pool.end();
});

describe("Yönetici paneli", () => {
  it("yalnızca listedeki kayıtlı hesap yöneticidir; ayar eksikse panel kapalı", async () => {
    const other = await user("Zeynep");
    const guest = await user("Can", false);
    expect(adminEnabled()).toBe(true);
    expect(isAdminUser(admin)).toBe(true);
    expect(isAdminUser(other)).toBe(false);
    expect(isAdminUser(guest)).toBe(false);
    expect(isAdminUser(null)).toBe(false);
    const saved = process.env.ADMIN_PASSWORD_HASH;
    process.env.ADMIN_PASSWORD_HASH = "duz-parola";
    expect(adminEnabled()).toBe(false);
    expect(isAdminUser(admin)).toBe(false);
    // Render panelinde araya karışan fazlalık (tırnak, satır sonu, Shell komut satırı) yok sayılır; parola yine doğrulanır.
    process.env.ADMIN_PASSWORD_HASH = `"${saved}"\nrender@srv-abc-123:~/project/src$ `;
    expect(adminEnabled()).toBe(true);
    const dirty = await adminLogin(admin, PW, "9.9.9.9");
    expect(dirty.token.length).toBeGreaterThan(20);
    await adminLogout(dirty.token, admin.id);
    // İki ayrı özet: hangisi olduğu belli değil → kapalı.
    process.env.ADMIN_PASSWORD_HASH = `${saved}\n${saved}`;
    expect(adminEnabled()).toBe(false);
    process.env.ADMIN_PASSWORD_HASH = `   \n${saved}\n`;
    expect(adminEnabled()).toBe(true);
    process.env.ADMIN_PASSWORD_HASH = saved;
    await expect(adminLogin(other, PW, "1.1.1.1")).rejects.toMatchObject({ code: "not_found" });
  });

  it("doğru parolayla oturum açılır; çerez belirteci yalnızca o hesapta geçerlidir; çıkınca kapanır", async () => {
    const other = await user("Defne");
    await expect(adminLogin(admin, "yanlis", "1.1.1.1")).rejects.toMatchObject({ code: "admin_login_failed" });
    const s = await adminLogin(admin, PW, "1.1.1.1");
    expect(s.expires.getTime()).toBeGreaterThan(Date.now() + 7 * 3600_000);
    expect(await validAdminSession(s.token, admin)).toBe(true);
    expect(await validAdminSession(s.token, other)).toBe(false);
    expect(await validAdminSession("x".repeat(43), admin)).toBe(false);
    // Veritabanında düz belirteç yok, yalnızca özeti.
    const raw = await pool.query(`select token_hash from admin_sessions where user_id=$1`, [admin.id]);
    expect(raw.rows.every((r) => r.token_hash !== s.token && r.token_hash.length === 64)).toBe(true);
    await adminLogout(s.token, admin.id);
    expect(await validAdminSession(s.token, admin)).toBe(false);
  });

  it("30 dakika işlem yoksa oturum kapanır", async () => {
    const s = await adminLogin(admin, PW, "1.1.1.1");
    await pool.query(`update admin_sessions set last_seen_at = now() - interval '31 minutes' where user_id=$1`, [admin.id]);
    expect(await validAdminSession(s.token, admin)).toBe(false);
  });

  it("5 hatalı denemeden sonra doğru parola da 15 dakika reddedilir", async () => {
    const a2 = await user("Mert");
    process.env.ADMIN_EMAILS += "," + a2.email;
    for (let i = 0; i < 5; i++) await expect(adminLogin(a2, "yanlis-" + i, "2.2.2.2")).rejects.toMatchObject({ code: "admin_login_failed" });
    await expect(adminLogin(a2, PW, "2.2.2.2")).rejects.toMatchObject({ code: "admin_locked" });
    // Süre geçince yeniden denenebilir.
    await pool.query(`update admin_audit set created_at = now() - interval '16 minutes' where user_id=$1`, [a2.id]);
    await expect(adminLogin(a2, PW, "2.2.2.2")).resolves.toHaveProperty("token");
    const log = await pool.query(`select action, ip_hash from admin_audit where user_id=$1 order by id`, [a2.id]);
    expect(log.rows.map((r) => r.action)).toEqual(["login_fail", "login_fail", "login_fail", "login_fail", "login_fail", "login_locked", "login_ok"]);
    // IP düz yazılmaz.
    expect(log.rows.every((r) => r.ip_hash && !String(r.ip_hash).includes("2.2.2.2"))).toBe(true);
  });

  it("liste: arama, tür ve etkinlik filtresi, sayfalama; son görülme oturumla güncellenir", async () => {
    const { users } = await groupWith(["Zeynep", "Can"]);
    const guest = await user("Defne", false);
    const name = users[1].display_name;
    await createSession(users[0].id);
    const all = await adminListUsers({});
    expect(all.total).toBeGreaterThanOrEqual(4);
    const byEmail = await adminListUsers({ q: users[0].email!.slice(0, 12) });
    expect(byEmail.rows.map((r) => r.id)).toContain(users[0].id);
    const guests = await adminListUsers({ type: "guest" });
    expect(guests.rows.every((r) => r.is_guest)).toBe(true);
    expect(guests.rows.map((r) => r.id)).toContain(guest.id);
    const row = all.rows.find((r) => r.id === users[0].id)!;
    expect(row.groups).toBe(1);
    expect(row.last_seen_at).not.toBeNull(); // oturum açılınca yazıldı
    // Listede IBAN ya da parola özeti yok.
    expect(Object.keys(row)).not.toContain("iban");
    expect(Object.keys(row)).not.toContain("password_hash");
    // LIKE özel karakterleri kaçırılır: "%" her şeyi eşleştirmez.
    expect((await adminListUsers({ q: "%" })).total).toBe(0);
    await pool.query(`update users set last_seen_at = now() - interval '40 days' where id=$1`, [users[1].id]);
    expect((await adminListUsers({ activity: "inactive30", q: users[1].email! })).rows.map((r) => r.display_name)).toEqual([name]);
    expect((await adminListUsers({ activity: "active7", q: users[1].email! })).total).toBe(0);
    // Geçersiz değerler varsayılana döner.
    const odd = await adminListUsers({ type: "x", activity: "y", sort: "z; drop table users", page: -5 });
    expect(odd.page).toBe(1);
  });

  it("ayrıntı: sayılar ve kaynak var, grup adı ve IBAN yok; görüntüleme günlüğe yazılır", async () => {
    const { users } = await groupWith(["Zeynep", "Can"]);
    const [founder, joiner] = users;
    await pool.query(`update users set iban='TR330006100519786457841326' where id=$1`, [joiner.id]);
    const d = (await adminUserDetail(admin.id, joiner.id))!;
    expect(d.source).toBe("invite");
    expect(d.user.has_iban).toBe(true);
    expect(JSON.stringify(d)).not.toContain("TR33");
    expect(JSON.stringify(d)).not.toContain("Test grubu");
    expect(d.groups).toHaveLength(1);
    expect(d.groups[0]).toMatchObject({ type: "home", members: 2, founder: false });
    expect((await adminUserDetail(admin.id, founder.id))!.source).toBe("self");
    expect(await adminUserDetail(admin.id, "nope")).toBeNull();
    const audit = await adminRecentAudit(5);
    expect(audit.some((a) => a.action === "view_user" && a.target_id === joiner.id)).toBe(true);
  });

  it("notlar: ekleme, sınırlar, yalnızca yazan siler; hesap silinince notlar da silinir", async () => {
    const target = await user("Can");
    const other = await user("Zeynep");
    await expect(adminAddNote(admin.id, target.id, "   ")).rejects.toMatchObject({ code: "admin_note_empty" });
    await expect(adminAddNote(admin.id, target.id, "a".repeat(2001))).rejects.toMatchObject({ code: "admin_note_long" });
    await expect(adminAddNote(admin.id, "00000000-0000-0000-0000-000000000000", "x")).rejects.toMatchObject({ code: "not_found" });
    await adminAddNote(admin.id, target.id, "Destek: ödeme bağlantısını sordu.");
    const d = (await adminUserDetail(admin.id, target.id))!;
    expect(d.notes).toHaveLength(1);
    expect(d.notes[0]).toMatchObject({ body: "Destek: ödeme bağlantısını sordu.", mine: true, author: admin.display_name });
    await expect(adminDeleteNote(other.id, d.notes[0].id)).rejects.toMatchObject({ code: "not_found" });
    await adminAddNote(admin.id, target.id, "İkinci not");
    await deleteAccount(target.id);
    expect((await pool.query(`select count(*)::int n from admin_notes where user_id=$1`, [target.id])).rows[0].n).toBe(0);
  });

  it("özet sayıları ve 30 günlük kayıt grafiği", async () => {
    await createGroup(admin.id, { name: "Ev", type: "home", currency: "TRY" });
    const s = await adminStats();
    expect(s.total).toBeGreaterThan(0);
    expect(s.registered + s.guests).toBe(s.total);
    expect(s.new1).toBeGreaterThan(0);
    expect(s.daily).toHaveLength(30);
    expect(s.daily.at(-1)!.n).toBeGreaterThan(0);
    expect(s.groups).toBeGreaterThan(0);
  });
});
