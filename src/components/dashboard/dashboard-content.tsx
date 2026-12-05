'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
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
import { LockedNotice } from './locked-notice';
import { SetupGuide } from './setup-guide';
import { toast } from 'sonner';
import { hasPermission } from '@/lib/permissions';

interface DashboardContentProps {
  metrics: DashboardMetrics;
  userName: string;
  role: UserRole;
  subscription?: ShopSubscription | null;
  /** Current hour in Pakistan, computed on the server (no hydration mismatch) */
  pktHour: number;
  locked?: boolean;
  showSetup?: boolean;
  shopName?: string;
}

export function DashboardContent({ metrics, userName, role, subscription, pktHour, locked = false, showSetup = false, shopName = '' }: DashboardContentProps) {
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
      {locked && <LockedNotice compact />}
      {showSetup && <SetupGuide shopName={shopName} />}

      {/* ================= Today ================= */}
      <section aria-labelledby="today-h" className="space-y-2.5">
        <SectionHeader id="today-h" en="Today" ur="آج کا حساب" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile icon={ShoppingBag} tone="emerald" en="Today's sale" ur="آج کی سیل" value={formatPKR(metrics.today_sales)} note={`${metrics.today_sales_count ?? 0} bills`} href={go.sale} />
          {canManage ? (
            <StatTile icon={Wallet} tone="rose" en="Expenses today" ur="آج کا خرچہ" value={formatPKR(metrics.today_expenses ?? 0)} note="Rent, bills, staff, other" href="/expenses" />
          ) : (
            <StatTile icon={ReceiptText} tone="slate" en="Bills today" ur="آج کے بل" value={String(metrics.today_sales_count ?? 0)} note="Completed sales" href={go.sale} />
          )}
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
            <StatTile icon={Smartphone} tone="indigo" en="Items in stock" ur="اسٹاک میں" value={String(metrics.total_products ?? 0)} note={`${metrics.low_stock_count ?? 0} running low`} href="/products" />
          )}
        </div>
      </section>

      {/* ================= Quick access ================= */}
      <section aria-labelledby="menu-h" className="space-y-2.5">
        <SectionHeader id="menu-h" en="Quick access" ur="جلدی کام" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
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
  emerald: { icon: 'bg-[#34c759] text-white shadow-sm', value: 'text-emerald-700 dark:text-emerald-400', hover: 'hover:bg-muted/60' },
  teal: { icon: 'bg-[#30b0c7] text-white shadow-sm', value: 'text-teal-700 dark:text-teal-400', hover: 'hover:bg-muted/60' },
  sky: { icon: 'bg-[#007aff] text-white shadow-sm', value: 'text-sky-700 dark:text-sky-400', hover: 'hover:bg-muted/60' },
  violet: { icon: 'bg-[#af52de] text-white shadow-sm', value: 'text-violet-700 dark:text-violet-400', hover: 'hover:bg-muted/60' },
  rose: { icon: 'bg-[#ff3b30] text-white shadow-sm', value: 'text-rose-700 dark:text-rose-400', hover: 'hover:bg-muted/60' },
  slate: { icon: 'bg-[#8e8e93] text-white shadow-sm', value: 'text-foreground', hover: 'hover:bg-muted/60' },
  cyan: { icon: 'bg-[#32ade6] text-white shadow-sm', value: 'text-cyan-700', hover: 'hover:bg-muted/60' },
  pink: { icon: 'bg-[#ff2d55] text-white shadow-sm', value: 'text-pink-700', hover: 'hover:bg-muted/60' },
  amber: { icon: 'bg-[#ff9500] text-white shadow-sm', value: 'text-amber-700', hover: 'hover:bg-muted/60' },
  indigo: { icon: 'bg-[#5856d6] text-white shadow-sm', value: 'text-indigo-700', hover: 'hover:bg-muted/60' },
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
      className={`group relative flex min-h-[88px] items-center gap-4 rounded-xl border border-black/[0.06] bg-card px-4 py-3 shadow-[0_1px_3px_rgb(0_0_0/0.05)] transition hover:shadow-md dark:border-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${TONE[t.tone].hover}`}
    >
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] ${TONE[t.tone].icon}`}>
        <Icon className="h-6 w-6" />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block text-base font-semibold text-foreground">{t.en}</span>
        <Ur className="block truncate text-sm text-muted-foreground">{t.ur}</Ur>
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
