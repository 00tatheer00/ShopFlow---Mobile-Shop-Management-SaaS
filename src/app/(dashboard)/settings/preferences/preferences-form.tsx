'use client';

import { toast } from 'sonner';
import { useErrorToast } from '@/hooks/use-error-toast';
import { SettingsTabs } from '../settings-tabs';
import { PageHeader } from '@/components/ui/kit';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Printer,
} from 'lucide-react';
import type { ShopSettings } from '@/lib/types';
import { updateShopPreferences } from '../actions';
import { CheckForUpdatesButton } from '@/components/ui/app-update-notifier';
import { CURRENT_APP_VERSION } from '@/lib/app-version';

interface PreferencesFormProps {
  settings: ShopSettings | null;
}

export function PreferencesForm({ settings }: PreferencesFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  useErrorToast(feedback?.type === 'error' ? feedback.message : null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      const res = await updateShopPreferences(formData);
      if (res?.error) {
        setFeedback({ type: 'error', message: res.error });
      } else {
        setFeedback({ type: 'success', message: 'Preferences updated successfully!' });
        toast.success('Saved', { description: 'محفوظ ہو گیا' });
        router.refresh();
      }
    });
  }

  return (
    <div className="max-w-3xl space-y-6">
      {/* Settings Navigation Tabs */}
      <SettingsTabs active="/settings/preferences" />

      <PageHeader
        title="Bill & Printing"
        ur="بل کی سیٹنگ"
        icon={Printer}
        tone="slate"
        description={<>Customize receipt notes, low stock alerts, and invoice numbering.</>}
      />

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl p-4 text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
              : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          {feedback.message}
        </div>
      )}

      <form onSubmit={handleSubmit} className="rounded-xl border border-border bg-card p-6 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Invoice Prefix
            </label>
            <input
              type="text"
              name="invoice_prefix"
              defaultValue={settings?.invoice_prefix || 'INV'}
              placeholder="e.g. INV, SF, SHOP"
              className="field uppercase font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Default Payment Method
            </label>
            <select
              name="default_payment_method"
              defaultValue={settings?.default_payment_method || 'cash'}
              className="field"
            >
              <option value="cash">Cash</option>
              <option value="easypaisa">EasyPaisa</option>
              <option value="jazzcash">JazzCash</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-foreground mb-1">
            Global Low Stock Alert Level (Units)
          </label>
          <input
            type="number"
            name="low_stock_threshold"
            min="0"
            defaultValue={settings?.low_stock_threshold ?? 5}
            className="field"
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Products will trigger low stock warnings when stock drops to or below this amount.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">Cashier max discount (%)</label>
            <input type="number" name="max_discount_percent" min={0} max={100} defaultValue={(settings as { max_discount_percent?: number } | null)?.max_discount_percent ?? 10} className="field" />
            <p className="text-[11px] text-muted-foreground mt-1">Owner and manager can give any discount.</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">Owner WhatsApp (day summary)</label>
            <input type="tel" name="owner_whatsapp" maxLength={20} defaultValue={(settings as { owner_whatsapp?: string | null } | null)?.owner_whatsapp || ''} placeholder="03XX-XXXXXXX" className="field" />
            <p className="text-[11px] text-muted-foreground mt-1">Day Closing sends the summary to this number.</p>
          </div>
        </div>

        <fieldset>
          <legend className="block text-xs font-semibold text-foreground mb-1.5">Bill style (default)</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              { v: 'shop', t: 'Shop bill', d: 'Like your paper invoice: Total, Cash, Online, Balance' },
              { v: 'tax', t: 'Tax / POS invoice', d: 'Classic POS slip; prints NTN / STRN if you add them' },
            ].map((o) => (
              <label key={o.v} className="flex cursor-pointer gap-2.5 rounded-xl border border-border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <input
                  type="radio"
                  name="receipt_style"
                  value={o.v}
                  defaultChecked={((settings as { receipt_style?: string } | null)?.receipt_style || 'shop') === o.v}
                  className="mt-0.5 accent-[var(--color-primary)]"
                />
                <span>
                  <span className="block text-sm font-semibold text-foreground">{o.t}</span>
                  <span className="block text-[11px] text-muted-foreground">{o.d}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">The cashier can switch between both styles when printing.</p>
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">NTN (optional)</label>
            <input type="text" name="tax_ntn" maxLength={20} defaultValue={(settings as { tax_ntn?: string | null } | null)?.tax_ntn || ''} placeholder="Your real NTN" className="field" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">STRN (optional)</label>
            <input type="text" name="tax_strn" maxLength={20} defaultValue={(settings as { tax_strn?: string | null } | null)?.tax_strn || ''} placeholder="Only if sales-tax registered" className="field" />
          </div>
          <p className="text-[11px] text-muted-foreground sm:col-span-2 -mt-1">Printed on the Tax / POS bill only when filled. Leave empty if the shop is not registered.</p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-foreground mb-1">
            Bill header line <span className="font-normal text-muted-foreground">(printed under the shop name)</span>
          </label>
          <input
            type="text"
            name="receipt_header"
            maxLength={200}
            defaultValue={settings?.receipt_header || ''}
            placeholder="e.g. Authorized Dealer • Urgent Software & Repairing Available"
            className="field"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-foreground mb-1">
            Extra phone numbers on the bill
          </label>
          <input
            type="text"
            name="receipt_phones"
            maxLength={150}
            defaultValue={(settings as { receipt_phones?: string | null } | null)?.receipt_phones || ''}
            placeholder="e.g. Fawad 0313-9300009, Nadeem 0347-3837457"
            className="field"
          />
          <p className="text-[11px] text-muted-foreground mt-1">The shop phone from Shop Profile is printed first.</p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-foreground mb-1">
            Bill note / warranty terms <span className="font-normal text-muted-foreground">(Urdu or English, printed at the bottom)</span>
          </label>
          <textarea
            name="receipt_footer"
            rows={3}
            maxLength={500}
            dir="auto"
            defaultValue={settings?.receipt_footer || ''}
            placeholder="e.g. نوٹ: 7 دن چیک گارنٹی • پسند ناپسند کی کوئی گارنٹی نہیں • کیمرہ اور ڈسپلے موقع پر چیک کریں"
            className="field"
          />
        </div>

        <div className="flex justify-end pt-3 border-t border-border">
          <button
            type="submit"
            disabled={isPending}
            className="rounded-lg bg-primary px-6 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {isPending ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>

      {/* System & Version Updates Card */}
      <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <span>ShopFlow App Version & Updates</span>
              <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                v{CURRENT_APP_VERSION.version}
              </span>
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Live automated update notification system. Release: {CURRENT_APP_VERSION.releaseDate}
            </p>
          </div>
          <CheckForUpdatesButton />
        </div>

        <div className="rounded-xl bg-muted/40 p-3 text-xs space-y-2 border border-border/60">
          <div className="font-semibold text-foreground text-[11px] uppercase tracking-wider">
            Current Release Highlights:
          </div>
          <ul className="space-y-1 text-muted-foreground text-[11px]">
            {CURRENT_APP_VERSION.highlights.map((h, i) => (
              <li key={i} className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
