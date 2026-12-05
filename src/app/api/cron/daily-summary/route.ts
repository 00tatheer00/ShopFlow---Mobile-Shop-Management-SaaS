import { NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { computeDayReport } from '@/lib/day-summary';
import { dailySummaryEmail } from '@/lib/owner-emails';
import { isEmailConfigured, sendEmail } from '@/lib/email';
import { isValidDateStr, pktTodayDateStr } from '@/lib/time';
import { appBaseUrl } from '@/lib/app-url';
import { activeShops, cronAuthError, ownerEmails, prettyPktDate } from '@/lib/cron';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Nightly owner email (11 pm Pakistan time, vercel.json): today's sale, money,
 * profit, galla result and best sellers, in Roman Urdu.
 * ?dry=1 returns the email instead of sending it (preview); ?shop=<id>, ?date=YYYY-MM-DD.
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
  if (!dry && !isEmailConfigured()) return NextResponse.json({ ok: false, reason: 'Email is not set up' });

  let sent = 0;
  const failed: string[] = [];
  for (const shop of shops) {
    const to = await ownerEmails(admin, shop.id);
    if (!to.length && !dry) continue;
    const report = await computeDayReport(admin, shop.id, date);
    const email = dailySummaryEmail({ shopName: shop.name, dateLabel: prettyPktDate(date), report, appUrl: `${appBaseUrl()}/dashboard` });
    if (dry) return NextResponse.json({ shop: shop.name, to, subject: email.subject, html: email.html, report });
    for (const addr of to) {
      const res = await sendEmail({ to: addr, subject: email.subject, html: email.html });
      if (res.status === 'sent') sent++;
      else failed.push(`${shop.name}: ${res.error || res.status}`);
    }
  }
  return NextResponse.json({ ok: true, date, shops: shops.length, sent, failed: failed.slice(0, 20) });
}
