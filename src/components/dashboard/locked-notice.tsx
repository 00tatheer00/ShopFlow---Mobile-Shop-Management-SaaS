import Link from 'next/link';
import { Lock } from 'lucide-react';
import { SHOPFLOW_PAYMENT_CHANNELS as PAY } from '@/lib/payment-channels';

/** Shown instead of selling screens while the monthly fee is overdue. */
export function LockedNotice({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
        <Lock className="h-5 w-5 shrink-0" />
        <p className="min-w-0 flex-1">
          <b>Monthly fee overdue — shop is read-only.</b> You can view records but cannot make new sales until the fee is paid.
          <span className="font-urdu"> فیس ادا کریں</span>
        </p>
        <a href={`https://wa.me/92${PAY.whatsapp.replace(/^0/, '')}`} target="_blank" rel="noopener noreferrer" className="btn btn-danger h-9 min-h-9">
          Contact ShopFlow
        </a>
      </div>
    );
  }
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-16 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-300">
        <Lock className="h-8 w-8" />
      </span>
      <h1 className="mt-4 text-xl font-bold text-foreground">Shop is read-only</h1>
      <p className="mt-1 font-urdu text-lg text-muted-foreground">ماہانہ فیس باقی ہے</p>
      <p className="mt-3 text-sm text-muted-foreground">
        The ShopFlow monthly fee ({PAY.monthlyFee}) is more than 7 days overdue. Your data is safe. Pay the fee and send the
        screenshot on WhatsApp to open selling again.
      </p>
      <div className="mt-4 w-full rounded-lg border border-border bg-card p-4 text-left text-sm">
        <p><b>EasyPaisa / JazzCash:</b> {PAY.walletNumber}</p>
        <p><b>Bank:</b> {PAY.bankName}, {PAY.accountTitle}</p>
        <p><b>IBAN:</b> {PAY.iban}</p>
      </div>
      <div className="mt-4 flex gap-2">
        <a href={`https://wa.me/92${PAY.whatsapp.replace(/^0/, '')}`} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
          Send screenshot on WhatsApp
        </a>
        <Link href="/sales" className="btn btn-outline">Sales Record</Link>
      </div>
    </div>
  );
}
