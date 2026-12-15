import 'server-only';
import { fetchAllRows } from '@/lib/supabase/queries';
import type { SheetTable, Cell } from '@/lib/xlsx-write';
import { hasUnitCost, itemUnitCost } from '@/lib/sale-cost';

export type ExportKind = 'all' | 'bills' | 'sales' | 'products' | 'imeis' | 'customers' | 'purchases' | 'phone_buys' | 'suppliers' | 'expenses' | 'returns' | 'day_closings';
/** Sheets in the "everything" workbook, in order. */
export const ALL_SHEETS: Exclude<ExportKind, 'all'>[] = ['bills', 'sales', 'products', 'imeis', 'customers', 'purchases', 'phone_buys', 'suppliers', 'expenses', 'returns', 'day_closings'];

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any;
type Row = Record<string, any>;

const rs = (p: unknown) => Math.round((Number(p) || 0) / 100);
const pkt = (iso: unknown) =>
  iso ? new Date(String(iso)).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }) : '';
const dmy = (d: unknown) => {
  if (!d) return '';
  const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : pkt(d);
};
const one = (x: unknown) => (Array.isArray(x) ? x[0] : x) as Row | null;
const words = (s: unknown) => (s ? String(s).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '');
const METHOD: Record<string, string> = { cash: 'Cash', easypaisa: 'EasyPaisa', jazzcash: 'JazzCash', bank_transfer: 'Bank', card: 'Card', other: 'Other' };
const method = (m: unknown) => METHOD[String(m || '')] || words(m);
const PTA: Record<string, string> = { pta: 'PTA', non_pta: 'Non PTA', jv: 'JV' };

async function all(build: () => any): Promise<Row[]> {
  return fetchAllRows<Row>(build, { silent: true });
}

/** id → staff name (empty map if names cannot be read). */
async function staffNames(db: Db, ids: unknown[]): Promise<Map<string, string>> {
  const list = [...new Set(ids.filter(Boolean).map(String))];
  const map = new Map<string, string>();
  for (let i = 0; i < list.length; i += 200) {
    const { data } = await db.from('profiles').select('id, full_name, email').in('id', list.slice(i, i + 200));
    for (const p of (data as Row[]) || []) map.set(p.id, p.full_name || p.email || '');
  }
  return map;
}

async function salesWithPayments(db: Db, shopId: string) {
  const uc = (await hasUnitCost(db)) ? 'unit_cost, ' : '';
  const sales = await all(() =>
    db
      .from('sales')
      .select(`id, invoice_number, created_at, status, payment_method, subtotal, discount, total_amount, amount_paid, notes, created_by, customers(name, phone), sale_items(${uc}quantity, returned_quantity, unit_price, total_price, imei_text, storage, color, pta_status, products(name, purchase_price, brands(name)), imei_records(imei_number))`)
      .eq('shop_id', shopId)
      .order('created_at')
  );
  const pays = await all(() => db.from('payments').select('sale_id, amount, payment_method, payment_type').eq('shop_id', shopId).eq('payment_type', 'sale_payment'));
  const bySale = new Map<string, { cash: number; online: number; methods: Set<string> }>();
  for (const p of pays) {
    if (!p.sale_id) continue;
    const e = bySale.get(p.sale_id) || { cash: 0, online: 0, methods: new Set<string>() };
    if (p.payment_method === 'cash') e.cash += Number(p.amount) || 0;
    else {
      e.online += Number(p.amount) || 0;
      e.methods.add(method(p.payment_method));
    }
    bySale.set(p.sale_id, e);
  }
  const staff = await staffNames(db, sales.map((s) => s.created_by));
  return { sales, bySale, staff };
}

/** One sheet of a shop's data. Every query is filtered by shopId. */
export async function buildExportTable(db: Db, shopId: string, kind: string): Promise<SheetTable | null> {
  if (kind === 'bills') {
    const { sales, bySale, staff } = await salesWithPayments(db, shopId);
    const rows: Cell[][] = sales.map((s) => {
      const c = one(s.customers);
      const p = bySale.get(s.id);
      const items = (s.sale_items as Row[]) || [];
      const cash = p ? p.cash : s.payment_method === 'cash' ? s.amount_paid ?? s.total_amount : 0;
      const online = p ? p.online : s.payment_method !== 'cash' ? s.amount_paid ?? s.total_amount : 0;
      return [
        pkt(s.created_at), s.invoice_number, s.status === 'cancelled' ? 'Cancelled' : 'Completed', c?.name || 'Walk-in', c?.phone || '',
        items.reduce((a, it) => a + (Number(it.quantity) || 0), 0), rs(s.subtotal), rs(s.discount), rs(s.total_amount), rs(cash), rs(online),
        p && p.methods.size ? [...p.methods].join(' + ') : s.payment_method === 'cash' ? '' : method(s.payment_method), staff.get(s.created_by) || '', s.notes || '',
      ];
    });
    return {
      name: 'Bills', title: 'Bills (one row per bill)',
      columns: [
        { header: 'Date & Time' }, { header: 'Invoice No.' }, { header: 'Status' }, { header: 'Customer' }, { header: 'Customer Phone' },
        { header: 'Items', type: 'int', total: true }, { header: 'Subtotal', type: 'money', total: true }, { header: 'Discount', type: 'money', total: true },
        { header: 'Bill Total', type: 'money', total: true }, { header: 'Cash', type: 'money', total: true }, { header: 'Online', type: 'money', total: true },
        { header: 'Online Method' }, { header: 'Sold By' }, { header: 'Notes', width: 30 },
      ],
      rows,
    };
  }

  if (kind === 'sales') {
    const { sales, staff } = await salesWithPayments(db, shopId);
    const rows: Cell[][] = [];
    for (const s of sales) {
      const c = one(s.customers);
      for (const it of (s.sale_items as Row[]) || []) {
        const prod = one(it.products);
        const im = one(it.imei_records);
        const cost = itemUnitCost(it);
        const qty = Number(it.quantity) || 0;
        rows.push([
          pkt(s.created_at), s.invoice_number, s.status === 'cancelled' ? 'Cancelled' : 'Completed', c?.name || 'Walk-in', c?.phone || '',
          prod?.name || '', one(prod?.brands)?.name || '', im?.imei_number || it.imei_text || '', it.storage || '', it.color || '', PTA[it.pta_status] || '',
          qty, Number(it.returned_quantity) || 0, rs(it.unit_price), rs(it.total_price), cost ? rs(cost * qty) : null, cost ? rs(Number(it.total_price) - cost * qty) : null,
          staff.get(s.created_by) || '',
        ]);
      }
    }
    return {
      name: 'Sold Items', title: 'Sold items (one row per item on a bill)',
      columns: [
        { header: 'Date & Time' }, { header: 'Invoice No.' }, { header: 'Status' }, { header: 'Customer' }, { header: 'Customer Phone' },
        { header: 'Item' }, { header: 'Brand' }, { header: 'IMEI' }, { header: 'Storage' }, { header: 'Colour' }, { header: 'PTA' },
        { header: 'Qty', type: 'int', total: true }, { header: 'Returned', type: 'int', total: true }, { header: 'Price', type: 'money' },
        { header: 'Line Total', type: 'money', total: true }, { header: 'Cost', type: 'money', total: true }, { header: 'Profit', type: 'money', total: true },
        { header: 'Sold By' },
      ],
      rows,
    };
  }

  if (kind === 'products') {
    const data = await all(() => db.from('products').select('*, brands(name), product_categories(name)').eq('shop_id', shopId).order('name'));
    const rows: Cell[][] = data.map((p) => {
      const sale = Number(p.sale_price) || 0;
      const cost = Number(p.purchase_price) || 0;
      const stock = Number(p.stock_quantity) || 0;
      return [
        p.name, p.is_imei_tracked ? 'Phone' : 'Accessory', one(p.brands)?.name || '', one(p.product_categories)?.name || '', p.model || '',
        p.storage || '', p.ram || '', p.color || '', p.is_imei_tracked ? PTA[p.pta_status] || '' : '', words(p.condition), p.warranty || '',
        rs(sale), cost ? rs(cost) : null, cost ? rs(sale - cost) : null, stock, cost ? rs(cost * stock) : null, rs(sale * stock),
        Number(p.low_stock_threshold) || 0, stock <= 0 ? 'Out of stock' : stock <= (Number(p.low_stock_threshold) || 0) ? 'Low' : 'OK',
        p.is_active ? 'Active' : 'Hidden', p.notes || '', dmy(p.created_at),
      ];
    });
    return {
      name: 'Stock', title: 'Stock / products',
      columns: [
        { header: 'Product Name' }, { header: 'Type' }, { header: 'Brand' }, { header: 'Category' }, { header: 'Model' },
        { header: 'Storage' }, { header: 'RAM' }, { header: 'Colour' }, { header: 'PTA' }, { header: 'Condition' }, { header: 'Warranty' },
        { header: 'Sale Price', type: 'money' }, { header: 'Cost Price', type: 'money' }, { header: 'Profit / Piece', type: 'money' },
        { header: 'Stock', type: 'int', total: true }, { header: 'Stock Value (cost)', type: 'money', total: true }, { header: 'Stock Value (sale)', type: 'money', total: true },
        { header: 'Low Stock At', type: 'int' }, { header: 'Stock Status' }, { header: 'Active' }, { header: 'Note', width: 30 }, { header: 'Added On' },
      ],
      rows,
    };
  }

  if (kind === 'imeis') {
    const data = await all(() => db.from('imei_records').select('imei_number, status, created_at, updated_at, products(name, storage, color, pta_status, brands(name))').eq('shop_id', shopId).order('created_at'));
    const rows: Cell[][] = data.map((r) => {
      const p = one(r.products);
      return [r.imei_number, p?.name || '', one(p?.brands)?.name || '', p?.storage || '', p?.color || '', PTA[p?.pta_status] || '', r.status === 'in_stock' ? 'In stock' : words(r.status), pkt(r.created_at), r.status === 'sold' ? pkt(r.updated_at) : ''];
    });
    return {
      name: 'IMEIs', title: 'IMEI numbers',
      columns: [{ header: 'IMEI' }, { header: 'Product' }, { header: 'Brand' }, { header: 'Storage' }, { header: 'Colour' }, { header: 'PTA' }, { header: 'Status' }, { header: 'Added On' }, { header: 'Sold On' }],
      rows,
    };
  }

  if (kind === 'customers') {
    const data = await all(() => db.from('customers').select('id, name, phone, email, address, notes, created_at').eq('shop_id', shopId).order('name'));
    const sales = await all(() => db.from('sales').select('customer_id, total_amount, created_at, status').eq('shop_id', shopId).not('customer_id', 'is', null));
    const agg = new Map<string, { n: number; total: number; last: string }>();
    for (const s of sales) {
      if (s.status === 'cancelled') continue;
      const e = agg.get(s.customer_id) || { n: 0, total: 0, last: '' };
      e.n++;
      e.total += Number(s.total_amount) || 0;
      if (s.created_at > e.last) e.last = s.created_at;
      agg.set(s.customer_id, e);
    }
    const rows: Cell[][] = data.map((c) => {
      const a = agg.get(c.id);
      return [c.name, c.phone || '', c.email || '', c.address || '', a?.n || 0, rs(a?.total || 0), a?.last ? dmy(a.last.slice(0, 10)) : '', c.notes || '', dmy(c.created_at)];
    });
    return {
      name: 'Customers', title: 'Customers',
      columns: [
        { header: 'Name' }, { header: 'Phone' }, { header: 'Email' }, { header: 'Address', width: 30 }, { header: 'Bills', type: 'int', total: true },
        { header: 'Total Bought', type: 'money', total: true }, { header: 'Last Bill' }, { header: 'Notes', width: 30 }, { header: 'Added On' },
      ],
      rows,
    };
  }

  if (kind === 'purchases') {
    const data = await all(() => db.from('purchases').select('*, suppliers(name, phone), purchase_items(quantity, unit_price, total_price, products(name, brands(name)))').eq('shop_id', shopId).order('created_at'));
    const staff = await staffNames(db, data.map((p) => p.created_by));
    const rows: Cell[][] = [];
    for (const pu of data) {
      const sup = one(pu.suppliers);
      for (const it of (pu.purchase_items as Row[]) || []) {
        const prod = one(it.products);
        rows.push([dmy(pu.purchase_date || pu.created_at), sup?.name || '', sup?.phone || '', prod?.name || '', one(prod?.brands)?.name || '', Number(it.quantity) || 0, rs(it.unit_price), rs(it.total_price), rs(pu.total_amount), staff.get(pu.created_by) || '', pu.notes || '']);
      }
    }
    return {
      name: 'Stock In', title: 'Stock In (goods bought from suppliers)',
      columns: [
        { header: 'Date' }, { header: 'Supplier' }, { header: 'Supplier Phone' }, { header: 'Item' }, { header: 'Brand' }, { header: 'Qty', type: 'int', total: true },
        { header: 'Unit Cost', type: 'money' }, { header: 'Line Total', type: 'money', total: true }, { header: 'Bill Total', type: 'money' }, { header: 'Entered By' }, { header: 'Notes', width: 30 },
      ],
      rows,
    };
  }

  if (kind === 'phone_buys') {
    const { data, error } = await db.from('customer_buys').select('*').eq('shop_id', shopId).order('created_at').limit(20000);
    if (error) throw error;
    const list = (data as Row[]) || [];
    const staff = await staffNames(db, list.map((b) => b.created_by));
    const imeis = new Map<string, string>();
    for (let i = 0; i < list.length; i += 300) {
      const { data: st } = await db.from('imei_records').select('imei_number, status').eq('shop_id', shopId).in('imei_number', list.slice(i, i + 300).map((b) => b.imei_number));
      for (const r of (st as Row[]) || []) imeis.set(r.imei_number, r.status);
    }
    const cnic = (c: unknown) => (typeof c === 'string' && c.length === 13 ? `${c.slice(0, 5)}-${c.slice(5, 12)}-${c.slice(12)}` : (c as string) || '');
    const rows: Cell[][] = list.map((b) => [
      pkt(b.created_at), b.phone_name, b.imei_number, b.seller_name, cnic(b.seller_cnic), b.seller_phone || '', b.seller_address || '',
      rs(b.price_paid), method(b.payment_method), imeis.get(b.imei_number) === 'in_stock' ? 'In stock' : words(imeis.get(b.imei_number)), staff.get(b.created_by) || '', b.notes || '',
    ]);
    return {
      name: 'Phone Buys', title: 'Phones bought from customers',
      columns: [
        { header: 'Date & Time' }, { header: 'Phone' }, { header: 'IMEI' }, { header: 'Seller Name' }, { header: 'Seller CNIC' }, { header: 'Seller Mobile' },
        { header: 'Seller Address', width: 30 }, { header: 'Paid', type: 'money', total: true }, { header: 'Paid By' }, { header: 'Status' }, { header: 'Bought By' }, { header: 'Note', width: 30 },
      ],
      rows,
    };
  }

  if (kind === 'suppliers') {
    const data = await all(() => db.from('suppliers').select('*').eq('shop_id', shopId).order('name'));
    const buys = await all(() => db.from('purchases').select('supplier_id, total_amount').eq('shop_id', shopId));
    const agg = new Map<string, { n: number; total: number }>();
    for (const b of buys) {
      if (!b.supplier_id) continue;
      const e = agg.get(b.supplier_id) || { n: 0, total: 0 };
      e.n++;
      e.total += Number(b.total_amount) || 0;
      agg.set(b.supplier_id, e);
    }
    const rows: Cell[][] = data.map((x) => {
      const a = agg.get(x.id);
      return [x.name, x.company || '', x.phone || '', x.email || '', x.address || '', a?.n || 0, rs(a?.total || 0), x.is_active === false ? 'No' : 'Yes', x.notes || '', dmy(x.created_at)];
    });
    return {
      name: 'Suppliers', title: 'Suppliers',
      columns: [
        { header: 'Name' }, { header: 'Company' }, { header: 'Phone' }, { header: 'Email' }, { header: 'Address', width: 30 }, { header: 'Stock In Bills', type: 'int', total: true },
        { header: 'Total Bought', type: 'money', total: true }, { header: 'Active' }, { header: 'Notes', width: 30 }, { header: 'Added On' },
      ],
      rows,
    };
  }

  if (kind === 'expenses') {
    const data = await all(() => db.from('expenses').select('*, expense_categories(name)').eq('shop_id', shopId).order('expense_date'));
    const staff = await staffNames(db, data.map((e) => e.created_by));
    const rows: Cell[][] = data.map((e) => [dmy(e.expense_date), one(e.expense_categories)?.name || '', e.description || '', rs(e.amount), method(e.payment_method || 'cash'), staff.get(e.created_by) || '', e.notes || '']);
    return {
      name: 'Expenses', title: 'Expenses',
      columns: [{ header: 'Date' }, { header: 'Category' }, { header: 'Description', width: 34 }, { header: 'Amount', type: 'money', total: true }, { header: 'Paid By' }, { header: 'Entered By' }, { header: 'Notes', width: 30 }],
      rows,
    };
  }

  if (kind === 'returns') {
    const data = await all(() => db.from('sale_returns').select('*, sales(invoice_number), sale_return_items(quantity, amount, products(name), imei_records(imei_number))').eq('shop_id', shopId).order('created_at'));
    const staff = await staffNames(db, data.map((r) => r.created_by));
    const rows: Cell[][] = [];
    for (const r of data) {
      for (const it of (r.sale_return_items as Row[]) || []) {
        rows.push([pkt(r.created_at), one(r.sales)?.invoice_number || '', one(it.products)?.name || '', one(it.imei_records)?.imei_number || '', Number(it.quantity) || 0, rs(it.amount), rs(r.refund_amount), method(r.refund_method), r.reason || '', staff.get(r.created_by) || '']);
      }
    }
    return {
      name: 'Returns', title: 'Returns',
      columns: [
        { header: 'Date & Time' }, { header: 'Invoice No.' }, { header: 'Item' }, { header: 'IMEI' }, { header: 'Qty', type: 'int', total: true }, { header: 'Item Value', type: 'money', total: true },
        { header: 'Refund (bill)', type: 'money' }, { header: 'Refund Method' }, { header: 'Reason', width: 30 }, { header: 'Done By' },
      ],
      rows,
    };
  }

  if (kind === 'day_closings') {
    const data = await all(() => db.from('day_closings').select('*').eq('shop_id', shopId).order('business_date'));
    const staff = await staffNames(db, data.map((d) => d.closed_by));
    const rows: Cell[][] = data.map((d) => [
      dmy(d.business_date), Number(d.bills) || 0, rs(d.total_sales), rs(d.cash_received), rs(d.online_received), rs(d.cash_expenses), rs(d.opening_cash),
      rs(d.expected_cash), rs(d.counted_cash), rs(d.difference), staff.get(d.closed_by) || '', d.notes || '',
    ]);
    return {
      name: 'Day Closing', title: 'Day closing (cash count)',
      columns: [
        { header: 'Date' }, { header: 'Bills', type: 'int', total: true }, { header: 'Sale', type: 'money', total: true }, { header: 'Cash In', type: 'money', total: true },
        { header: 'Online In', type: 'money', total: true }, { header: 'Cash Expenses', type: 'money', total: true }, { header: 'Opening Cash', type: 'money' },
        { header: 'Expected Cash', type: 'money' }, { header: 'Counted Cash', type: 'money' }, { header: 'Difference', type: 'money', total: true }, { header: 'Closed By' }, { header: 'Notes', width: 30 },
      ],
      rows,
    };
  }

  return null;
}

/** Every sheet; a sheet whose table is missing in this database is skipped. */
export async function buildAllTables(db: Db, shopId: string): Promise<SheetTable[]> {
  const out: SheetTable[] = [];
  for (const k of ALL_SHEETS) {
    try {
      const t = await buildExportTable(db, shopId, k);
      if (t) out.push(t);
    } catch {
      /* table not in this database yet */
    }
  }
  return out;
}

/** First sheet of the full workbook: what is inside. */
export function summaryTable(shopName: string, tables: SheetTable[]): SheetTable {
  return {
    name: 'Summary', title: `${shopName} · ShopFlow data`,
    columns: [{ header: 'Sheet', width: 18 }, { header: 'What is inside', width: 48 }, { header: 'Rows', type: 'int', width: 10 }],
    rows: tables.map((t) => [t.name, t.title, t.rows.length]),
  };
}
