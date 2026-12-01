'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Banknote,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  FileText,
  Lock,
  PackagePlus,
  Plus,
  ReceiptText,
  Settings,
  ShoppingBag,
  Smartphone,
  TrendingDown,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { DashboardMetrics, UserRole, ShopSubscription } from '@/lib/types';
import { formatPKR } from '@/lib/types';
import { SHOPFLOW_PAYMENT_CHANNELS } from '@/lib/payment-channels';
import { Ur } from '@/components/ui/urdu';
import { SubscriptionBanner } from './subscription-banner';
import { toast } from 'sonner';
import { hasPermission } from '@/lib/permissions';

interface DashboardContentProps {
  metrics: DashboardMetrics;
  userName: string;
  role: UserRole;
  subscription?: ShopSubscription | null;
  /** Current hour in Pakistan, computed on the server (no hydration mismatch) */
  pktHour: number;
}

export function DashboardContent({ metrics, userName, role, subscription, pktHour }: DashboardContentProps) {
  const [showPay, setShowPay] = useState(false);
  const firstName = userName.split(' ')[0] || userName;
  const canManage = role === 'shop_owner' || role === 'manager';
  const isOwner = role === 'shop_owner';
  const greetingEn = pktHour < 12 ? 'Good morning' : pktHour < 17 ? 'Good afternoon' : 'Good evening';
  const net = metrics.today_net_profit ?? 0;
  const tiles = HOME_TILES.filter((t) => (!t.manageOnly || canManage) && (!t.permission || hasPermission(role, t.permission)));

  // Where each number opens: today's report for owners/managers, Sales
  // Record for cashiers (who cannot open Reports).
  const go = {
    sale: canManage ? '/reports?range=today&tab=sales' : '/sales',
    cash: canManage ? '/reports?range=today&tab=pnl' : '/sales',
    online: canManage ? '/reports?range=today&tab=sales' : '/sales',
    profit: '/reports?range=today&tab=pnl',
    lowStock: '/products?stock=low',
  };

  return (
    <div className="space-y-5">
      {/* ================= Main actions (left) + greeting ================= */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Link
            href="/sales/new"
            className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-emerald-600 px-3 text-[15px] font-semibold sm:px-5 sm:text-base text-white shadow-sm transition hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 active:bg-emerald-800"
          >
            <Plus className="h-5 w-5" />
            New Sale
            <kbd className="ml-1 hidden rounded bg-white/20 px-1.5 font-mono text-[11px] font-semibold lg:inline">F2</kbd>
          </Link>
          <Link
            href="/sales"
            className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-border bg-card px-3 text-[15px] font-semibold sm:px-5 sm:text-base text-foreground shadow-sm transition hover:border-slate-300 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <ReceiptText className="h-5 w-5 text-muted-foreground" />
            Sales Record
          </Link>
        </div>

        <div className="sm:text-right">
          <p className="flex flex-wrap items-baseline gap-x-2 text-base font-semibold text-foreground sm:justify-end">
            <span>
              {greetingEn}, {firstName}
            </span>
            <Ur className="text-sm font-normal text-muted-foreground">السلام علیکم</Ur>
          </p>
          {isOwner && subscription?.status === 'paid' && (
            <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" /> {subscription.month_name} paid
            </span>
          )}
        </div>
      </header>

      {isOwner && <SubscriptionBanner subscription={subscription} onPayNow={() => setShowPay(true)} />}

      {/* ================= Today ================= */}
      <section aria-labelledby="today-h" className="space-y-2.5">
        <SectionHeader id="today-h" en="Today" ur="آج کا حساب" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile icon={ShoppingBag} tone="emerald" en="Today's sale" ur="آج کی سیل" value={formatPKR(metrics.today_sales)} note={`${metrics.today_sales_count ?? 0} bills`} href={go.sale} />
          <StatTile icon={Banknote} tone="teal" en="Cash in galla" ur="گلے میں نقد" value={formatPKR(metrics.today_cash)} note="After cash expenses" href={go.cash} />
          <StatTile icon={Smartphone} tone="sky" en="Online" ur="آن لائن رقم" value={formatPKR(metrics.today_online_received ?? 0)} note="EasyPaisa · JazzCash · Bank" href={go.online} />
          {canManage ? (
            <StatTile
              icon={net < 0 ? TrendingDown : TrendingUp}
              tone={net < 0 ? 'rose' : 'violet'}
              en={net < 0 ? 'Loss today' : 'Profit today'}
              ur={net < 0 ? 'آج نقصان' : 'آج کی بچت'}
              value={formatPKR(net)}
              note="After cost & expenses"
              href={go.profit}
            />
          ) : (
            <StatTile icon={ReceiptText} tone="slate" en="Bills today" ur="آج کے بل" value={String(metrics.today_sales_count ?? 0)} note="Completed sales" href={go.sale} />
          )}
        </div>
      </section>

      {/* ================= Quick access ================= */}
      <section aria-labelledby="menu-h" className="space-y-2.5">
        <SectionHeader id="menu-h" en="Quick access" ur="جلدی کام" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-9">
          {tiles.map((t) => (
            <ActionTile key={t.href} tile={t} />
          ))}
        </div>
      </section>

      {/* ================= Low stock ================= */}
      {metrics.low_stock_count > 0 && (
        <Link
          href={go.lowStock}
          className="group flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 transition hover:border-amber-300 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/30 dark:hover:bg-amber-950/50"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-sm font-semibold text-amber-950 dark:text-amber-100">
              {metrics.low_stock_count} item{metrics.low_stock_count > 1 ? 's' : ''} running low
            </span>
            <Ur className="block text-xs text-amber-900/80 dark:text-amber-200/80">مال ختم ہو رہا ہے — نیا مال منگوائیں</Ur>
          </span>
          <span className="text-sm font-semibold text-amber-800 dark:text-amber-200">View</span>
          <ChevronRight className="h-4 w-4 text-amber-800 transition group-hover:translate-x-0.5 dark:text-amber-200" />
        </Link>
      )}

      {showPay && <PayDialog subscription={subscription} onClose={() => setShowPay(false)} />}
    </div>
  );
}

// ---------------- pieces ----------------

type Tone = 'emerald' | 'teal' | 'sky' | 'violet' | 'rose' | 'slate' | 'cyan' | 'pink' | 'amber' | 'indigo';

const TONE: Record<Tone, { icon: string; value: string; hover: string }> = {
  emerald: { icon: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400', value: 'text-emerald-700 dark:text-emerald-400', hover: 'hover:border-emerald-300 dark:hover:border-emerald-800' },
  teal: { icon: 'bg-teal-50 text-teal-600 dark:bg-teal-950 dark:text-teal-400', value: 'text-teal-700 dark:text-teal-400', hover: 'hover:border-teal-300 dark:hover:border-teal-800' },
  sky: { icon: 'bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-400', value: 'text-sky-700 dark:text-sky-400', hover: 'hover:border-sky-300 dark:hover:border-sky-800' },
  violet: { icon: 'bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-400', value: 'text-violet-700 dark:text-violet-400', hover: 'hover:border-violet-300 dark:hover:border-violet-800' },
  rose: { icon: 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400', value: 'text-rose-700 dark:text-rose-400', hover: 'hover:border-rose-300 dark:hover:border-rose-800' },
  slate: { icon: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300', value: 'text-foreground', hover: 'hover:border-slate-300 dark:hover:border-slate-600' },
  cyan: { icon: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-950 dark:text-cyan-400', value: 'text-cyan-700', hover: 'hover:border-cyan-300 dark:hover:border-cyan-800' },
  pink: { icon: 'bg-pink-50 text-pink-600 dark:bg-pink-950 dark:text-pink-400', value: 'text-pink-700', hover: 'hover:border-pink-300 dark:hover:border-pink-800' },
  amber: { icon: 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400', value: 'text-amber-700', hover: 'hover:border-amber-300 dark:hover:border-amber-800' },
  indigo: { icon: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400', value: 'text-indigo-700', hover: 'hover:border-indigo-300 dark:hover:border-indigo-800' },
};

interface HomeTile {
  icon: LucideIcon;
  en: string;
  ur: string;
  href: string;
  tone: Tone;
  shortcut?: string;
  permission?: string;
  manageOnly?: boolean;
}

const HOME_TILES: HomeTile[] = [
  { icon: Smartphone, en: 'Stock', ur: 'مال / اسٹاک', href: '/products', tone: 'sky', shortcut: 'F3', permission: 'products:view' },
  { icon: PackagePlus, en: 'Stock In', ur: 'نیا مال آیا', href: '/purchases/new', tone: 'cyan', shortcut: 'F7', manageOnly: true, permission: 'purchases:create' },
  { icon: Users, en: 'Customers', ur: 'گاہک', href: '/customers', tone: 'pink', shortcut: 'F6', permission: 'customers:view' },
  { icon: FileText, en: 'Invoice Form', ur: 'بل فارم', href: '/sales/invoice', tone: 'amber', permission: 'sales:create' },
  { icon: Lock, en: 'Day Closing', ur: 'دن بند کریں', href: '/day-end', tone: 'emerald' },
  { icon: Wallet, en: 'Add Expense', ur: 'خرچہ لکھیں', href: '/expenses?action=add', tone: 'rose', shortcut: 'F9', manageOnly: true, permission: 'expenses:create' },
  { icon: Truck, en: 'Suppliers', ur: 'سپلائر', href: '/suppliers', tone: 'teal', shortcut: 'F8', manageOnly: true, permission: 'suppliers:view' },
  { icon: BarChart3, en: 'Reports', ur: 'حساب کتاب', href: '/reports', tone: 'violet', manageOnly: true, permission: 'reports:view' },
  { icon: Settings, en: 'Settings', ur: 'سیٹنگ', href: '/settings', tone: 'slate', manageOnly: true },
];

function ActionTile({ tile: t }: { tile: HomeTile }) {
  const Icon = t.icon;
  return (
    <Link
      href={t.href}
      title={t.shortcut ? `${t.en} (${t.shortcut})` : t.en}
      className={`group relative flex items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-sm transition hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${TONE[t.tone].hover}`}
    >
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${TONE[t.tone].icon}`}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block text-sm font-semibold text-foreground">{t.en}</span>
        <Ur className="block truncate text-xs text-muted-foreground">{t.ur}</Ur>
      </span>
    </Link>
  );
}

function StatTile({
  icon: Icon,
  tone,
  en,
  ur,
  value,
  note,
  href,
}: {
  icon: LucideIcon;
  tone: Tone;
  en: string;
  ur: string;
  value: string;
  note: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className={`group block rounded-xl border border-border bg-card p-4 shadow-sm transition hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${TONE[tone].hover}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 leading-tight">
          <p className="truncate text-sm font-medium text-muted-foreground">{en}</p>
          <Ur className="block truncate text-xs text-muted-foreground/80">{ur}</Ur>
        </div>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${TONE[tone].icon}`}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
      </div>
      <p className={`mt-2 font-mono text-2xl font-bold tabular-nums tracking-tight ${TONE[tone].value}`}>{value}</p>
      <p className="mt-0.5 truncate text-xs text-muted-foreground">{note}</p>
    </Link>
  );
}

function SectionHeader({ id, en, ur }: { id?: string; en: string; ur: string }) {
  return (
    <h2 id={id} className="flex items-baseline gap-2">
      <span className="text-base font-semibold text-foreground">{en}</span>
      <Ur className="text-sm text-muted-foreground">{ur}</Ur>
    </h2>
  );
}

function PayDialog({ subscription, onClose }: { subscription?: ShopSubscription | null; onClose: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(key);
        toast.success('Copied', { duration: 1500 });
        setTimeout(() => setCopied(null), 1800);
      },
      () => toast.error('Could not copy')
    );
  };
  const rows = [
    { key: 'wallet', label: 'EasyPaisa / JazzCash', value: SHOPFLOW_PAYMENT_CHANNELS.walletNumber, color: 'bg-emerald-500' },
    { key: 'iban', label: SHOPFLOW_PAYMENT_CHANNELS.bankName, value: SHOPFLOW_PAYMENT_CHANNELS.iban, color: 'bg-sky-500' },
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-card shadow-2xl animate-in slide-in-from-bottom-4 sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <p className="text-lg font-bold text-foreground">Pay ShopFlow fee</p>
            <Ur className="text-muted-foreground">فیس جمع کروائیں</Ur>
          </div>
          <button onClick={onClose} className="icon-btn" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-3 p-5">
          <div className="flex items-center justify-between rounded-2xl bg-muted p-4">
            <span className="text-sm text-muted-foreground">{subscription?.month_name || 'This month'}</span>
            <span className="font-mono text-2xl font-extrabold">
              {subscription ? formatPKR(subscription.amount) : SHOPFLOW_PAYMENT_CHANNELS.monthlyFee}
            </span>
          </div>
          {rows.map((r) => (
            <div key={r.key} className="flex items-center gap-3 rounded-2xl border border-border p-3">
              <span className={`h-10 w-1.5 rounded-full ${r.color}`} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{r.label}</p>
                <p className="break-all font-mono text-base font-bold">{r.value}</p>
                <p className="text-sm text-muted-foreground">{SHOPFLOW_PAYMENT_CHANNELS.accountTitle}</p>
              </div>
              <button
                onClick={() => copy(r.value, r.key)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border hover:bg-muted"
                aria-label={`Copy ${r.label}`}
              >
                {copied === r.key ? <Check className="h-5 w-5 text-emerald-600" /> : <Copy className="h-5 w-5" />}
              </button>
            </div>
          ))}
          <p className="rounded-xl bg-violet-50 p-3 text-sm text-violet-900 dark:bg-violet-950/40 dark:text-violet-200">
            Send the receipt screenshot on WhatsApp <strong className="font-mono">{SHOPFLOW_PAYMENT_CHANNELS.whatsapp}</strong>.
            <br />
            <Ur>رقم بھیجنے کے بعد رسید کی تصویر واٹس ایپ پر بھیجیں۔</Ur>
          </p>
          <button onClick={onClose} className="btn btn-primary w-full">
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
