import 'server-only';
import { attachNestedProfiles } from '@/lib/supabase/queries';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any };

/**
 * Attach plan, members (with owner profiles) and bills to plain `shops` rows.
 * Separate queries instead of PostgREST embeds, so one missing relation or
 * column in a database never blanks the whole shop list.
 */
export async function withShopRelations<T extends { id: string; plan_id?: string | null }>(
  db: Db,
  shops: T[]
): Promise<Record<string, unknown>[]> {
  if (shops.length === 0) return [];
  const ids = shops.map((s) => s.id);
  const [members, subs, plans] = await Promise.all([
    db.from('shop_users').select('shop_id, role, user_id').in('shop_id', ids),
    db
      .from('shop_subscriptions')
      .select('shop_id, due_date, status, billing_month')
      .in('shop_id', ids)
      .order('billing_month', { ascending: false }),
    db.from('plans').select('id, name'),
  ]);
  if (members.error) console.error('shop_users load failed:', members.error.message);
  if (subs.error) console.error('shop_subscriptions load failed:', subs.error.message);

  type Member = { shop_id: string; role: string; user_id: string };
  type Sub = { shop_id: string; due_date: string; status: string; billing_month: string };
  const planName = new Map(((plans.data as { id: string; name: string }[]) || []).map((p) => [p.id, p.name]));
  const rows = shops.map((s) => ({
    ...s,
    plans: s.plan_id && planName.has(s.plan_id) ? { name: planName.get(s.plan_id)! } : null,
    shop_users: ((members.data as Member[]) || [])
      .filter((m) => m.shop_id === s.id)
      .map((m) => ({ role: m.role, user_id: m.user_id })),
    shop_subscriptions: ((subs.data as Sub[]) || []).filter((b) => b.shop_id === s.id),
  }));
  return attachNestedProfiles(db, rows as Record<string, unknown>[], 'shop_users');
}
