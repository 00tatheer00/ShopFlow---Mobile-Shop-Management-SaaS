import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { formatPKR } from '@/lib/types';
import { PrintButton } from './print-button';

export const metadata: Metadata = { title: 'Phone Buying Slip' };

const METHOD: Record<string, string> = { cash: 'Cash', easypaisa: 'EasyPaisa', jazzcash: 'JazzCash', bank_transfer: 'Bank', other: 'Other' };
const PTA: Record<string, string> = { pta: 'PTA', non_pta: 'Non PTA', jv: 'JV' };

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <tr>
      <td className="w-44 border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-600">{k}</td>
      <td className={`border border-slate-300 px-3 py-2 text-sm text-slate-900 ${mono ? 'font-mono tracking-wide' : ''}`}>{v}</td>
    </tr>
  );
}

export default async function BuySlipPage(props: { params: Promise<{ id: string }> }) {
  const user = await requireRole(['shop_owner', 'manager']);
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: b }, { data: shop }] = await Promise.all([
    supabase.from('customer_buys').select('*, products(storage, ram, color, pta_status)').eq('id', id).eq('shop_id', user.shop_id!).maybeSingle(),
    supabase.from('shops').select('name, phone, address, city').eq('id', user.shop_id!).maybeSingle(),
  ]);
  if (!b) notFound();
  const p = (Array.isArray(b.products) ? b.products[0] : b.products) as { storage?: string; ram?: string; color?: string; pta_status?: string } | null;
  const cnic = b.seller_cnic && b.seller_cnic.length === 13 ? `${b.seller_cnic.slice(0, 5)}-${b.seller_cnic.slice(5, 12)}-${b.seller_cnic.slice(12)}` : b.seller_cnic || '________________';
  const date = new Date(b.created_at).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
  const details = [p?.storage, p?.ram && `${p.ram} RAM`, p?.color, p?.pta_status && PTA[p.pta_status]].filter(Boolean).join(' · ');

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap justify-between gap-2 print:hidden">
        <Link href="/purchases/customer" className="btn btn-outline">Back to register</Link>
        <PrintButton />
      </div>

      <div className="rounded-xl border border-border bg-white p-8 text-slate-900 shadow-sm print:border-0 print:p-0 print:shadow-none">
        <div className="border-b-2 border-slate-900 pb-3 text-center">
          <h1 className="text-2xl font-extrabold uppercase tracking-wide">{shop?.name || 'Shop'}</h1>
          <p className="text-sm text-slate-600">{[shop?.address, shop?.city].filter(Boolean).join(', ')}{shop?.phone ? ` · ${shop.phone}` : ''}</p>
        </div>
        <div className="mt-4 flex items-end justify-between">
          <div>
            <h2 className="text-lg font-bold">Mobile Phone Purchase Slip</h2>
            <p className="font-urdu text-base text-slate-600">موبائل فون خریداری رسید</p>
          </div>
          <div className="text-right text-sm text-slate-600">
            <p>{date}</p>
            <p className="font-mono text-xs">Ref {b.id.slice(0, 8).toUpperCase()}</p>
          </div>
        </div>

        <h3 className="mt-5 mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">Phone</h3>
        <table className="w-full border-collapse">
          <tbody>
            <Row k="Phone" v={b.phone_name} />
            {details && <Row k="Details" v={details} />}
            <Row k="IMEI" v={b.imei_number} mono />
            {b.notes && <Row k="Condition / note" v={b.notes} />}
          </tbody>
        </table>

        <h3 className="mt-5 mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">Seller</h3>
        <table className="w-full border-collapse">
          <tbody>
            <Row k="Name" v={b.seller_name} />
            <Row k="CNIC" v={cnic} mono />
            <Row k="Mobile" v={b.seller_phone || '________________'} />
            {b.seller_address && <Row k="Address" v={b.seller_address} />}
          </tbody>
        </table>

        <div className="mt-5 flex items-center justify-between rounded-lg border-2 border-slate-900 px-4 py-3">
          <span className="text-sm font-semibold">Amount paid to seller ({METHOD[b.payment_method] || b.payment_method})</span>
          <span className="text-2xl font-extrabold">{formatPKR(b.price_paid)}</span>
        </div>

        <div className="mt-5 rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-700">
          <p>I confirm that this phone is my own property, it is not stolen and nothing is owed on it. I have received the full amount written above.</p>
          <p className="mt-2 font-urdu text-base" dir="rtl">میں تصدیق کرتا ہوں کہ یہ فون میری ملکیت ہے، چوری کا نہیں، اور اوپر لکھی گئی پوری رقم مجھے مل گئی ہے۔</p>
        </div>

        <div className="mt-12 grid grid-cols-2 gap-10 text-center text-sm">
          <div>
            <div className="border-t border-slate-900 pt-1 font-semibold">Seller signature / thumb</div>
            <p className="text-xs text-slate-500">{b.seller_name}</p>
          </div>
          <div>
            <div className="border-t border-slate-900 pt-1 font-semibold">Shop signature / stamp</div>
            <p className="text-xs text-slate-500">{shop?.name || ''}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
