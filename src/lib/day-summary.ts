import 'server-only';
import { fetchAllRows } from '@/lib/supabase/queries';
import { addDaysStr, pktDayStartIso } from '@/lib/time';
import { hasUnitCost, itemUnitCost, returnItemCost } from '@/lib/sale-cost';

export interface DaySummary {
  bills: number;
  totalSales: number; // all amounts in paisas
  cashReceived: number;
  onlineReceived: number;
  cashExpenses: number;
  otherExpenses: number;
  /** Money given back for returns that day (already taken off cash / online / sale). */
  refunds: number;
  /** Paid to customers for phones bought from them (SQL 029). Not an expense: the phone is stock. */
  cashPhoneBuys: number;
  onlinePhoneBuys: number;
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
  const [sales, payments, { data: expenses }, { data: buys }] = await Promise.all([
    fetchAllRows<{ total_amount: number }>(() =>
      supabase.from('sales').select('total_amount').eq('shop_id', shopId).eq('status', 'completed')
        .gte('created_at', start).lt('created_at', end).order('created_at', { ascending: true })
    ),
    fetchAllRows<PaymentRow>(() =>
      supabase.from('payments').select('amount, payment_method, payment_type, sales(status)').eq('shop_id', shopId)
        .gte('created_at', start).lt('created_at', end).order('created_at', { ascending: true })
    ),
    supabase.from('expenses').select('amount, payment_method').eq('shop_id', shopId).eq('expense_date', date),
    // Table missing before SQL 029: data is null and the totals stay 0
    supabase.from('customer_buys').select('price_paid, payment_method').eq('shop_id', shopId).gte('created_at', start).lt('created_at', end),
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
  let cashPhoneBuys = 0;
  let onlinePhoneBuys = 0;
  for (const b of (buys as { price_paid: number; payment_method: string }[] | null) || []) {
    if (b.payment_method === 'cash') cashPhoneBuys += b.price_paid || 0;
    else onlinePhoneBuys += b.price_paid || 0;
  }
  return {
    bills: sales.length,
    totalSales: sales.reduce((s, r) => s + (r.total_amount || 0), 0) - refunds,
    cashReceived,
    onlineReceived,
    cashExpenses,
    otherExpenses,
    refunds,
    cashPhoneBuys,
    onlinePhoneBuys,
  };
}

export interface DayReport extends DaySummary {
  profit: number; // sale − cost of items kept − all expenses (paisas)
  topItems: { name: string; qty: number; amount: number }[];
  lowStock: number;
  closing: { counted: number; expected: number; difference: number } | null;
}

/** Everything the nightly owner email needs, for one shop and one Pakistan day. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function computeDayReport(db: any, shopId: string, date: string): Promise<DayReport> {
  const start = pktDayStartIso(date);
  const end = pktDayStartIso(addDaysStr(date, 1));
  const withCost = await hasUnitCost(db);
  const [summary, items, returned, products, closingRes] = await Promise.all([
    computeDaySummary(db, shopId, date),
    fetchAllRows<{ quantity: number; total_price: number; unit_cost?: number | null; products: { name: string; purchase_price: number | null } | null }>(() =>
      db
        .from('sale_items')
        .select(`${withCost ? 'unit_cost, ' : ''}quantity, total_price, products(name, purchase_price), sales!inner(created_at, status, shop_id)`)
        .eq('sales.shop_id', shopId)
        .eq('sales.status', 'completed')
        .gte('sales.created_at', start)
        .lt('sales.created_at', end)
        .order('id', { ascending: true })
    ),
    db
      .from('sale_return_items')
      .select(`quantity, products(purchase_price), ${withCost ? 'sale_items(unit_cost), ' : ''}sale_returns!inner(created_at, shop_id)`)
      .eq('sale_returns.shop_id', shopId)
      .gte('sale_returns.created_at', start)
      .lt('sale_returns.created_at', end),
    db.from('products').select('stock_quantity, low_stock_threshold').eq('shop_id', shopId).eq('is_active', true),
    db.from('day_closings').select('counted_cash, expected_cash, difference').eq('shop_id', shopId).eq('business_date', date).maybeSingle(),
  ]);
  const one = <T,>(x: T | T[] | null | undefined) => (Array.isArray(x) ? x[0] : x) ?? null;
  const cogs = items.reduce((s, i) => s + itemUnitCost(i) * (i.quantity || 0), 0);
  const returnedCost = ((returned.data || []) as { quantity: number; products: unknown; sale_items?: unknown }[]).reduce(
    (s, r) => s + returnItemCost(r) * (r.quantity || 0),
    0
  );
  const byName = new Map<string, { name: string; qty: number; amount: number }>();
  for (const i of items) {
    const name = one(i.products)?.name || 'Item';
    const row = byName.get(name) || { name, qty: 0, amount: 0 };
    row.qty += i.quantity || 0;
    row.amount += i.total_price || 0;
    byName.set(name, row);
  }
  const c = closingRes.data as { counted_cash: number; expected_cash: number; difference: number } | null;
  return {
    ...summary,
    profit: summary.totalSales - (cogs - returnedCost) - summary.cashExpenses - summary.otherExpenses,
    topItems: [...byName.values()].sort((a, b) => b.amount - a.amount).slice(0, 3),
    lowStock: ((products.data || []) as { stock_quantity: number; low_stock_threshold: number }[]).filter(
      (p) => p.stock_quantity <= p.low_stock_threshold
    ).length,
    closing: c ? { counted: c.counted_cash, expected: c.expected_cash, difference: c.difference } : null,
  };
}
