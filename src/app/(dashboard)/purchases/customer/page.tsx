import type { Metadata } from 'next';
import Link from 'next/link';
import { HandCoins, Plus, Printer, Search } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { PageHeader } from '@/components/ui/kit';
import { formatPKR } from '@/lib/types';
import { pktMonthStr } from '@/lib/time';

export const metadata: Metadata = { title: 'Buying Register' };

type Buy = {
  id: string;
  phone_name: string;
  imei_number: string;
  seller_name: string;
  seller_cnic: string | null;
  seller_phone: string | null;
  price_paid: number;
  payment_method: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

const METHOD: Record<string, string> = { cash: 'Cash', easypaisa: 'EasyPaisa', jazzcash: 'JazzCash', bank_transfer: 'Bank', other: 'Other' };
const cnicFmt = (c: string | null) => (c && c.length === 13 ? `${c.slice(0, 5)}-${c.slice(5, 12)}-${c.slice(12)}` : c || '—');
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });

export default async function BuyingRegisterPage(props: { searchParams: Promise<{ q?: string; done?: string }> }) {
  const user = await requireRole(['shop_owner', 'manager']);
  const supabase = await createClient();
  const shopId = user.shop_id!;
  const sp = await props.searchParams;
  const q = (sp.q || '').trim().slice(0, 60);

  let query = supabase
    .from('customer_buys')
    .select('id, phone_name, imei_number, seller_name, seller_cnic, seller_phone, price_paid, payment_method, notes, created_by, created_at')
    .eq('shop_id', shopId)
    .order('created_at', { ascending: false })
    .limit(300);
  if (q) {
    const digits = q.replace(/\D/g, '');
    const safe = q.replace(/[%,()*]/g, ' ');
    const ors = [`seller_name.ilike.%${safe}%`, `phone_name.ilike.%${safe}%`];
    if (digits.length >= 4) ors.push(`imei_number.like.%${digits}`, `seller_cnic.like.%${digits}%`, `seller_phone.like.%${digits}%`);
    query = query.or(ors.join(','));
  }
  const { data, error } = await query;
  const missing = error && /customer_buys|schema cache|does not exist/i.test(error.message);
  const rows = (data || []) as Buy[];

  // Is the phone still in stock or sold?
  const status = new Map<string, string>();
  if (rows.length) {
    const { data: imeis } = await supabase.from('imei_records').select('imei_number, status').eq('shop_id', shopId).in('imei_number', rows.map((r) => r.imei_number));
    for (const r of (imeis || []) as { imei_number: string; status: string }[]) status.set(r.imei_number, r.status);
  }
  const staffIds = [...new Set(rows.map((r) => r.created_by).filter(Boolean))] as string[];
  const staff = new Map<string, string>();
  if (staffIds.length) {
    const { data: ppl } = await supabase.from('profiles').select('id, full_name').in('id', staffIds);
    for (const p of (ppl || []) as { id: string; full_name: string }[]) staff.set(p.id, p.full_name);
  }

  const month = pktMonthStr();
  const thisMonth = rows.filter((r) => new Date(r.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }).startsWith(month));
  const inStock = rows.filter((r) => status.get(r.imei_number) === 'in_stock').length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Buying Register"
        ur="خریداری رجسٹر"
        icon={HandCoins}
        tone="amber"
        description="Customers se khareede gaye phones, bechne wale ke CNIC ke saath."
        actions={
          <Link href="/purchases/customer/new" className="btn btn-primary">
            <Plus className="h-4 w-4" /> Buy phone from customer
          </Link>
        }
      />

      {missing ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          Ye feature chalane ke liye database update baqi hai. Admin se kahein: SQL 029 chalayein.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Bought this month" value={String(thisMonth.length)} />
            <Tile label="Paid this month" value={formatPKR(thisMonth.reduce((s, r) => s + r.price_paid, 0))} />
            <Tile label="Still in stock" value={String(inStock)} />
            <Tile label="Already sold" value={String(rows.filter((r) => status.get(r.imei_number) === 'sold').length)} />
          </div>

          <form className="flex max-w-xl gap-2" action="/purchases/customer">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input name="q" defaultValue={q} placeholder="Naam, CNIC, mobile number ya IMEI ke last 4 digit" className="field pl-9" />
            </div>
            <button className="btn btn-outline">Search</button>
          </form>

          {rows.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
              {q ? 'Is search se koi record nahi mila.' : 'Abhi tak customer se koi phone nahi khareeda.'}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full min-w-[960px] text-sm">
                <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Phone / IMEI</th>
                    <th className="px-4 py-3">Seller</th>
                    <th className="px-4 py-3">CNIC</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">By</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((r) => {
                    const st = status.get(r.imei_number);
                    return (
                      <tr key={r.id} className={r.id === sp.done ? 'bg-emerald-50 dark:bg-emerald-950/30' : ''}>
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{when(r.created_at)}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-foreground">{r.phone_name}</p>
                          <p className="font-mono text-xs text-muted-foreground">{r.imei_number}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-foreground">{r.seller_name}</p>
                          <p className="text-xs text-muted-foreground">{r.seller_phone || ''}</p>
                        </td>
                        <td className={`px-4 py-3 font-mono text-xs ${r.seller_cnic ? 'text-foreground' : 'text-amber-600'}`}>{r.seller_cnic ? cnicFmt(r.seller_cnic) : 'Not written'}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <p className="font-bold text-foreground">{formatPKR(r.price_paid)}</p>
                          <p className="text-xs text-muted-foreground">{METHOD[r.payment_method] || r.payment_method}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${st === 'in_stock' ? 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300' : st === 'sold' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-muted text-muted-foreground'}`}>
                            {st === 'in_stock' ? 'In stock' : st === 'sold' ? 'Sold' : st ? st : '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">{(r.created_by && staff.get(r.created_by)) || ''}</td>
                        <td className="px-4 py-3 text-right">
                          <Link href={`/purchases/customer/${r.id}/print`} className="btn btn-outline h-8 px-3 text-xs" target="_blank">
                            <Printer className="h-3.5 w-3.5" /> Slip
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-extrabold text-foreground">{value}</p>
    </div>
  );
}
