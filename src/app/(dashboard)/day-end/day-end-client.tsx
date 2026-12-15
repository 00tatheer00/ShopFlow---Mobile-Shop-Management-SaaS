'use client';

import { useErrorToast } from '@/hooks/use-error-toast';
import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  CalendarCheck,
  Lock,
  Printer,
  MessageCircle,
  Banknote,
  Smartphone,
  Receipt,
  ReceiptText,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Pencil, HandCoins } from 'lucide-react';
import { PageHeader } from '@/components/ui/kit';
import { formatPKR } from '@/lib/types';
import type { DaySummary } from '@/lib/day-summary';
import { closeDay } from './actions';
import { waLink } from '@/lib/whatsapp';

export interface ClosingRow {
  id: string;
  business_date: string;
  bills: number;
  total_sales: number;
  cash_received: number;
  online_received: number;
  cash_expenses: number;
  cash_phone_buys?: number | null;
  opening_cash: number;
  expected_cash: number;
  counted_cash: number;
  difference: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  closed_by_name: string;
}

interface Props {
  date: string;
  today: string;
  canManage: boolean;
  summary: DaySummary;
  closing: ClosingRow | null;
  history: ClosingRow[];
  lastCounted: number | null;
  shopName: string;
  setupMissing: boolean;
  ownerWhatsapp?: string | null;
}

const prettyDate = (d: string) =>
  new Date(`${d}T00:00:00+05:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' });
const shiftDate = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const toPaisas = (v: string) => {
  const n = Number(v.replace(/,/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
};

function DiffBadge({ diff, big = false }: { diff: number; big?: boolean }) {
  const cls = big ? 'px-3 py-1.5 text-base' : 'px-2 py-0.5 text-xs';
  if (diff === 0)
    return <span className={`inline-flex items-center gap-1 rounded-full bg-emerald-100 font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 ${cls}`}><CheckCircle2 className="h-4 w-4" /> Exact</span>;
  if (diff < 0)
    return <span className={`inline-flex items-center gap-1 rounded-full bg-rose-100 font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300 ${cls}`}><AlertTriangle className="h-4 w-4" /> Short {formatPKR(-diff)}</span>;
  return <span className={`inline-flex items-center gap-1 rounded-full bg-amber-100 font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300 ${cls}`}>Extra {formatPKR(diff)}</span>;
}

export function DayEndClient({ date, today, canManage, summary, closing, history, lastCounted, shopName, setupMissing, ownerWhatsapp }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(!closing);
  const [opening, setOpening] = useState(closing ? String(closing.opening_cash / 100) : '');
  const [counted, setCounted] = useState(closing ? String(closing.counted_cash / 100) : '');
  const [notes, setNotes] = useState(closing?.notes || '');
  const [error, setError] = useState<string | null>(null);
  useErrorToast(error);

  const expected = toPaisas(opening) + summary.cashReceived - summary.cashExpenses - (summary.cashPhoneBuys || 0);
  const diff = toPaisas(counted) - expected;
  const isToday = date === today;

  const shareText = useMemo(() => {
    const c = closing;
    if (!c) return '';
    return [
      `*${shopName} — Day Closing*`,
      prettyDate(c.business_date),
      ``,
      `Bills: ${c.bills}`,
      `Total sale: ${formatPKR(c.total_sales)}`,
      `Cash received: ${formatPKR(c.cash_received)}`,
      `Online received: ${formatPKR(c.online_received)}`,
      `Cash expenses: ${formatPKR(c.cash_expenses)}`,
      ...(c.cash_phone_buys ? [`Phones bought (cash): ${formatPKR(c.cash_phone_buys)}`] : []),
      `Opening cash: ${formatPKR(c.opening_cash)}`,
      `Cash should be: ${formatPKR(c.expected_cash)}`,
      `Cash counted: ${formatPKR(c.counted_cash)}`,
      c.difference === 0 ? `Result: Exact` : c.difference < 0 ? `Result: SHORT ${formatPKR(-c.difference)}` : `Result: Extra ${formatPKR(c.difference)}`,
      `Closed by: ${c.closed_by_name}`,
      c.notes ? `Note: ${c.notes}` : '',
    ].filter((l) => l !== '').join('\n');
  }, [closing, shopName]);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (counted.trim() === '') {
      setError('Please count the cash in the drawer and enter it. (گلے کا کیش گن کر لکھیں)');
      return;
    }
    const fd = new FormData();
    fd.set('date', date);
    fd.set('opening_cash', opening || '0');
    fd.set('counted_cash', counted);
    fd.set('notes', notes);
    startTransition(async () => {
      const res = await closeDay(fd);
      if (res.error) {
        setError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success(closing ? 'Day closing updated' : 'Day closed', { description: 'دن بند ہو گیا' });
      setEditing(false);
      router.refresh();
    });
  }

  const tiles = [
    { label: 'Bills', ur: 'بل', value: String(summary.bills), icon: ReceiptText, tone: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 dark:text-indigo-300' },
    { label: 'Total sale', ur: 'کل سیل', value: formatPKR(summary.totalSales), icon: CalendarCheck, tone: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300' },
    { label: 'Cash received', ur: 'کیش آیا', value: formatPKR(summary.cashReceived), icon: Banknote, tone: 'text-teal-600 bg-teal-50 dark:bg-teal-950/50 dark:text-teal-300' },
    { label: 'Online received', ur: 'آن لائن', value: formatPKR(summary.onlineReceived), icon: Smartphone, tone: 'text-sky-600 bg-sky-50 dark:bg-sky-950/50 dark:text-sky-300' },
    { label: 'Cash expenses', ur: 'کیش خرچہ', value: formatPKR(summary.cashExpenses), icon: Receipt, tone: 'text-rose-600 bg-rose-50 dark:bg-rose-950/50 dark:text-rose-300' },
    ...((summary.cashPhoneBuys || 0) + (summary.onlinePhoneBuys || 0) > 0
      ? [{ label: 'Phones bought', ur: 'فون خریدے', value: formatPKR((summary.cashPhoneBuys || 0) + (summary.onlinePhoneBuys || 0)), icon: HandCoins, tone: 'text-amber-600 bg-amber-50 dark:bg-amber-950/50 dark:text-amber-300' }]
      : []),
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 print:max-w-none">
      <PageHeader
        title="Day Closing"
        ur="دن بند کریں"
        icon={Lock}
        tone="emerald"
        description={<>Count the cash in the drawer at the end of the day. The app tells you if anything is short.</>}
        actions={
          canManage ? (
            <div className="flex items-center gap-1.5 print:hidden">
              <Link href={`/day-end?date=${shiftDate(date, -1)}`} className="btn btn-outline" aria-label="Previous day">
                <ChevronLeft className="h-4 w-4" />
              </Link>
              <input
                type="date"
                value={date}
                max={today}
                onChange={(e) => e.target.value && router.push(`/day-end?date=${e.target.value}`)}
                className="field h-10 w-auto"
                aria-label="Choose day"
              />
              <Link
                href={`/day-end?date=${shiftDate(date, 1)}`}
                aria-disabled={isToday}
                className={`btn btn-outline ${isToday ? 'pointer-events-none opacity-40' : ''}`}
                aria-label="Next day"
              >
                <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
          ) : undefined
        }
      />

      {setupMissing && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Day closing is not set up yet. The admin needs to run <b>SQL 022</b> (day_closings) once.
        </div>
      )}

      <section aria-label={`Summary for ${prettyDate(date)}`}>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-bold text-foreground">{isToday ? 'Today' : prettyDate(date)} <span className="font-normal text-muted-foreground">{isToday ? `— ${prettyDate(date)}` : ''}</span></h2>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {tiles.map((t) => (
            <div key={t.label} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center gap-2">
                <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${t.tone}`}><t.icon className="h-4 w-4" /></span>
                <span className="text-xs font-semibold text-muted-foreground">{t.label} <span className="font-urdu">{t.ur}</span></span>
              </div>
              <p className="mt-2 text-xl font-extrabold tracking-tight text-foreground">{t.value}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Cash count */}
        {editing ? (
          <form onSubmit={submit} className="rounded-2xl border border-border bg-card p-5 shadow-sm print:hidden">
            <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
              <Banknote className="h-5 w-5 text-emerald-600" /> Count the cash <span className="font-urdu text-sm font-normal text-muted-foreground">گلے کا کیش</span>
            </h2>
            <div className="mt-4 space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-foreground">Opening cash (morning) <span className="font-urdu font-normal text-muted-foreground">صبح کا کیش</span></span>
                <input inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0" className="field h-12 text-lg font-bold" />
                {lastCounted !== null && (
                  <button type="button" onClick={() => setOpening(String(lastCounted / 100))} className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
                    Use last closing: {formatPKR(lastCounted)}
                  </button>
                )}
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-foreground">Cash counted now <span className="text-destructive">*</span> <span className="font-urdu font-normal text-muted-foreground">ابھی گنا ہوا کیش</span></span>
                <input inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} placeholder="e.g. 45000" autoFocus className="field h-14 text-2xl font-extrabold" aria-required="true" />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-foreground">Note (optional)</span>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} placeholder="e.g. Rs 500 given to helper" className="field" />
              </label>
            </div>

            <div className="mt-5 space-y-2 rounded-xl bg-muted/50 p-4 text-sm">
              <Row label="Opening cash" value={formatPKR(toPaisas(opening))} />
              <Row label="+ Cash received" value={formatPKR(summary.cashReceived)} />
              <Row label="− Cash expenses" value={formatPKR(summary.cashExpenses)} />
              {summary.cashPhoneBuys > 0 && <Row label="− Phones bought from customers" value={formatPKR(summary.cashPhoneBuys)} />}
              <div className="border-t border-border pt-2"><Row label="Cash should be" value={formatPKR(expected)} strong /></div>
              {counted.trim() !== '' && (
                <div className="flex items-center justify-between pt-1">
                  <span className="font-semibold text-foreground">Result</span>
                  <DiffBadge diff={diff} />
                </div>
              )}
            </div>

            {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}

            <div className="mt-4 flex gap-2">
              <button type="submit" disabled={pending || setupMissing} className="btn btn-primary h-12 flex-1 justify-center text-base">
                {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Lock className="h-5 w-5" />}
                {closing ? 'Save changes' : 'Close the day'} <span className="font-urdu text-sm">دن بند کریں</span>
              </button>
              {closing && (
                <button type="button" onClick={() => setEditing(false)} className="btn btn-outline h-12">Cancel</button>
              )}
            </div>
          </form>
        ) : closing ? (
          <div className="rounded-2xl border border-emerald-200 bg-card p-5 shadow-sm dark:border-emerald-900">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-2 text-base font-bold text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-5 w-5" /> Day closed <span className="font-urdu text-sm font-normal">دن بند ہو گیا</span></p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  by {closing.closed_by_name} at {new Date(closing.updated_at).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' })}
                </p>
              </div>
              <DiffBadge diff={closing.difference} big />
            </div>
            <div className="mt-4 space-y-2 rounded-xl bg-muted/50 p-4 text-sm">
              <Row label="Opening cash" value={formatPKR(closing.opening_cash)} />
              <Row label="+ Cash received" value={formatPKR(closing.cash_received)} />
              <Row label="− Cash expenses" value={formatPKR(closing.cash_expenses)} />
              {!!closing.cash_phone_buys && <Row label="− Phones bought from customers" value={formatPKR(closing.cash_phone_buys)} />}
              <div className="border-t border-border pt-2"><Row label="Cash should be" value={formatPKR(closing.expected_cash)} strong /></div>
              <Row label="Cash counted" value={formatPKR(closing.counted_cash)} strong />
              {closing.notes && <p className="pt-1 text-xs text-muted-foreground">Note: {closing.notes}</p>}
            </div>
            {(summary.cashReceived !== closing.cash_received || summary.cashExpenses !== closing.cash_expenses || (summary.cashPhoneBuys || 0) !== (closing.cash_phone_buys || 0)) && (
              <p className="mt-3 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                New sales or expenses were added after closing. {canManage ? 'Press Edit and save again to update.' : 'Ask the owner to update the closing.'}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2 print:hidden">
              <a href={waLink(shareText, ownerWhatsapp)} target="_blank" rel="noopener noreferrer" className="btn btn-success">
                <MessageCircle className="h-4 w-4" /> {ownerWhatsapp ? 'Send to owner' : 'Send on WhatsApp'}
              </a>
              <button type="button" onClick={() => window.print()} className="btn btn-outline"><Printer className="h-4 w-4" /> Print</button>
              {canManage && (
                <button type="button" onClick={() => setEditing(true)} className="btn btn-outline"><Pencil className="h-4 w-4" /> Edit</button>
              )}
            </div>
          </div>
        ) : null}

        {/* History (owner/manager) */}
        {canManage && (
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm print:hidden">
            <div className="border-b border-border px-5 py-3.5">
              <h2 className="text-base font-bold text-foreground">Past closings <span className="font-urdu text-sm font-normal text-muted-foreground">پچھلے دن</span></h2>
            </div>
            {history.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted-foreground">No day has been closed yet.</p>
            ) : (
              <div className="max-h-[460px] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted/80 text-left text-[11px] uppercase tracking-wide text-muted-foreground backdrop-blur">
                    <tr><th className="px-4 py-2.5">Day</th><th className="px-4 py-2.5 text-right">Sale</th><th className="px-4 py-2.5 text-right">Counted</th><th className="px-4 py-2.5 text-right">Result</th></tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {history.map((h) => (
                      <tr key={h.id} className={`cursor-pointer hover:bg-muted/50 ${h.business_date === date ? 'bg-indigo-50/60 dark:bg-indigo-950/30' : ''}`} onClick={() => router.push(`/day-end?date=${h.business_date}`)}>
                        <td className="px-4 py-2.5">
                          <p className="font-semibold text-foreground">{prettyDate(h.business_date)}</p>
                          <p className="text-[11px] text-muted-foreground">{h.closed_by_name}</p>
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium">{formatPKR(h.total_sales)}</td>
                        <td className="px-4 py-2.5 text-right font-medium">{formatPKR(h.counted_cash)}</td>
                        <td className="px-4 py-2.5 text-right"><DiffBadge diff={h.difference} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={strong ? 'font-semibold text-foreground' : 'text-muted-foreground'}>{label}</span>
      <span className={strong ? 'text-base font-extrabold text-foreground' : 'font-semibold text-foreground'}>{value}</span>
    </div>
  );
}
