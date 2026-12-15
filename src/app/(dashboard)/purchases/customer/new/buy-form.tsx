'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { HandCoins, Loader2, Smartphone, UserRound, Wallet, AlertCircle, List } from 'lucide-react';
import { PageHeader } from '@/components/ui/kit';
import { InfoTooltip } from '@/components/dashboard/info-tooltip';
import { useErrorToast } from '@/hooks/use-error-toast';
import { buyPhoneFromCustomer } from '../actions';

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString('en-PK')}`;
const fmtCnic = (d: string) => (d.length > 12 ? `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}` : d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d);

function Label({ text, ur, req, help }: { text: string; ur?: string; req?: boolean; help: string }) {
  return (
    <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-foreground">
      {text}
      {req && <span className="text-rose-500">*</span>}
      {ur && <span className="font-urdu text-[11px] font-normal text-muted-foreground">{ur}</span>}
      <InfoTooltip title={text} urduText={help} />
    </label>
  );
}

export function BuyForm({ brands }: { brands: { id: string; name: string }[] }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  useErrorToast(error);
  const [imei, setImei] = useState('');
  const [cnic, setCnic] = useState('');
  const [paid, setPaid] = useState('');
  const [sale, setSale] = useState('');

  const profit = useMemo(() => {
    const p = Number(paid.replace(/,/g, ''));
    const s = Number(sale.replace(/,/g, ''));
    return p > 0 && s > 0 ? s - p : null;
  }, [paid, sale]);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    fd.set('imei', imei);
    fd.set('seller_cnic', cnic);
    if (imei.length !== 15) return setError(`IMEI poore 15 digit ka likhein. Abhi ${imei.length} digit hain. (*#06# dabayein, IMEI screen par aa jayega)`);
    if (cnic && cnic.length !== 13) return setError(`CNIC 13 digit ka hota hai. Abhi ${cnic.length} digit hain.`);
    start(async () => {
      const res = await buyPhoneFromCustomer(fd);
      if (res.error) return setError(res.error);
      toast.success('Phone khareed liya, stock mein aa gaya', {
        description: res.boughtBefore ? 'Ye phone pehle aap ki dukaan se bika tha.' : 'Slip print kar ke bechne wale se sign karwa lein.',
        duration: 7000,
      });
      router.push(`/purchases/customer?done=${res.buyId ?? ''}`);
    });
  }

  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader
        title="Buy Phone from Customer"
        ur="گاہک سے فون خریدیں"
        icon={HandCoins}
        tone="amber"
        description="Customer apna phone bech raha hai: phone, bechne wala aur di gayi raqam likhein. Phone stock mein aa jayega."
        actions={
          <Link href="/purchases/customer" className="btn btn-outline">
            <List className="h-4 w-4" /> Buying register
          </Link>
        }
      />

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 p-4 text-sm font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      <form ref={formRef} onSubmit={submit} className="space-y-5" autoComplete="off">
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Phone */}
          <section className="space-y-4 rounded-xl border border-border bg-card p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-foreground"><Smartphone className="h-4 w-4 text-sky-600" /> Phone</h2>
            <div>
              <Label text="Phone name" ur="فون کا نام" req help="فون کا نام اور ماڈل، جیسے Samsung A15 یا iPhone 13 Pro۔ یہی نام سٹاک اور بل پر آئے گا۔" />
              <input name="phone_name" required autoFocus maxLength={120} placeholder="e.g. iPhone 13 Pro" className="field" />
            </div>
            <div>
              <Label text="IMEI" req help="فون کا 15 ہندسوں والا نمبر۔ فون پر *#06# ڈائل کریں، IMEI سکرین پر آ جائے گا۔ ڈبے کا نہیں، فون کا IMEI لکھیں۔" />
              <input
                inputMode="numeric"
                value={imei}
                onChange={(e) => setImei(e.target.value.replace(/\D/g, '').slice(0, 15))}
                placeholder="15 digit"
                className="field font-mono tracking-wider"
              />
              <p className={`mt-1 text-xs ${imei.length === 15 ? 'text-emerald-600' : 'text-muted-foreground'}`}>{imei.length}/15 digit</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label text="Brand" help="کمپنی کا نام۔ لسٹ میں نہ ہو تو خالی چھوڑ دیں۔" />
                <select name="brand_id" className="field" defaultValue="">
                  <option value="">—</option>
                  {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <Label text="PTA" help="PTA منظور شدہ ہے یا نہیں۔ Non PTA فون پاکستانی سم پر کچھ عرصے بعد بند ہو جاتا ہے۔" />
                <select name="pta_status" className="field" defaultValue="">
                  <option value="">—</option>
                  <option value="pta">PTA</option>
                  <option value="non_pta">Non PTA</option>
                  <option value="jv">JV</option>
                </select>
              </div>
              <div>
                <Label text="Storage" help="فون کی میموری، جیسے 128GB۔" />
                <input name="storage" maxLength={20} placeholder="128GB" className="field" />
              </div>
              <div>
                <Label text="RAM" help="ریم، جیسے 8GB۔ معلوم نہ ہو تو خالی چھوڑ دیں۔" />
                <input name="ram" maxLength={20} placeholder="8GB" className="field" />
              </div>
              <div className="col-span-2">
                <Label text="Colour" help="فون کا رنگ۔" />
                <input name="color" maxLength={40} placeholder="Black" className="field" />
              </div>
            </div>
          </section>

          {/* Seller */}
          <section className="space-y-4 rounded-xl border border-border bg-card p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-foreground"><UserRound className="h-4 w-4 text-rose-600" /> Seller (bechne wala)</h2>
            <div>
              <Label text="Seller name" ur="نام" req help="جو شخص فون بیچ رہا ہے اس کا پورا نام، شناختی کارڈ کے مطابق۔" />
              <input name="seller_name" required maxLength={120} placeholder="Full name" className="field" />
            </div>
            <div>
              <Label text="CNIC" ur="شناختی کارڈ" help="بیچنے والے کے شناختی کارڈ کا 13 ہندسوں والا نمبر۔ چوری کا فون نکلے تو یہی ریکارڈ کام آتا ہے۔ ضرور لکھیں۔" />
              <input
                inputMode="numeric"
                value={fmtCnic(cnic)}
                onChange={(e) => setCnic(e.target.value.replace(/\D/g, '').slice(0, 13))}
                placeholder="12345-1234567-1"
                className="field font-mono tracking-wider"
              />
              <p className={`mt-1 text-xs ${cnic.length === 13 ? 'text-emerald-600' : 'text-muted-foreground'}`}>{cnic.length ? `${cnic.length}/13 digit` : 'Zaroor likhein (police record)'}</p>
            </div>
            <div>
              <Label text="Mobile number" ur="موبائل نمبر" help="بیچنے والے کا موبائل نمبر۔ یہ گاہک کی لسٹ میں بھی محفوظ ہو جائے گا۔" />
              <input name="seller_phone" inputMode="tel" maxLength={20} placeholder="03XX-XXXXXXX" className="field" />
            </div>
            <div>
              <Label text="Address" ur="پتہ" help="بیچنے والے کا پتہ۔ ضروری نہیں۔" />
              <input name="seller_address" maxLength={200} placeholder="Mohalla, city" className="field" />
            </div>
          </section>
        </div>

        {/* Money */}
        <section className="space-y-4 rounded-xl border border-border bg-card p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-foreground"><Wallet className="h-4 w-4 text-emerald-600" /> Payment</h2>
          <div className="grid gap-4 md:grid-cols-4">
            <div>
              <Label text="Price paid" ur="کتنے دیے" req help="آپ نے یہ فون کتنے میں خریدا، یعنی بیچنے والے کو کتنے پیسے دیے۔ یہی اس فون کی لاگت (cost) ہے۔" />
              <input name="price_paid" inputMode="decimal" required value={paid} onChange={(e) => setPaid(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="Rs" className="field text-lg font-bold" />
            </div>
            <div>
              <Label text="Paid by" ur="کیسے دیے" help="پیسے کیش دیے تو Cash چنیں، یہ گلے (Day Closing) سے کم ہوں گے۔ آن لائن بھیجے تو EasyPaisa، JazzCash یا Bank چنیں۔" />
              <select name="payment_method" className="field" defaultValue="cash">
                <option value="cash">Cash</option>
                <option value="easypaisa">EasyPaisa</option>
                <option value="jazzcash">JazzCash</option>
                <option value="bank_transfer">Bank</option>
              </select>
            </div>
            <div>
              <Label text="Sale price" ur="کتنے میں بیچیں گے" help="آپ یہ فون آگے کتنے میں بیچیں گے۔ بعد میں بھی بدل سکتے ہیں۔" />
              <input name="sale_price" inputMode="decimal" value={sale} onChange={(e) => setSale(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="Rs" className="field" />
            </div>
            <div>
              <Label text="Profit" ur="منافع" help="بیچنے کی قیمت میں سے خریدنے کی قیمت نکال کر جو بچے گا۔" />
              <div className={`field flex items-center font-bold ${profit === null ? 'text-muted-foreground' : profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {profit === null ? '—' : rs(profit)}
              </div>
            </div>
          </div>
          <div>
            <Label text="Note" help="کوئی بات یاد رکھنی ہو، جیسے سکرین پر لکیر، ڈبہ ساتھ ہے یا نہیں، چارجر دیا یا نہیں۔" />
            <input name="notes" maxLength={500} placeholder="e.g. Box + charger, small scratch on back" className="field" />
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Link href="/purchases/customer" className="btn btn-outline">Cancel</Link>
          <button type="submit" disabled={pending} className="btn btn-primary min-w-48">
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <HandCoins className="h-4 w-4" />} Save &amp; add to stock
          </button>
        </div>
      </form>
    </div>
  );
}
