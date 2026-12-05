import 'server-only';
import { fetchAllRows } from '@/lib/supabase/queries';
import { addDaysStr, pktDayStartIso } from '@/lib/time';

export interface DaySummary {
  bills: number;
  totalSales: number; // all amounts in paisas
  cashReceived: number;
  onlineReceived: number;
  cashExpenses: number;
  otherExpenses: number;
  /** Money given back for returns that day (already taken off cash / online / sale). */
  refunds: number;
}

type PaymentRow = { amount: number; payment_method: string; payment_type: string; sales?: { status: string } | { status: string }[] | null };

/**
 * One shop's numbers for one Pakistan day, from the database (never from the
 * browser). Same rules as the Home screen: money received is taken from the
 * payments ledger, and payments of cancelled bills are left out.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function computeDaySummary(supabase: any, shopId: string, date: string): Promise<DaySummary> {
  const start = pktDayStartIso(date);
  const end = pktDayStartIso(addDaysStr(date, 1));
  const [sales, payments, { data: expenses }] = await Promise.all([
    fetchAllRows<{ total_amount: number }>(() =>
      supabase.from('sales').select('total_amount').eq('shop_id', shopId).eq('status', 'completed')
        .gte('created_at', start).lt('created_at', end).order('created_at', { ascending: true })
    ),
    fetchAllRows<PaymentRow>(() =>
      supabase.from('payments').select('amount, payment_method, payment_type, sales(status)').eq('shop_id', shopId)
        .gte('created_at', start).lt('created_at', end).order('created_at', { ascending: true })
    ),
    supabase.from('expenses').select('amount, payment_method').eq('shop_id', shopId).eq('expense_date', date),
  ]);
  let cashReceived = 0;
  let onlineReceived = 0;
  let refunds = 0;
  for (const p of payments) {
    const sale = Array.isArray(p.sales) ? p.sales[0] : p.sales;
    if (p.payment_type === 'refund') {
      refunds += p.amount;
      if (p.payment_method === 'cash') cashReceived -= p.amount;
      else onlineReceived -= p.amount;
      continue;
    }
    if (p.payment_type === 'sale_payment' && sale?.status === 'cancelled') continue;
    if (p.payment_method === 'cash') cashReceived += p.amount;
    else onlineReceived += p.amount;
  }
  let cashExpenses = 0;
  let otherExpenses = 0;
  for (const e of (expenses as { amount: number; payment_method: string | null }[]) || []) {
    if ((e.payment_method || 'cash') === 'cash') cashExpenses += e.amount || 0;
    else otherExpenses += e.amount || 0;
  }
  return {
    bills: sales.length,
    totalSales: sales.reduce((s, r) => s + (r.total_amount || 0), 0) - refunds,
    cashReceived,
    onlineReceived,
    cashExpenses,
    otherExpenses,
    refunds,
  };
}
