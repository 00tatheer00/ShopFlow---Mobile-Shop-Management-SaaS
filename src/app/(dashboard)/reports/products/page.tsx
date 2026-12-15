import type { Metadata } from 'next';
import Link from 'next/link';
import { Trophy, Clock3, TrendingUp } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/queries';
import { PageHeader } from '@/components/ui/kit';
import { formatPKR } from '@/lib/types';
import { itemUnitCost } from '@/lib/sale-cost';
import { addDaysStr, nowMs, pktDayStartIso, pktTodayDateStr } from '@/lib/time';

export const metadata: Metadata = { title: 'Product Report' };

const RANGES = [
  { v: '7', t: '7 days' },
  { v: '30', t: '30 days' },
  { v: '90', t: '90 days' },
  { v: '365', t: '1 year' },
];

type Line = {
  product_id: string;
  quantity: number;
  returned_quantity?: number;
  total_price: number;
  unit_cost?: number | null;
  products: { name: string; purchase_price: number | null } | null;
};

export default async function ProductReportPage(props: { searchParams: Promise<{ days?: string }> }) {
  const user = await requireRole(['shop_owner', 'manager']);
  const supabase = await createClient();
  const shopId = user.shop_id!;
  const asked = (await props.searchParams).days;
  const days = RANGES.some((r) => r.v === asked) ? Number(asked) : 30;
  const today = pktTodayDateStr();
  const start = pktDayStartIso(addDaysStr(today, -(days - 1)));

  const [lines, stockImeis, stockItems] = await Promise.all([
    fetchAllRows<Line>(() =>
      supabase
        .from('sale_items')
        .select('*, products(name, purchase_price), sales!inner(created_at, status, shop_id)')
        .eq('sales.shop_id', shopId)
        .eq('sales.status', 'completed')
        .gte('sales.created_at', start)
        .order('id', { ascending: true })
    ),
    fetchAllRows<{ product_id: string; created_at: string; products: { name: string; purchase_price: number | null } | null }>(() =>
      supabase.from('imei_records').select('product_id, created_at, products(name, purchase_price)').eq('shop_id', shopId).eq('status', 'in_stock').order('created_at', { ascending: true })
    ),
    supabase.from('products').select('id, name, stock_quantity, purchase_price, is_imei_tracked, updated_at').eq('shop_id', shopId).eq('is_active', true).eq('is_imei_tracked', false).gt('stock_quantity', 0),
  ]);

  // ---- sellers ----
  const by = new Map<string, { name: string; qty: number; revenue: number; profit: number }>();
  for (const l of lines) {
    const p = Array.isArray(l.products) ? l.products[0] : l.products;
    const sold = l.quantity - (l.returned_quantity || 0);
    if (sold <= 0) continue;
    const revenue = Math.round((l.total_price * sold) / l.quantity);
    const row = by.get(l.product_id) || { name: p?.name || 'Item', qty: 0, revenue: 0, profit: 0 };
    row.qty += sold;
    row.revenue += revenue;
    row.profit += revenue - itemUnitCost(l) * sold;
    by.set(l.product_id, row);
  }
  const all = [...by.values()];
  const topQty = [...all].sort((a, b) => b.qty - a.qty).slice(0, 10);
  const topProfit = [...all].sort((a, b) => b.profit - a.profit).slice(0, 10);
  const totals = all.reduce((t, r) => ({ qty: t.qty + r.qty, revenue: t.revenue + r.revenue, profit: t.profit + r.profit }), { qty: 0, revenue: 0, profit: 0 });

  // ---- aging stock ----
  const now = nowMs();
  const aging = new Map<string, { name: string; count: number; oldestDays: number; value: number }>();
  for (const r of stockImeis) {
    const p = Array.isArray(r.products) ? r.products[0] : r.products;
    const age = Math.floor((now - new Date(r.created_at).getTime()) / 86400e3);
    const row = aging.get(r.product_id) || { name: p?.name || 'Phone', count: 0, oldestDays: 0, value: 0 };
    row.count += 1;
    row.oldestDays = Math.max(row.oldestDays, age);
    row.value += p?.purchase_price || 0;
    aging.set(r.product_id, row);
  }
  const soldIds = new Set(lines.map((l) => l.product_id));
  const slowItems = ((stockItems.data || []) as { id: string; name: string; stock_quantity: number; purchase_price: number }[])
    .filter((p) => !soldIds.has(p.id))
    .map((p) => ({ name: p.name, count: p.stock_quantity, value: p.purchase_price * p.stock_quantity }));
  const oldPhones = [...aging.values()].filter((a) => a.oldestDays >= 30).sort((a, b) => b.oldestDays - a.oldestDays).slice(0, 15);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader title="Product Report" ur="مال کی رپورٹ" icon={TrendingUp} tone="violet" description={<>What sells most, what earns most, and what is sitting in stock.</>} />

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg bg-muted p-1">
          {RANGES.map((r) => (
            <Link key={r.v} href={`/reports/products?days=${r.v}`} className={`h-9 rounded-md px-3.5 pt-2 text-sm font-semibold ${String(days) === r.v ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'}`}>{r.t}</Link>
          ))}
        </div>
        <Link href="/reports" className="text-sm font-semibold text-primary">← All reports</Link>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Kpi label="Items sold" value={String(totals.qty)} />
        <Kpi label="Sales" value={formatPKR(totals.revenue)} />
        <Kpi label="Profit on items" value={formatPKR(totals.profit)} accent={totals.profit < 0 ? 'text-rose-600' : 'text-emerald-600'} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Table icon={Trophy} title="Best sellers (by quantity)" cols={['Item', 'Sold', 'Sales']} rows={topQty.map((r) => [r.name, String(r.qty), formatPKR(r.revenue)])} />
        <Table icon={TrendingUp} title="Most profit" cols={['Item', 'Sold', 'Profit']} rows={topProfit.map((r) => [r.name, String(r.qty), formatPKR(r.profit)])} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Table icon={Clock3} title="Phones in stock 30+ days" cols={['Phone', 'In stock', 'Oldest', 'Cost value']} rows={oldPhones.map((r) => [r.name, String(r.count), `${r.oldestDays} days`, formatPKR(r.value)])} empty="No phone has been in stock for 30 days. 👍" />
        <Table icon={Clock3} title={`Accessories not sold in ${days} days`} cols={['Item', 'In stock', 'Cost value']} rows={slowItems.slice(0, 15).map((r) => [r.name, String(r.count), formatPKR(r.value)])} empty="Every accessory in stock sold at least once." />
      </div>
    </div>
  );
}

function Kpi({ label, value, accent = 'text-foreground' }: { label: string; value: string; accent?: string }) {
  return (
    <div className="panel px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`mt-1 font-mono text-2xl font-bold ${accent}`}>{value}</p>
    </div>
  );
}

function Table({ icon: Icon, title, cols, rows, empty = 'No sales in this period.' }: { icon: React.ElementType; title: string; cols: string[]; rows: string[][]; empty?: string }) {
  return (
    <div className="panel overflow-hidden">
      <h2 className="flex items-center gap-2 border-b border-border px-4 py-3 text-sm font-bold text-foreground"><Icon className="h-4 w-4 text-primary" /> {title}</h2>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <table className="sf-table">
          <thead><tr>{cols.map((c, i) => <th key={c} className={i ? 'text-right' : ''}>{c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={j ? 'text-right font-mono' : 'font-medium'}>{v}</td>)}</tr>)}</tbody>
        </table>
      )}
    </div>
  );
}
