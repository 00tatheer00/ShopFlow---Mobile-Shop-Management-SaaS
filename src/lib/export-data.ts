import 'server-only';
import { fetchAllRows } from '@/lib/supabase/queries';

export type ExportKind = 'sales' | 'products' | 'imeis' | 'customers';
export const EXPORT_KINDS: ExportKind[] = ['sales', 'products', 'imeis', 'customers'];
/** Extra files that only go in the monthly backup zip. */
export type BackupKind = ExportKind | 'expenses' | 'suppliers' | 'purchases' | 'returns' | 'day_closings';

const rs = (p: number | null | undefined) => Math.round((p || 0) / 100);
const pkt = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Karachi' });

/**
 * One shop's data as rows for a CSV (header row first). Used by the owner's
 * download (RLS client) and the monthly backup email (service client).
 * Every query is filtered by shopId.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function buildExportRows(supabase: any, shopId: string, kind: string): Promise<(string | number | null)[][] | null> {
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
  } else if (kind === 'expenses') {
    const data = await fetchAllRows<Record<string, unknown>>(() =>
      supabase.from('expenses').select('*, expense_categories(name)').eq('shop_id', shopId).order('expense_date')
    );
    rows = [['Date', 'Category', 'Description', 'Amount', 'Paid by']];
    for (const e of data) {
      const cat = (Array.isArray(e.expense_categories) ? e.expense_categories[0] : e.expense_categories) as { name?: string } | null;
      rows.push([e.expense_date as string, cat?.name || '', (e.description as string) || '', rs(e.amount as number), (e.payment_method as string) || 'cash']);
    }
  } else if (kind === 'suppliers') {
    const data = await fetchAllRows<Record<string, unknown>>(() => supabase.from('suppliers').select('*').eq('shop_id', shopId).order('name'));
    rows = [['Name', 'Company', 'Phone', 'Email', 'Address', 'Notes', 'Active']];
    for (const x of data) rows.push([x.name as string, (x.company as string) || '', (x.phone as string) || '', (x.email as string) || '', (x.address as string) || '', (x.notes as string) || '', x.is_active === false ? 'No' : 'Yes']);
  } else if (kind === 'purchases') {
    const data = await fetchAllRows<Record<string, unknown>>(() =>
      supabase.from('purchases').select('*, suppliers(name), purchase_items(quantity, unit_price, total_price, products(name))').eq('shop_id', shopId).order('created_at')
    );
    rows = [['Date', 'Supplier', 'Item', 'Qty', 'Cost', 'Line Total', 'Bill Total', 'Notes']];
    const one = (x: unknown) => (Array.isArray(x) ? x[0] : x) as { name?: string } | null;
    for (const pu of data) {
      for (const it of (pu.purchase_items as Record<string, unknown>[]) || []) {
        rows.push([(pu.purchase_date as string) || pkt(pu.created_at as string), one(pu.suppliers)?.name || '', one(it.products)?.name || '', it.quantity as number, rs(it.unit_price as number), rs(it.total_price as number), rs(pu.total_amount as number), (pu.notes as string) || '']);
      }
    }
  } else if (kind === 'returns') {
    const data = await fetchAllRows<Record<string, unknown>>(() =>
      supabase.from('sale_returns').select('*, sales(invoice_number), sale_return_items(quantity, amount, products(name))').eq('shop_id', shopId).order('created_at')
    );
    rows = [['Date', 'Invoice', 'Item', 'Qty', 'Item Value', 'Refund', 'Refund Method', 'Reason']];
    const one = (x: unknown) => (Array.isArray(x) ? x[0] : x) as { name?: string; invoice_number?: string } | null;
    for (const r of data) {
      for (const it of (r.sale_return_items as Record<string, unknown>[]) || []) {
        rows.push([pkt(r.created_at as string), one(r.sales)?.invoice_number || '', one(it.products)?.name || '', it.quantity as number, rs(it.amount as number), rs(r.refund_amount as number), (r.refund_method as string) || '', (r.reason as string) || '']);
      }
    }
  } else if (kind === 'day_closings') {
    const data = await fetchAllRows<Record<string, unknown>>(() => supabase.from('day_closings').select('*').eq('shop_id', shopId).order('business_date'));
    rows = [['Date', 'Bills', 'Sale', 'Cash In', 'Online In', 'Cash Expenses', 'Opening Cash', 'Expected Cash', 'Counted Cash', 'Difference', 'Notes']];
    for (const d of data) {
      rows.push([d.business_date as string, d.bills as number, rs(d.total_sales as number), rs(d.cash_received as number), rs(d.online_received as number), rs(d.cash_expenses as number), rs(d.opening_cash as number), rs(d.expected_cash as number), rs(d.counted_cash as number), rs(d.difference as number), (d.notes as string) || '']);
    }
  } else {
    return null;
  }
  return rows;

}
