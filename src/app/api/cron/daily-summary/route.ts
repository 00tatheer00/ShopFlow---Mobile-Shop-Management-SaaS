import { NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { computeDayReport } from '@/lib/day-summary';
import { notifyShop } from '@/lib/shop-notify';
import { isValidDateStr, pktTodayDateStr } from '@/lib/time';
import { activeShops, cronAuthError, prettyPktDate } from '@/lib/cron';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const money = (p: number) => `Rs ${Math.round(p / 100).toLocaleString('en-PK')}`;

/**
 * Nightly (11 pm Pakistan time): puts "Aaj ka hisaab" in each shop's bell for
 * the owner/manager. No email. ?dry=1 returns the notice instead; ?shop=<id>, ?date=YYYY-MM-DD.
 */
export async function GET(request: Request) {
  const denied = cronAuthError(request);
  if (denied) return denied;
  const admin = getAdminClient();
  if (!admin) return NextResponse.json({ error: 'Service role key missing' }, { status: 503 });

  const url = new URL(request.url);
  const dry = url.searchParams.get('dry') === '1';
  const askedDate = url.searchParams.get('date');
  const date = isValidDateStr(askedDate) ? askedDate : pktTodayDateStr();
  const shops = await activeShops(admin, url.searchParams.get('shop'));

  let added = 0;
  for (const shop of shops) {
    const r = await computeDayReport(admin, shop.id, date);
    const parts = [
      `Sale ${money(r.totalSales)} (${r.bills} bill)`,
      `${r.profit >= 0 ? 'Munafa' : 'Nuqsan'} ${money(Math.abs(r.profit))}`,
      r.closing
        ? r.closing.difference === 0
          ? 'Galla: theek'
          : r.closing.difference < 0
            ? `Galla: ${money(-r.closing.difference)} kam`
            : `Galla: ${money(r.closing.difference)} zyada`
        : 'Day closing nahi hui',
    ];
    if (r.lowStock) parts.push(`${r.lowStock} cheezon ka stock kam`);
    const notice = {
      shopId: shop.id,
      type: 'day_summary' as const,
      title: `Aaj ka hisaab · ${prettyPktDate(date)}`,
      message: parts.join(' · '),
      href: `/day-end?date=${date}`,
      ownerOnly: true,
      key: `day_summary:${date}`,
    };
    if (dry) return NextResponse.json({ shop: shop.name, notice, report: r });
    if (await notifyShop(admin, notice)) added++;
  }
  // Nightly cleanup of old read notices, login attempts and error logs (SQL 029)
  let cleanup: unknown = null;
  if (!url.searchParams.get('shop')) {
    const { data, error } = await admin.rpc('cleanup_old_rows');
    cleanup = error ? `skipped: ${error.message}` : data;
  }
  return NextResponse.json({ ok: true, date, shops: shops.length, added, cleanup });
}
