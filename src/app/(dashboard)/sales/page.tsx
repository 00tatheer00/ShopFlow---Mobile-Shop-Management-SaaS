import type { Metadata } from 'next';
import { requireShopAccess } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRows, sanitizeSearch } from '@/lib/supabase/queries';
import { pktTodayDateStr, resolveSalesPeriod } from '@/lib/time';
import { SalesClient } from './sales-client';
import type { Customer } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Sales History',
};

export interface SalesSummary {
  bills: number;
  cancelled: number;
  total_sales: number;
  amount_paid: number;
  amount_due: number;
  discount: number;
  cash_received: number;
  online_received: number;
}

export default async function SalesPage(props: {
  searchParams: Promise<{ search?: string; status?: string; page?: string; period?: string; from?: string; to?: string }>;
}) {
  const user = await requireShopAccess();
  const supabase = await createClient();
  const searchParams = await props.searchParams;
  const shopId = user.shop_id!;

  const search = sanitizeSearch(searchParams.search);
  const status = ['completed', 'cancelled'].includes(searchParams.status || '') ? searchParams.status! : '';
  const page = Math.max(1, Math.floor(Number(searchParams.page)) || 1);
  const perPage = 20;

  // Which days to show (Pakistan time). Default: today; a search with no
  // period looks through all bills so an old invoice can be found.
  const range = resolveSalesPeriod(
    searchParams.period || (search ? 'all' : 'today'),
    searchParams.from,
    searchParams.to
  );

  // Search matches the invoice number or the customer's name / phone
  let customerIds: string[] = [];
  if (search) {
    const { data: matches } = await supabase
      .from('customers')
      .select('id')
      .eq('shop_id', shopId)
      .or(`name.ilike.%${search}%,phone.ilike.%${search}%`)
      .limit(200);
    customerIds = (matches || []).map((c) => c.id);
  }

  let query = supabase
    .from('sales')
    .select(`
      id, shop_id, customer_id, invoice_number, subtotal, discount, total_amount,
      amount_paid, amount_due, payment_method, status, notes, created_by, created_at,
      customers(id, name, phone, address),
      sale_items(
        id, product_id, quantity, unit_price, total_price,
        products(name, model),
        imei_records(imei_number)
      )
    `, { count: 'exact' })
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false });

  if (range.start) query = query.gte('created_at', range.start);
  if (range.end) query = query.lt('created_at', range.end);
  if (status) query = query.eq('status', status);
  if (search) {
    query = customerIds.length
      ? query.or(`invoice_number.ilike.%${search}%,customer_id.in.(${customerIds.join(',')})`)
      : query.ilike('invoice_number', `%${search}%`);
  }

  const from = (page - 1) * perPage;
  query = query.range(from, from + perPage - 1);

  const [{ data: rawSales, count }, summary, { data: shop }, { data: billSettings }] = await Promise.all([
    query,
    getSalesSummary(supabase, shopId, range.start, range.end),
    supabase.from('shops').select('name, phone, address, city, logo_url').eq('id', shopId).maybeSingle(),
    supabase.from('shop_settings').select('*').eq('shop_id', shopId).maybeSingle(),
  ]);

  // Bill extras (SQL 023) in separate queries, so an older database still shows the list.
  const saleIds = (rawSales || []).map((s) => s.id);
  const [{ data: itemExtras }, { data: salePayments }, { data: returnedRows }] = saleIds.length
    ? await Promise.all([
        supabase.from('sale_items').select('id, imei_text, storage, color, pta_status').in('sale_id', saleIds),
        supabase.from('payments').select('sale_id, amount, payment_method, payment_type').in('payment_type', ['sale_payment', 'refund']).in('sale_id', saleIds),
        supabase.from('sale_items').select('id, returned_quantity').in('sale_id', saleIds),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const returnedById = new Map(((returnedRows || []) as { id: string; returned_quantity: number }[]).map((x) => [x.id, x.returned_quantity || 0]));
  const PTA: Record<string, string> = { pta: 'PTA', non_pta: 'Non PTA', jv: 'JV' };
  const extraById = new Map(
    ((itemExtras || []) as { id: string; imei_text: string | null; storage: string | null; color: string | null; pta_status: string | null }[]).map((x) => [x.id, x])
  );
  const paidBySale = new Map<string, { cash: number; online: number; refunded: number; method?: string }>();
  for (const p of (salePayments || []) as { sale_id: string; amount: number; payment_method: string; payment_type: string }[]) {
    const t = paidBySale.get(p.sale_id) || { cash: 0, online: 0, refunded: 0 };
    if (p.payment_type === 'refund') t.refunded += p.amount;
    else if (p.payment_method === 'cash') t.cash += p.amount;
    else {
      t.online += p.amount;
      t.method = p.payment_method;
    }
    paidBySale.set(p.sale_id, t);
  }

  const sales = (rawSales || []).map((s) => ({
    id: s.id,
    shop_id: s.shop_id,
    customer_id: s.customer_id,
    invoice_number: s.invoice_number,
    subtotal: s.subtotal,
    discount: s.discount,
    total_amount: s.total_amount,
    amount_paid: s.amount_paid,
    amount_due: s.amount_due,
    payment_method: s.payment_method,
    status: s.status,
    notes: s.notes,
    created_by: s.created_by,
    created_at: s.created_at,
    customer: (s.customers as unknown as Customer) || undefined,
    cash_paid: paidBySale.get(s.id)?.cash,
    online_paid: paidBySale.get(s.id)?.online,
    online_method: paidBySale.get(s.id)?.method,
    refunded: paidBySale.get(s.id)?.refunded || 0,
    sale_items: ((s.sale_items || []) as unknown as {
      id: string;
      product_id: string;
      quantity: number;
      unit_price: number;
      total_price: number;
      products?: { name: string; model: string | null } | null;
      imei_records?: { imei_number: string } | null;
    }[]).map((item) => ({
      id: item.id,
      product_id: item.product_id,
      quantity: item.quantity,
      unit_price: item.unit_price,
      total_price: item.total_price,
      product: item.products || null,
      imei: item.imei_records?.imei_number || extraById.get(item.id)?.imei_text || null,
      returned_quantity: returnedById.get(item.id) || 0,
      details:
        [extraById.get(item.id)?.storage, extraById.get(item.id)?.color, PTA[extraById.get(item.id)?.pta_status || '']]
          .filter(Boolean)
          .join(' · ') || null,
    })),
  }));

  const totalPages = Math.ceil((count || 0) / perPage);

  return (
    <SalesClient
      sales={sales}
      summary={summary}
      period={range.period}
      fromDate={range.from}
      toDate={range.to}
      todayDate={pktTodayDateStr()}
      userRole={user.role}
      currentPage={page}
      totalPages={totalPages}
      totalCount={count || 0}
      search={search}
      statusFilter={status}
      shopName={shop?.name || 'ShopFlow Mobile'}
      shopPhone={shop?.phone || null}
      shopLogoUrl={shop?.logo_url || null}
      shopCity={shop?.city || null}
      headerNote={billSettings?.receipt_header || null}
      footerNote={billSettings?.receipt_footer || null}
      shopPhones={(billSettings as { receipt_phones?: string | null } | null)?.receipt_phones || null}
      billStyle={((billSettings as { receipt_style?: string } | null)?.receipt_style === 'tax' ? 'tax' : 'shop')}
      taxNtn={(billSettings as { tax_ntn?: string | null } | null)?.tax_ntn || null}
      taxStrn={(billSettings as { tax_strn?: string | null } | null)?.tax_strn || null}
      shopAddress={shop?.address || null}
    />
  );
}

/**
 * Period totals. Uses the sales_period_summary() database function
 * (migration 020) — one exact query whatever the number of bills. Until
 * that migration is applied, falls back to adding up the rows here.
 */
async function getSalesSummary(
  supabase: Awaited<ReturnType<typeof createClient>>,
  shopId: string,
  start: string | null,
  end: string | null
): Promise<SalesSummary> {
  const { data, error } = await supabase.rpc('sales_period_summary', { p_start: start, p_end: end });
  const row = Array.isArray(data) ? data[0] : data;
  if (!error && row) {
    return {
      bills: Number(row.bills) || 0,
      cancelled: Number(row.cancelled) || 0,
      total_sales: Number(row.total_sales) || 0,
      amount_paid: Number(row.amount_paid) || 0,
      amount_due: Number(row.amount_due) || 0,
      discount: Number(row.discount) || 0,
      cash_received: Number(row.cash_received) || 0,
      online_received: Number(row.online_received) || 0,
    };
  }

  type Row = { total_amount: number; amount_paid: number; amount_due: number; discount: number; payment_method: string; status: string };
  const rows = await fetchAllRows<Row>(() => {
    let q = supabase
      .from('sales')
      .select('total_amount, amount_paid, amount_due, discount, payment_method, status')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: true });
    if (start) q = q.gte('created_at', start);
    if (end) q = q.lt('created_at', end);
    return q;
  });
  const out: SalesSummary = { bills: 0, cancelled: 0, total_sales: 0, amount_paid: 0, amount_due: 0, discount: 0, cash_received: 0, online_received: 0 };
  for (const r of rows) {
    if (r.status === 'cancelled') {
      out.cancelled += 1;
      continue;
    }
    if (r.status !== 'completed') continue;
    out.bills += 1;
    out.total_sales += r.total_amount || 0;
    out.amount_paid += r.amount_paid || 0;
    out.amount_due += r.amount_due || 0;
    out.discount += r.discount || 0;
    if (r.payment_method === 'cash') out.cash_received += r.amount_paid || 0;
    else out.online_received += r.amount_paid || 0;
  }
  return out;
}
