import type { Metadata } from 'next';
import { requireShopAccess } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/queries';
import { pktHour, pktMonthStr, pktTodayDateStr, pktTodayRange } from '@/lib/time';
import { DashboardContent } from '@/components/dashboard/dashboard-content';
import { isShopLocked } from '@/lib/shop-lock';
import { hasUnitCost, itemUnitCost, returnItemCost } from '@/lib/sale-cost';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function needsSetup(supabase: any, shopId: string): Promise<boolean> {
  const { data, error } = await supabase.from('shop_settings').select('*').eq('shop_id', shopId).maybeSingle();
  if (error || !data || !('onboarding_done' in data)) return false; // older database: no guide
  return data.onboarding_done === false;
}
import type { DashboardMetrics } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Dashboard',
};

type SaleItemWithProduct = {
  quantity: number;
  total_price: number;
  unit_cost?: number | null;
  products?: { purchase_price: number | null } | null;
};

type PaymentRow = {
  amount: number;
  payment_method: string;
  payment_type: 'sale_payment' | 'udhaar_payment' | 'refund';
  sales?: { status: string } | null;
};

export default async function DashboardPage() {
  const user = await requireShopAccess();
  const supabase = await createClient();
  const shopId = user.shop_id!;

  // "Today" is the shop's day in Pakistan time, not the server's UTC day.
  const { start: startOfDay, end: endOfDay } = pktTodayRange();
  const todayStr = pktTodayDateStr();
  const currentMonthStr = pktMonthStr();
  const withCost = await hasUnitCost(supabase);

  const [
    todaySales,
    todaySaleItems,
    todayPayments,
    { data: todayExpensesData },
    { data: productsData },
    { data: currentSubscription },
  ] = await Promise.all([
    fetchAllRows<{ id: string; total_amount: number; amount_due: number }>(() =>
      supabase
        .from('sales')
        .select('id, total_amount, amount_due')
        .eq('shop_id', shopId)
        .eq('status', 'completed')
        .gte('created_at', startOfDay)
        .lt('created_at', endOfDay)
        .order('created_at', { ascending: true })
    ),

    fetchAllRows<SaleItemWithProduct>(() =>
      supabase
        .from('sale_items')
        .select(`${withCost ? 'unit_cost, ' : ''}quantity, total_price, products(purchase_price), sales!inner(created_at, status, shop_id)`)
        .eq('sales.shop_id', shopId)
        .eq('sales.status', 'completed')
        .gte('sales.created_at', startOfDay)
        .lt('sales.created_at', endOfDay)
        .order('id', { ascending: true })
    ),

    fetchAllRows<PaymentRow>(() =>
      supabase
        .from('payments')
        .select('amount, payment_method, payment_type, sales(status)')
        .eq('shop_id', shopId)
        .gte('created_at', startOfDay)
        .lt('created_at', endOfDay)
        .order('created_at', { ascending: true })
    ),

    supabase
      .from('expenses')
      .select('amount, payment_method')
      .eq('shop_id', shopId)
      .eq('expense_date', todayStr),

    supabase
      .from('products')
      .select('id, stock_quantity, low_stock_threshold')
      .eq('shop_id', shopId)
      .eq('is_active', true),

    supabase
      .from('shop_subscriptions')
      .select('*')
      .eq('shop_id', shopId)
      .eq('billing_month', currentMonthStr)
      .maybeSingle(),
  ]);

  // Returns taken today (SQL 026): cost of the items that came back
  const { data: returnedToday } = await supabase
    .from('sale_return_items')
    .select(`quantity, products(purchase_price), ${withCost ? 'sale_items(unit_cost), ' : ''}sale_returns!inner(created_at, shop_id)`)
    .eq('sale_returns.shop_id', shopId)
    .gte('sale_returns.created_at', startOfDay)
    .lt('sale_returns.created_at', endOfDay);
  const returnedCost = ((returnedToday || []) as unknown as { quantity: number; products?: unknown; sale_items?: unknown }[])
    .reduce((sum, r) => sum + returnItemCost(r) * (r.quantity || 0), 0);

  // Cash paid to customers for phones bought today (SQL 029; 0 before that)
  const { data: buysToday } = await supabase
    .from('customer_buys')
    .select('price_paid')
    .eq('shop_id', shopId)
    .eq('payment_method', 'cash')
    .gte('created_at', startOfDay)
    .lt('created_at', endOfDay);
  const cashPhoneBuys = ((buysToday || []) as { price_paid: number }[]).reduce((s, b) => s + (b.price_paid || 0), 0);

  // ---- Sales & profit ----
  const todaySalesGross = todaySales.reduce((sum, s) => sum + (s.total_amount || 0), 0);
  const refundsToday = todayPayments.filter((p) => p.payment_type === 'refund').reduce((sum, p) => sum + p.amount, 0);
  // Net sale after money given back for returns today
  const todayTotalSales = todaySalesGross - refundsToday;
  const todayUdhaarGiven = todaySales.reduce((sum, s) => sum + (s.amount_due || 0), 0);
  const todayCogs = todaySaleItems.reduce(
    (sum, item) => sum + itemUnitCost(item) * (item.quantity || 1),
    0
  );
  // Do NOT clamp at zero: selling below cost is a real loss the owner must see.
  // Returned items come back into stock, so their cost is no longer spent
  const todayGrossProfit = todayTotalSales - (todayCogs - returnedCost);

  const expenses = todayExpensesData || [];
  const todayExpenses = expenses.reduce((sum, e) => sum + (e.amount || 0), 0);
  const todayCashExpenses = expenses
    .filter((e) => (e.payment_method || 'cash') === 'cash')
    .reduce((sum, e) => sum + (e.amount || 0), 0);
  const todayNetProfit = todayGrossProfit - todayExpenses;

  // ---- Money actually received today (payments ledger) ----
  let cashReceived = 0;
  let onlineReceived = 0;
  let udhaarRecovered = 0;
  for (const p of todayPayments) {
    const sale = Array.isArray(p.sales) ? p.sales[0] : p.sales;
    if (p.payment_type === 'refund') {
      if (p.payment_method === 'cash') cashReceived -= p.amount;
      else onlineReceived -= p.amount;
      continue;
    }
    if (p.payment_type === 'sale_payment' && sale?.status === 'cancelled') continue;
    if (p.payment_method === 'cash') cashReceived += p.amount;
    else onlineReceived += p.amount;
    if (p.payment_type === 'udhaar_payment') udhaarRecovered += p.amount;
  }

  // Udhaar is switched off; old balances stay in the database but are not shown.
  const totalUdhaar = 0;

  // ---- Stock ----
  const totalProducts = productsData?.length ?? 0;
  const lowStockCount =
    productsData?.filter((p) => p.stock_quantity <= p.low_stock_threshold).length ?? 0;

  const metrics: DashboardMetrics = {
    today_sales: todayTotalSales,
    today_profit: todayGrossProfit,
    today_cogs: todayCogs,
    today_expenses: todayExpenses,
    today_net_profit: todayNetProfit,
    today_sales_count: todaySales.length,
    today_cash: cashReceived - todayCashExpenses - cashPhoneBuys,
    today_cash_received: cashReceived,
    today_online_received: onlineReceived,
    today_udhaar_recovered: udhaarRecovered,
    today_udhaar_given: todayUdhaarGiven,
    today_cash_expenses: todayCashExpenses,
    total_udhaar: totalUdhaar,
    low_stock_count: lowStockCount,
    total_products: totalProducts,
    recent_transactions: [], // not shown on the home screen
  };

  return (
    <DashboardContent
      metrics={metrics}
      userName={user.full_name}
      role={user.role}
      subscription={currentSubscription}
      pktHour={pktHour()}
      locked={await isShopLocked(supabase, shopId)}
      showSetup={user.role === 'shop_owner' && (await needsSetup(supabase, shopId))}
      shopName={user.shop?.name || 'your shop'}
    />
  );
}
