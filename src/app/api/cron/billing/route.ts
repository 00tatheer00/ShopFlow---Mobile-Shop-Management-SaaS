import { NextResponse } from 'next/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { SUBSCRIPTION_PRICE_PAISAS } from '@/lib/constants';
import { notifyShop } from '@/lib/shop-notify';
import { cronAuthError } from '@/lib/cron';
import { addDaysStr, pktTodayDateStr } from '@/lib/time';

export const dynamic = 'force-dynamic';

const DUE_DAY = 10; // bills are due on the 10th of each month
const REMIND_OFFSETS = [-3, 1, 7]; // 3 days before, 1 day after, and the day before the shop locks

/**
 * Daily billing job (Vercel Cron, see vercel.json).
 * 1. Makes this month's Rs 6,500 bill for every active shop (safe to repeat).
 * 2. Reminds owners of unpaid bills inside the app (bell + toast, no email)
 *    3 days before the due date, 1 day after it, and 7 days after it (the shop locks the next day).
 * Protected by CRON_SECRET (Vercel sends it as a Bearer token).
 */
export async function GET(request: Request) {
  const denied = cronAuthError(request);
  if (denied) return denied;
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

  // 2. Reminders in the app (no email)
  let reminded = 0;
  for (const offset of REMIND_OFFSETS) {
    const due = addDaysStr(today, -offset);
    const { data: unpaid } = await admin
      .from('shop_subscriptions')
      .select('id, shop_id, month_name, amount, due_date')
      .eq('status', 'unpaid')
      .eq('due_date', due);
    for (const sub of unpaid || []) {
      const amount = `Rs ${Math.round(sub.amount / 100).toLocaleString('en-PK')}`;
      const dueLabel = new Date(`${sub.due_date}T00:00:00+05:00`).toLocaleDateString('en-PK', { day: 'numeric', month: 'long', timeZone: 'Asia/Karachi' });
      const message =
        offset < 0
          ? `${sub.month_name} ki ShopFlow fees ${amount} ${dueLabel} tak jama karwa dein.`
          : offset >= 7
            ? `${sub.month_name} ki fees ${amount} abhi baqi hai. Kal se dukaan sirf dekhne ke liye reh jayegi (nayi sale nahi hogi). Aaj hi jama karwa dein.`
            : `${sub.month_name} ki fees ${amount} ki tareekh (${dueLabel}) guzar gayi. Jaldi jama karwa dein.`;
      const ok = await notifyShop(admin, {
        shopId: sub.shop_id,
        type: 'fee',
        title: offset >= 7 ? 'Fees baqi: kal dukaan lock hogi' : 'ShopFlow fees yaad-dihani',
        message,
        href: '/dashboard',
        ownerOnly: true,
        key: `fee:${sub.id}:${offset}`,
      });
      if (ok) reminded++;
    }
  }

  return NextResponse.json({ ok: true, month, created, reminded });
}
