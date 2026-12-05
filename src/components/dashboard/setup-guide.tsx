'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Store, ImagePlus, Loader2, Check, PackagePlus, FileSpreadsheet, Printer, ReceiptText } from 'lucide-react';
import { toast } from 'sonner';
import { uploadShopLogo, completeOnboarding } from '@/app/(dashboard)/settings/actions';

const STEPS = ['Logo', 'Bill', 'Printer', 'Stock'];

/** Four short steps the first time an owner opens a new shop. */
export function SetupGuide({ shopName }: { shopName: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [logo, setLogo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [style, setStyle] = useState<'shop' | 'tax'>('shop');
  const formRef = useRef<HTMLFormElement>(null);

  async function onLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.append('logo', file);
    const res = await uploadShopLogo(fd);
    setBusy(false);
    if (res.error) toast.error(res.error);
    else setLogo(res.logoUrl ?? null);
  }

  async function finish(skip = false) {
    setBusy(true);
    const fd = formRef.current ? new FormData(formRef.current) : new FormData();
    fd.set('receipt_style', style);
    if (skip) fd.set('skip', '1');
    const res = await completeOnboarding(fd);
    setBusy(false);
    if (res.error) return toast.error(res.error);
    toast.success('Shop is ready', { description: 'دکان تیار ہے' });
    router.refresh();
  }

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-labelledby="setup-h">
      <form ref={formRef} onSubmit={(e) => e.preventDefault()} className="sheet p-5 sm:max-w-lg">
        <div className="flex items-center justify-between gap-3">
          <h2 id="setup-h" className="text-lg font-bold text-foreground">Set up {shopName}</h2>
          <button type="button" onClick={() => finish(true)} disabled={busy} className="text-sm font-semibold text-muted-foreground hover:text-foreground">Skip</button>
        </div>
        <ol className="mt-3 grid grid-cols-4 gap-1.5" aria-label="Steps">
          {STEPS.map((t, i) => (
            <li key={t} className={`rounded-md px-2 py-1.5 text-center text-xs font-semibold ${i === step ? 'bg-primary text-white' : i < step ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-muted text-muted-foreground'}`}>
              {i < step ? <Check className="mx-auto h-3.5 w-3.5" /> : `${i + 1}. ${t}`}
            </li>
          ))}
        </ol>

        <div className={step === 0 ? 'mt-5 text-center' : 'hidden'}>
          <span className="mx-auto flex h-24 w-24 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- uploaded logo */}
            {logo ? <img src={logo} alt="Shop logo" className="h-full w-full object-contain" /> : <Store className="h-10 w-10 text-muted-foreground" />}
          </span>
          <p className="mt-3 text-sm text-muted-foreground">Your logo prints on every bill and shows at the top of the app.</p>
          <label className="btn btn-outline mt-3 cursor-pointer">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} {logo ? 'Change logo' : 'Upload logo'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={onLogo} />
          </label>
        </div>

        <div className={step === 1 ? 'mt-5 space-y-3' : 'hidden'}>
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground"><ReceiptText className="h-4 w-4 text-primary" /> What prints on your bill</p>
          <input name="receipt_header" maxLength={200} placeholder="Line under the name, e.g. Authorized Dealer • Repairing" className="field" />
          <input name="receipt_phones" maxLength={150} placeholder="Extra numbers, e.g. Fawad 0313-9300009" className="field" />
          <textarea name="receipt_footer" maxLength={500} rows={2} dir="auto" placeholder="نوٹ: 7 دن چیک گارنٹی • کیمرہ اور ڈسپلے موقع پر چیک کریں" className="field" />
        </div>

        <div className={step === 2 ? 'mt-5 space-y-3' : 'hidden'}>
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground"><Printer className="h-4 w-4 text-primary" /> Which printer do you use?</p>
          <div className="grid grid-cols-2 gap-2">
            {([['shop', 'A4 printer', 'Full page bill'], ['tax', 'Thermal 80mm / 58mm', 'Small slip printer']] as const).map(([v, t, d]) => (
              <button key={v} type="button" onClick={() => setStyle(v)} className={`rounded-lg border p-3 text-left ${style === v ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted'}`}>
                <span className="block text-sm font-semibold text-foreground">{t}</span>
                <span className="block text-xs text-muted-foreground">{d}</span>
              </button>
            ))}
          </div>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">Your WhatsApp (day summary is sent here)</span>
            <input name="owner_whatsapp" type="tel" maxLength={20} placeholder="03XX-XXXXXXX" className="field" />
          </label>
        </div>

        <div className={step === 3 ? 'mt-5 space-y-3' : 'hidden'}>
          <p className="text-sm text-muted-foreground">Add your stock. Have a list in your old software or Excel? Import it in one go.</p>
          <div className="grid grid-cols-2 gap-2">
            <Link href="/products/new" onClick={() => finish(false)} className="btn btn-outline h-auto flex-col py-3"><PackagePlus className="h-5 w-5" /> Add one product</Link>
            <Link href="/products/import" onClick={() => finish(false)} className="btn btn-outline h-auto flex-col py-3"><FileSpreadsheet className="h-5 w-5" /> Import from Excel</Link>
          </div>
        </div>

        <div className="mt-6 flex justify-between gap-2">
          <button type="button" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || busy} className="btn btn-outline">Back</button>
          {step < 3 ? (
            <button type="button" onClick={() => setStep((s) => s + 1)} disabled={busy} className="btn btn-primary">Next</button>
          ) : (
            <button type="button" onClick={() => finish(false)} disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Finish'}</button>
          )}
        </div>
      </form>
    </div>
  );
}
