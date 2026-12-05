import type { Metadata } from 'next';
import { requireShopAccess } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { attachProfiles } from '@/lib/supabase/queries';
import { computeDaySummary } from '@/lib/day-summary';
import { isValidDateStr, pktTodayDateStr } from '@/lib/time';
import { DayEndClient, type ClosingRow } from './day-end-client';

export const metadata: Metadata = { title: 'Day Closing' };

export default async function DayEndPage(props: { searchParams: Promise<{ date?: string }> }) {
  const user = await requireShopAccess();
  const canManage = user.role === 'shop_owner' || user.role === 'manager';
  const supabase = await createClient();
  const shopId = user.shop_id!;
  const today = pktTodayDateStr();
  const { date: asked } = await props.searchParams;
  const date = canManage && isValidDateStr(asked) && asked <= today ? asked : today;

  const [summary, closingRes, historyRes, { data: dayEndSettings }] = await Promise.all([
    computeDaySummary(supabase, shopId, date),
    supabase.from('day_closings').select('*').eq('shop_id', shopId).eq('business_date', date).maybeSingle(),
    supabase
      .from('day_closings')
      .select('*')
      .eq('shop_id', shopId)
      .order('business_date', { ascending: false })
      .limit(canManage ? 31 : 2),
    supabase.from('shop_settings').select('*').eq('shop_id', shopId).maybeSingle(),
  ]);
  const setupMissing = Boolean(closingRes.error && /day_closings|schema cache|does not exist/i.test(closingRes.error.message));

  type Raw = Omit<ClosingRow, 'closed_by_name'> & { closed_by: string };
  const withNames = await attachProfiles(
    supabase,
    ([...(historyRes.data || []), ...(closingRes.data ? [closingRes.data] : [])] as Raw[]).map((r) => ({ ...r, user_id: r.closed_by }))
  );
  const named = (r: Raw | null): ClosingRow | null => {
    if (!r) return null;
    const p = withNames.find((x) => x.id === r.id)?.profiles;
    return { ...r, closed_by_name: p?.full_name || 'Staff' };
  };
  const history = ((historyRes.data || []) as Raw[]).map((r) => named(r)!);
  const lastBefore = history.find((h) => h.business_date < date) || null;

  return (
    <DayEndClient
      date={date}
      today={today}
      canManage={canManage}
      summary={summary}
      closing={named(closingRes.data as Raw | null)}
      history={canManage ? history : []}
      lastCounted={lastBefore?.counted_cash ?? null}
      shopName={user.shop?.name || 'Shop'}
      ownerWhatsapp={(dayEndSettings as { owner_whatsapp?: string | null } | null)?.owner_whatsapp || null}
      setupMissing={setupMissing}
    />
  );
}
