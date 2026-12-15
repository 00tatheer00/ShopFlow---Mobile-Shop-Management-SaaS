import type { Metadata } from 'next';
import Link from 'next/link';
import { ScanLine, ShieldCheck, ShieldAlert, Search, Smartphone } from 'lucide-react';
import { requireShopAccess } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { PageHeader } from '@/components/ui/kit';
import { formatPKR } from '@/lib/types';
import { nowMs } from '@/lib/time';

export const metadata: Metadata = { title: 'IMEI Check' };

/** "7 days check" -> 7 days, "6 months" -> 6 months, "1 year"/"Official" -> 12 months */
function warrantyEnd(soldAt: string, warranty: string | null): Date | null {
  if (!warranty) return null;
  const w = warranty.toLowerCase();
  const d = new Date(soldAt);
  const n = Number((w.match(/\d+/) || ['1'])[0]);
  if (w.includes('day')) d.setDate(d.getDate() + n);
  else if (w.includes('month')) d.setMonth(d.getMonth() + n);
  else if (w.includes('year')) d.setFullYear(d.getFullYear() + n);
  else if (w.includes('official')) d.setFullYear(d.getFullYear() + 1);
  else return null;
  return d;
}

const pkt = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' });

type ImeiRow = { id: string; imei_number: string; status: string; created_at: string; product_id: string };
type ProductRow = { id: string; name: string; warranty?: string | null; image_url?: string | null; storage?: string | null; color?: string | null };
type SoldRow = {
  imei_record_id: string;
  unit_price: number;
  sales: { id: string; invoice_number: string; created_at: string; status: string; customers: { name: string; phone: string } | null } | null;
};

export default async function ImeiCheckPage(props: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireShopAccess();
  const supabase = await createClient();
  const q = ((await props.searchParams).q || '').replace(/\D/g, '').slice(0, 15);

  let rows: ImeiRow[] = [];
  const products = new Map<string, ProductRow>();
  const sold = new Map<string, SoldRow>();
  // Latest purchase from a customer per IMEI (owner/manager only, SQL 029)
  const bought = new Map<string, { seller_name: string; seller_cnic: string | null; seller_phone: string | null; price_paid: number; created_at: string; id: string }>();
  if (q.length >= 4) {
    const { data } = await supabase
      .from('imei_records')
      .select('id, imei_number, status, created_at, product_id')
      .eq('shop_id', user.shop_id!)
      .ilike('imei_number', q.length === 15 ? q : `%${q}%`)
      .limit(10);
    rows = (data || []) as ImeiRow[];
    if (rows.length) {
      const [{ data: prods }, { data: sales }] = await Promise.all([
        supabase.from('products').select('*').in('id', [...new Set(rows.map((r) => r.product_id))]),
        supabase
          .from('sale_items')
          .select('imei_record_id, unit_price, sales!inner(id, invoice_number, created_at, status, shop_id, customers(name, phone))')
          .eq('sales.shop_id', user.shop_id!)
          .in('imei_record_id', rows.map((r) => r.id))
          .order('id', { ascending: false }),
      ]);
      for (const p of (prods || []) as ProductRow[]) products.set(p.id, p);
      const { data: buys } = await supabase
        .from('customer_buys')
        .select('id, imei_number, seller_name, seller_cnic, seller_phone, price_paid, created_at')
        .eq('shop_id', user.shop_id!)
        .in('imei_number', rows.map((r) => r.imei_number))
        .order('created_at', { ascending: true });
      for (const b of (buys || []) as { id: string; imei_number: string; seller_name: string; seller_cnic: string | null; seller_phone: string | null; price_paid: number; created_at: string }[]) bought.set(b.imei_number, b);
      for (const s of (sales || []) as unknown as SoldRow[]) {
        const sale = Array.isArray(s.sales) ? s.sales[0] : s.sales;
        const prev = sold.get(s.imei_record_id);
        const prevSale = prev && (Array.isArray(prev.sales) ? prev.sales[0] : prev.sales);
        if (!prevSale || (sale && sale.created_at > prevSale.created_at)) sold.set(s.imei_record_id, { ...s, sales: sale });
      }
    }
  }
  const now = nowMs();

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader title="IMEI Check" ur="آئی ایم ای آئی چیک" icon={ScanLine} tone="sky" description={<>Scan or type an IMEI to see when it was sold, to whom, and the warranty left.</>} />

      <form className="panel flex gap-2 p-3" action="/products/imei">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input name="q" defaultValue={q} inputMode="numeric" autoFocus placeholder="Scan or type IMEI (last 4+ digits)" className="field h-12 pl-10 font-mono text-lg" />
        </div>
        <button type="submit" className="btn btn-primary h-12">Check</button>
      </form>

      {q.length >= 4 && rows.length === 0 && (
        <div className="panel p-8 text-center">
          <p className="font-semibold text-foreground">No phone with this IMEI in your shop.</p>
          <p className="mt-1 text-sm text-muted-foreground">It was not bought or sold here.</p>
        </div>
      )}

      {rows.map((r) => {
        const p = products.get(r.product_id);
        const s = sold.get(r.id);
        const sale = s?.sales || null;
        const buy = bought.get(r.imei_number);
        const boughtBack = Boolean(buy && sale && buy.created_at > sale.created_at);
        const returned = Boolean(sale && sale.status === 'completed' && r.status === 'in_stock' && !boughtBack); // sold, then came back
        const soldOk = sale && sale.status === 'completed' && r.status === 'sold' && !returned;
        const end = soldOk ? warrantyEnd(sale.created_at, p?.warranty || null) : null;
        const daysLeft = end ? Math.ceil((end.getTime() - now) / 86400e3) : null;
        return (
          <div key={r.id} className="panel overflow-hidden">
            <div className="flex items-center gap-4 border-b border-border p-4">
              {p?.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- product photo
                <img src={p.image_url} alt="" className="h-14 w-14 rounded-lg border border-border object-contain" />
              ) : (
                <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-muted"><Smartphone className="h-7 w-7 text-muted-foreground" /></span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-bold text-foreground">{p?.name || 'Phone'}</p>
                <p className="font-mono text-sm text-muted-foreground">IMEI {r.imei_number}</p>
                {(p?.storage || p?.color) && <p className="text-xs text-muted-foreground">{[p?.storage, p?.color].filter(Boolean).join(' · ')}</p>}
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${r.status === 'in_stock' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : r.status === 'sold' ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'}`}>
                {r.status === 'in_stock' ? 'In stock' : r.status === 'sold' ? 'Sold' : r.status}
              </span>
            </div>
            <dl className="grid gap-x-6 gap-y-3 p-4 text-sm sm:grid-cols-2">
              <Item label="Came into stock" value={pkt(r.created_at)} />
              {buy && (
                <Item
                  label="Bought from customer"
                  value={
                    <Link href={`/purchases/customer/${buy.id}/print`} className="text-primary">
                      {buy.seller_name}
                      {buy.seller_cnic ? ` · CNIC ${buy.seller_cnic.slice(0, 5)}-${buy.seller_cnic.slice(5, 12)}-${buy.seller_cnic.slice(12)}` : ''} · {formatPKR(buy.price_paid)} · {pkt(buy.created_at)}
                    </Link>
                  }
                />
              )}
              {sale ? (
                <>
                  <Item label="Sold on" value={pkt(sale.created_at)} />
                  <Item label="Bill" value={<Link href={`/sales?period=all&search=${encodeURIComponent(sale.invoice_number)}`} className="font-semibold text-primary">{sale.invoice_number}</Link>} />
                  <Item label="Sold for" value={formatPKR(s?.unit_price || 0)} />
                  <Item label="Customer" value={sale.customers ? `${sale.customers.name} · ${sale.customers.phone}` : 'Walk-in customer'} />
                  <Item label="Warranty" value={p?.warranty || 'Not set on product'} />
                </>
              ) : (
                <Item label="Sold" value="Not sold yet" />
              )}
            </dl>
            {soldOk && (
              <div className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold ${daysLeft !== null && daysLeft >= 0 ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'}`}>
                {daysLeft !== null && daysLeft >= 0 ? <ShieldCheck className="h-5 w-5" /> : <ShieldAlert className="h-5 w-5" />}
                {daysLeft === null
                  ? 'No warranty set for this product.'
                  : daysLeft >= 0
                    ? `Under warranty — ${daysLeft} day${daysLeft === 1 ? '' : 's'} left (until ${end!.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })})`
                    : `Warranty ended ${-daysLeft} day${daysLeft === -1 ? '' : 's'} ago`}
              </div>
            )}
            {boughtBack && <p className="bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-800 dark:bg-sky-950/40 dark:text-sky-300">Ye phone pehle is dukaan se bika tha, phir customer se wapas khareeda gaya.</p>}
            {returned && <p className="bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">This phone was returned by the customer.</p>}
          </div>
        );
      })}
    </div>
  );
}

function Item({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium text-foreground">{value}</dd>
    </div>
  );
}
