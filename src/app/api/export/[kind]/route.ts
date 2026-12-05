import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/queries';
import { toCsv } from '@/lib/sheet-parse';
import { pktDateStamp } from '@/lib/time';

export const dynamic = 'force-dynamic';

const rs = (p: number | null | undefined) => Math.round((p || 0) / 100);
const pkt = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Karachi' });

/** Owner / manager download of the shop's own data as CSV (opens in Excel). RLS keeps it to this shop. */
export async function GET(_req: Request, ctx: { params: Promise<{ kind: string }> }) {
  const user = await getAuthUser();
  if (!user.shop_id || (user.role !== 'shop_owner' && user.role !== 'manager')) {
    return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  }
  const { kind } = await ctx.params;
  const supabase = await createClient();
  const shopId = user.shop_id;
  let rows: (string | number | null)[][] = [];

  if (kind === 'products') {
    const data = await fetchAllRows<Record<string, unknown>>(() =>
      supabase.from('products').select('*, brands(name), product_categories(name)').eq('shop_id', shopId).order('name')
    );
    rows = [['Name', 'Type', 'Brand', 'Category', 'Model', 'Storage', 'RAM', 'Colour', 'PTA', 'Condition', 'Warranty', 'Sale Price', 'Cost Price', 'Stock', 'Active']];
    for (const p of data) {
      const one = (x: unknown) => (Array.isArray(x) ? x[0] : x) as { name?: string } | null;
      rows.push([
        p.name as string, p.is_imei_tracked ? 'Phone' : 'Accessory', one(p.brands)?.name || '', one(p.product_categories)?.name || '',
        (p.model as string) || '', (p.storage as string) || '', (p.ram as string) || '', (p.color as string) || '',
        ({ pta: 'PTA', non_pta: 'Non PTA', jv: 'JV' } as Record<string, string>)[(p.pta_status as string) || ''] || '',
        (p.condition as string) || '', (p.warranty as string) || '', rs(p.sale_price as number), rs(p.purchase_price as number),
        p.stock_quantity as number, p.is_active ? 'Yes' : 'No',
      ]);
    }
  } else if (kind === 'imeis') {
    const data = await fetchAllRows<{ imei_number: string; status: string; created_at: string; products: { name: string } | null }>(() =>
      supabase.from('imei_records').select('imei_number, status, created_at, products(name)').eq('shop_id', shopId).order('created_at')
    );
    rows = [['IMEI', 'Product', 'Status', 'Added']];
    for (const r of data) rows.push([r.imei_number, (Array.isArray(r.products) ? r.products[0] : r.products)?.name || '', r.status, pkt(r.created_at)]);
  } else if (kind === 'customers') {
    const data = await fetchAllRows<{ name: string; phone: string; address: string | null; created_at: string }>(() =>
      supabase.from('customers').select('name, phone, address, created_at').eq('shop_id', shopId).order('name')
    );
    rows = [['Name', 'Phone', 'Address', 'Added']];
    for (const c of data) rows.push([c.name, c.phone, c.address || '', pkt(c.created_at)]);
  } else if (kind === 'sales') {
    type SaleRow = {
      invoice_number: string; created_at: string; status: string; payment_method: string; total_amount: number; discount: number;
      customers: { name: string; phone: string } | null;
      sale_items: { quantity: number; unit_price: number; total_price: number; products: { name: string } | null; imei_records: { imei_number: string } | null }[];
    };
    const data = await fetchAllRows<SaleRow>(() =>
      supabase
        .from('sales')
        .select('invoice_number, created_at, status, payment_method, total_amount, discount, customers(name, phone), sale_items(quantity, unit_price, total_price, products(name), imei_records(imei_number))')
        .eq('shop_id', shopId)
        .order('created_at')
    );
    rows = [['Date', 'Invoice', 'Status', 'Customer', 'Phone', 'Item', 'IMEI', 'Qty', 'Price', 'Line Total', 'Bill Discount', 'Bill Total', 'Payment']];
    for (const s of data) {
      const c = Array.isArray(s.customers) ? s.customers[0] : s.customers;
      for (const it of s.sale_items || []) {
        const prod = Array.isArray(it.products) ? it.products[0] : it.products;
        const im = Array.isArray(it.imei_records) ? it.imei_records[0] : it.imei_records;
        rows.push([pkt(s.created_at), s.invoice_number, s.status, c?.name || 'Walk-in', c?.phone || '', prod?.name || '', im?.imei_number || '', it.quantity, rs(it.unit_price), rs(it.total_price), rs(s.discount), rs(s.total_amount), s.payment_method]);
      }
    }
  } else {
    return NextResponse.json({ error: 'Unknown export' }, { status: 404 });
  }

  return new NextResponse(toCsv(rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="shopflow-${kind}-${pktDateStamp()}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
