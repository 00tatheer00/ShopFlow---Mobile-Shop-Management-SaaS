import { NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { SUBSCRIPTION_PRICE_PAISAS } from '@/lib/constants';
import { generatePaymentReminderEmail, isEmailConfigured, sendAndLogEmail } from '@/lib/email';
import { addDaysStr, pktTodayDateStr } from '@/lib/time';

export const dynamic = 'force-dynamic';

const DUE_DAY = 10; // bills are due on the 10th of each month
const REMIND_OFFSETS = [-3, 1, 7]; // 3 days before, 1 day after, and the day before the shop locks

/**
 * Daily billing job (Vercel Cron, see vercel.json).
 * 1. Makes this month's Rs 6,500 bill for every active shop (safe to repeat).
 * 2. Emails owners of unpaid bills 3 days before the due date, 1 day after it,
 *    and 7 days after it (the shop locks the next day).
 * Protected by CRON_SECRET (Vercel sends it as a Bearer token).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: 'CRON_SECRET is not set' }, { status: 503 });
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const admin = getAdminClient();
  if (!admin) return NextResponse.json({ error: 'Service role key missing' }, { status: 503 });

  const today = pktTodayDateStr();
  const month = today.slice(0, 7);
  const monthName = new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dueDate = `${month}-${String(DUE_DAY).padStart(2, '0')}`;

  // 1. This month's bills
  const { data: shops, error: shopsError } = await admin.from('shops').select('id').eq('status', 'active').is('deleted_at', null);
  if (shopsError) return NextResponse.json({ error: shopsError.message }, { status: 500 });
  let created = 0;
  if (shops?.length) {
    const { data, error } = await admin
      .from('shop_subscriptions')
      .upsert(
        shops.map((s) => ({ shop_id: s.id, billing_month: month, month_name: monthName, amount: SUBSCRIPTION_PRICE_PAISAS, due_date: dueDate, status: 'unpaid' })),
        { onConflict: 'shop_id,billing_month', ignoreDuplicates: true }
      )
      .select('id');
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    created = data?.length ?? 0;
  }

  // 2. Reminders
  let reminded = 0;
  if (isEmailConfigured()) {
    const dueDates = REMIND_OFFSETS.map((o) => addDaysStr(today, -o));
    const { data: unpaid } = await admin
      .from('shop_subscriptions')
      .select('id, shop_id, month_name, amount, due_date, shop:shops(name)')
      .eq('status', 'unpaid')
      .in('due_date', dueDates);
    for (const sub of unpaid || []) {
      const { count } = await admin
        .from('email_logs')
        .select('id', { count: 'exact', head: true })
        .eq('subscription_id', sub.id)
        .eq('template_type', 'payment_reminder')
        .gte('created_at', `${today}T00:00:00+05:00`);
      if (count) continue; // already reminded today
      const { data: owner } = await admin.from('shop_users').select('user_id').eq('shop_id', sub.shop_id).eq('role', 'shop_owner').limit(1).maybeSingle();
      if (!owner) continue;
      const { data: profile } = await admin.from('profiles').select('email, full_name').eq('id', owner.user_id).maybeSingle();
      if (!profile?.email) continue;
      const shopName = (Array.isArray(sub.shop) ? sub.shop[0] : sub.shop)?.name || 'Your shop';
      const amount = `Rs. ${Math.round(sub.amount / 100).toLocaleString('en-PK')}`;
      const res = await sendAndLogEmail({
        shopId: sub.shop_id,
        subscriptionId: sub.id,
        recipientEmail: profile.email,
        recipientName: profile.full_name || 'Shop Owner',
        subject: `Reminder: ${amount} ShopFlow fee for ${sub.month_name}`,
        templateType: 'payment_reminder',
        htmlContent: generatePaymentReminderEmail({
          shopName,
          ownerName: profile.full_name || 'Shop Owner',
          monthName: sub.month_name,
          amountFormatted: amount,
          dueDate: new Date(`${sub.due_date}T00:00:00+05:00`).toLocaleDateString('en-PK', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' }),
        }),
      });
      if (res.success) reminded++;
    }
  }

  return NextResponse.json({ ok: true, month, created, reminded });
}
