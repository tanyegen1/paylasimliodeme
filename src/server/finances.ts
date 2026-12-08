import "server-only";
import { q } from "./db";
import { changePct, periodRange, type Period } from "@/lib/periods";

/**
 * Kişisel harcama raporu (Finansım). Yalnızca kişinin kendi verisi: üyesi olduğu (ya da olduğu) gruplardaki
 * harcamalardan KENDİ payı ve kendi ödediği. Başkalarının payı ya da bakiyesi gösterilmez.
 * Ödeşmeler (borç ödemeleri) harcama sayılmaz. Para birimleri birbirine çevrilmez; her biri ayrı raporlanır.
 * Silinmiş ve tutarı bekleyen taslak harcamalar dahil edilmez.
 */
export type FinanceRow = { expense_id: string; group_id: string; group_name: string; title: string; category: string; expense_date: string; share: number };

async function memberIds(userId: string) {
  return (await q<{ id: string }>(`select id from members where user_id=$1`, [userId])).map((r) => r.id);
}

/** Kişinin harcama yaptığı para birimleri, en çok kullanılandan başlayarak. */
export async function financeCurrencies(userId: string): Promise<string[]> {
  const ids = await memberIds(userId);
  if (!ids.length) return [];
  const rows = await q<{ currency: string }>(
    `select e.currency from expense_allocations a join expenses e on e.id=a.expense_id
     where a.member_id = any($1) and e.deleted_at is null and e.status='active' and a.amount_minor > 0
     group by e.currency order by count(*) desc, e.currency`, [ids]);
  return rows.map((r) => r.currency);
}

export async function personalFinances(userId: string, kind: Period, anchor: string, currency: string) {
  const ids = await memberIds(userId);
  const r = periodRange(kind, anchor);
  const empty = { range: r, rows: [] as FinanceRow[], total: 0, prevTotal: 0, paid: 0, change: null as number | null, byBucket: r.buckets.map(() => 0),
    byCategory: [] as { key: string; amount: number }[], byGroup: [] as { key: string; name: string; amount: number }[], count: 0 };
  if (!ids.length) return empty;

  const rows = (await q<FinanceRow & { share: string }>(
    `select e.id as expense_id, e.group_id, g.name as group_name, e.title, e.category, to_char(e.expense_date, 'YYYY-MM-DD') as expense_date, sum(a.amount_minor) as share
     from expense_allocations a join expenses e on e.id=a.expense_id join groups g on g.id=e.group_id
     where a.member_id = any($1) and e.deleted_at is null and e.status='active' and e.currency=$2
       and e.expense_date >= $3 and e.expense_date < $4 and a.amount_minor > 0
     group by e.id, g.name order by e.expense_date, e.created_at`, [ids, currency, r.from, r.to])).map((x) => ({ ...x, share: Number(x.share) }));
  const [prev] = await q<{ s: string | null }>(
    `select sum(a.amount_minor) s from expense_allocations a join expenses e on e.id=a.expense_id
     where a.member_id = any($1) and e.deleted_at is null and e.status='active' and e.currency=$2 and e.expense_date >= $3 and e.expense_date < $4`,
    [ids, currency, r.prevFrom, r.prevTo]);
  const [paid] = await q<{ s: string | null }>(
    `select sum(p.amount_minor) s from expense_payers p join expenses e on e.id=p.expense_id
     where p.member_id = any($1) and e.deleted_at is null and e.status='active' and e.currency=$2 and e.expense_date >= $3 and e.expense_date < $4`,
    [ids, currency, r.from, r.to]);

  const total = rows.reduce((a, x) => a + x.share, 0);
  const prevTotal = Number(prev?.s ?? 0);
  const byBucket = r.buckets.map((b) => rows.filter((x) => x.expense_date >= b.from && x.expense_date < b.to).reduce((a, x) => a + x.share, 0));
  const cat = new Map<string, number>();
  const grp = new Map<string, { name: string; amount: number }>();
  for (const x of rows) {
    cat.set(x.category, (cat.get(x.category) ?? 0) + x.share);
    const g = grp.get(x.group_id) ?? { name: x.group_name, amount: 0 };
    g.amount += x.share; grp.set(x.group_id, g);
  }
  return {
    range: r, rows, total, prevTotal, paid: Number(paid?.s ?? 0), change: changePct(total, prevTotal), byBucket, count: rows.length,
    byCategory: [...cat].map(([key, amount]) => ({ key, amount })).sort((a, b) => b.amount - a.amount),
    byGroup: [...grp].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.amount - a.amount),
  };
}
