'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  X,
  CheckCircle2,
  Copy,
  Check,
} from 'lucide-react';
import type { DashboardMetrics, UserRole, ShopSubscription } from '@/lib/types';
import { formatPKR } from '@/lib/types';
import { SHOPFLOW_PAYMENT_CHANNELS } from '@/lib/payment-channels';
import { Ur } from '@/components/ui/urdu';
import { SubscriptionBanner } from './subscription-banner';
import { FinancialOverviewChart } from './financial-overview-chart';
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
  const greetingUr = pktHour < 12 ? 'صبح بخیر' : pktHour < 17 ? 'دوپہر بخیر' : 'شام بخیر';
  const greetingEn = pktHour < 12 ? 'Good morning' : pktHour < 17 ? 'Good afternoon' : 'Good evening';
  const net = metrics.today_net_profit ?? 0;
  const tiles = HOME_TILES.filter((t) => (!t.manageOnly || canManage) && (!t.permission || hasPermission(role, t.permission)));

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* ================= Salaam ================= */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="emoji flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-3xl shadow-sm dark:bg-amber-950/60" aria-hidden="true">
            👋
          </span>
          <div className="leading-tight">
            <Ur className="block text-2xl font-bold text-foreground sm:text-3xl">السلام علیکم</Ur>
            <p className="text-base font-semibold text-muted-foreground">
              {firstName} · {greetingEn} · <Ur>{greetingUr}</Ur>
            </p>
          </div>
        </div>
        {isOwner && subscription?.status === 'paid' && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1.5 text-sm font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4" /> {subscription.month_name} paid
          </span>
        )}
      </header>

      {isOwner && <SubscriptionBanner subscription={subscription} onPayNow={() => setShowPay(true)} />}

      {/* ================= The one big button ================= */}
      <section className="grid gap-3 sm:grid-cols-[1fr_minmax(220px,0.4fr)]" aria-label="Sale">
        <Link
          href="/sales/new"
          className="group relative flex items-center gap-4 overflow-hidden rounded-3xl border-b-[6px] border-emerald-800 bg-gradient-to-br from-emerald-500 to-emerald-700 p-4 text-white shadow-lg transition active:translate-y-1 active:border-b-2 sm:gap-6 sm:p-6"
        >
          <span className="pointer-events-none absolute -right-6 -top-10 h-40 w-40 rounded-full bg-white/10" />
          <span className="emoji flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-white text-5xl shadow-md sm:h-24 sm:w-24 sm:text-6xl" aria-hidden="true">
            🛒
          </span>
          <span className="relative min-w-0 flex-1 leading-tight">
            <Ur className="block text-4xl font-bold sm:text-5xl">نئی سیل</Ur>
            <span className="mt-1 block text-base font-bold text-white/90 sm:text-lg">New Sale · Bill banayein</span>
          </span>
          <span className="relative hidden h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/20 ring-2 ring-white/50 transition group-hover:translate-x-1 sm:flex">
            <ChevronRight className="h-8 w-8" />
          </span>
          <kbd className="absolute right-3 top-3 hidden rounded-md bg-black/25 px-1.5 font-mono text-xs font-bold lg:block">F2</kbd>
        </Link>
        <Link
          href="/sales"
          className="flex items-center gap-4 rounded-3xl border-2 border-b-[6px] border-emerald-300 bg-emerald-50 p-4 text-emerald-900 shadow-sm transition active:translate-y-1 active:border-b-2 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100 sm:flex-col sm:justify-center sm:text-center"
        >
          <span className="emoji flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white text-3xl shadow-sm dark:bg-emerald-900" aria-hidden="true">
            🧾
          </span>
          <span className="leading-tight">
            <Ur className="block text-2xl font-bold">سیل کا ریکارڈ</Ur>
            <span className="block text-sm font-bold opacity-75">Sales Record · Purane bill</span>
          </span>
        </Link>
      </section>

      {/* ================= Today's numbers ================= */}
      <section aria-labelledby="today-h" className="space-y-3">
        <SectionHeader id="today-h" emoji="📅" ur="آج کا حساب" en="Today" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MoneyCard emoji="🛍️" ur="آج کی سیل" en="Today's sale" value={metrics.today_sales} sub={`${metrics.today_sales_count ?? 0} bills`} tone="green" href="/sales" />
          <MoneyCard emoji="💵" ur="گلے میں نقد" en="Cash in galla" value={metrics.today_cash} sub="Naqd paisay" tone="teal" />
          {canManage ? (
            <MoneyCard
              emoji={net < 0 ? '📉' : '💰'}
              ur={net < 0 ? 'آج نقصان' : 'آج کی بچت'}
              en={net < 0 ? 'Loss today' : 'Profit today'}
              value={net}
              sub="Laagat aur kharcha nikaal kar"
              tone={net < 0 ? 'red' : 'violet'}
              href="/reports"
            />
          ) : (
            <MoneyCard emoji="📲" ur="آن لائن رقم" en="Online" value={metrics.today_online_received ?? 0} sub="EasyPaisa · JazzCash" tone="sky" />
          )}
          <MoneyCard emoji="📒" ur="کل ادھار" en="Total udhaar" value={metrics.total_udhaar} sub="Logon ke zimme" tone="orange" href="/udhaar" />
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {canManage && <MiniStat emoji="📲" ur="آن لائن آیا" en="Online received" value={metrics.today_online_received ?? 0} />}
          <MiniStat emoji="✍️" ur="آج کا نیا ادھار" en="Udhaar given" value={metrics.today_udhaar_given ?? 0} />
          <MiniStat emoji="🤝" ur="آج کی وصولی" en="Udhaar recovered" value={metrics.today_udhaar_recovered ?? 0} href="/udhaar" />
          {canManage && <MiniStat emoji="💸" ur="نقد خرچہ" en="Cash spent" value={metrics.today_cash_expenses ?? 0} href="/expenses" />}
        </div>
      </section>

      {/* ================= What do you want to do? ================= */}
      <section aria-labelledby="menu-h" className="space-y-3">
        <SectionHeader id="menu-h" emoji="👇" ur="کیا کرنا ہے؟" en="What do you want to do?" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {tiles.map((t) => (
            <PictureTile key={t.href} tile={t} />
          ))}
        </div>
      </section>

      {/* ================= Profit sum (owner / manager) ================= */}
      {canManage && (
        <section aria-labelledby="profit-h" className="grid grid-cols-1 gap-4 xl:grid-cols-5">
          <div className="panel p-4 sm:p-5 xl:col-span-3">
            <SectionHeader id="profit-h" emoji="🧮" ur="آج کی بچت کا حساب" en="Today's profit" />
            <div className="mt-4 grid grid-cols-1 items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
              <SumPart emoji="🛍️" ur="سیل" en="Sale" value={metrics.today_sales} color="bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200" />
              <Op>−</Op>
              <SumPart emoji="📦" ur="مال کی لاگت" en="Item cost" value={metrics.today_cogs ?? 0} color="bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200" />
              <Op>−</Op>
              <SumPart emoji="💸" ur="خرچہ" en="Expenses" value={metrics.today_expenses ?? 0} color="bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200" />
            </div>
            <div
              className={`mt-3 flex items-center justify-between gap-3 rounded-2xl border-2 p-4 ${
                net < 0
                  ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
              }`}
            >
              <span className="flex items-center gap-3">
                <span className="emoji text-4xl" aria-hidden="true">{net < 0 ? '😟' : '😊'}</span>
                <span className="leading-tight">
                  <Ur className="block text-2xl font-bold">= {net < 0 ? 'آج نقصان' : 'آج کی بچت'}</Ur>
                  <span className="text-sm font-bold opacity-80">{net < 0 ? 'Loss today' : 'Real profit'}</span>
                </span>
              </span>
              <span className="font-mono text-2xl font-extrabold tabular-nums sm:text-3xl">{formatPKR(net)}</span>
            </div>
          </div>
          <div className="xl:col-span-2">
            <FinancialOverviewChart
              sales={metrics.today_sales}
              cogs={metrics.today_cogs ?? 0}
              expenses={metrics.today_expenses ?? 0}
              netProfit={net}
              cash={metrics.today_cash}
            />
          </div>
        </section>
      )}

      {/* ================= Low stock ================= */}
      {metrics.low_stock_count > 0 && (
        <Link
          href="/products"
          className="group flex items-center gap-4 rounded-3xl border-2 border-b-[6px] border-amber-300 bg-amber-50 p-4 transition active:translate-y-1 active:border-b-2 dark:border-amber-800 dark:bg-amber-950/30"
        >
          <span className="emoji flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white text-3xl shadow-sm dark:bg-amber-900" aria-hidden="true">
            ⚠️
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <Ur className="block text-lg font-bold text-amber-950 sm:text-xl dark:text-amber-100">مال ختم ہو رہا ہے ({metrics.low_stock_count})</Ur>
            <span className="mt-1 block text-sm font-bold text-amber-900/80 dark:text-amber-200/80">
              {metrics.low_stock_count} item{metrics.low_stock_count > 1 ? 's' : ''} running out · Naya maal mangwayein
            </span>
          </span>
          <ChevronRight className="h-6 w-6 text-amber-800 transition group-hover:translate-x-1 dark:text-amber-200" />
        </Link>
      )}

      {showPay && <PayDialog subscription={subscription} onClose={() => setShowPay(false)} />}
    </div>
  );
}

// ---------------- home tiles ----------------

type TileTone = 'green' | 'teal' | 'violet' | 'red' | 'orange' | 'sky' | 'pink' | 'cyan' | 'slate' | 'amber';

interface HomeTile {
  emoji: string;
  ur: string;
  en: string;
  href: string;
  tone: TileTone;
  shortcut?: string;
  permission?: string;
  manageOnly?: boolean;
}

/** Task-first: what the shopkeeper wants to do, each with a picture. */
const HOME_TILES: HomeTile[] = [
  { emoji: '🤝', ur: 'ادھار وصولی', en: 'Receive udhaar', href: '/udhaar?action=receive', tone: 'green', permission: 'udhaar:payment' },
  { emoji: '📒', ur: 'ادھار کھاتہ', en: 'Udhaar khata', href: '/udhaar', tone: 'orange', shortcut: 'F4', permission: 'udhaar:view' },
  { emoji: '📱', ur: 'مال / اسٹاک', en: 'Stock', href: '/products', tone: 'sky', shortcut: 'F3', permission: 'products:view' },
  { emoji: '📦', ur: 'نیا مال آیا', en: 'Stock in', href: '/purchases/new', tone: 'cyan', shortcut: 'F7', manageOnly: true, permission: 'purchases:create' },
  { emoji: '👥', ur: 'گاہک', en: 'Customers', href: '/customers', tone: 'pink', shortcut: 'F6', permission: 'customers:view' },
  { emoji: '💸', ur: 'خرچہ لکھیں', en: 'Add expense', href: '/expenses?action=add', tone: 'red', shortcut: 'F9', manageOnly: true, permission: 'expenses:create' },
  { emoji: '🚚', ur: 'سپلائر / ڈیلر', en: 'Suppliers', href: '/suppliers', tone: 'teal', shortcut: 'F8', manageOnly: true, permission: 'suppliers:view' },
  { emoji: '📊', ur: 'حساب کتاب', en: 'Reports', href: '/reports', tone: 'violet', manageOnly: true, permission: 'reports:view' },
  { emoji: '⚙️', ur: 'سیٹنگ', en: 'Settings', href: '/settings', tone: 'slate', manageOnly: true },
];

const TILE_TONE: Record<TileTone, string> = {
  green: 'bg-emerald-100 border-emerald-300 text-emerald-950 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-100',
  teal: 'bg-teal-100 border-teal-300 text-teal-950 dark:bg-teal-950/50 dark:border-teal-800 dark:text-teal-100',
  violet: 'bg-violet-100 border-violet-300 text-violet-950 dark:bg-violet-950/50 dark:border-violet-800 dark:text-violet-100',
  red: 'bg-rose-100 border-rose-300 text-rose-950 dark:bg-rose-950/50 dark:border-rose-800 dark:text-rose-100',
  orange: 'bg-orange-100 border-orange-300 text-orange-950 dark:bg-orange-950/50 dark:border-orange-800 dark:text-orange-100',
  sky: 'bg-sky-100 border-sky-300 text-sky-950 dark:bg-sky-950/50 dark:border-sky-800 dark:text-sky-100',
  pink: 'bg-pink-100 border-pink-300 text-pink-950 dark:bg-pink-950/50 dark:border-pink-800 dark:text-pink-100',
  cyan: 'bg-cyan-100 border-cyan-300 text-cyan-950 dark:bg-cyan-950/50 dark:border-cyan-800 dark:text-cyan-100',
  slate: 'bg-slate-100 border-slate-300 text-slate-900 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-100',
  amber: 'bg-amber-100 border-amber-300 text-amber-950 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-100',
};

const MONEY_TONE: Record<'green' | 'teal' | 'violet' | 'red' | 'orange' | 'sky', string> = {
  green: 'from-emerald-500 to-emerald-700 border-emerald-800',
  teal: 'from-teal-500 to-teal-700 border-teal-800',
  violet: 'from-violet-500 to-violet-700 border-violet-800',
  red: 'from-rose-500 to-rose-700 border-rose-800',
  orange: 'from-orange-400 to-orange-600 border-orange-700',
  sky: 'from-sky-500 to-sky-700 border-sky-800',
};

function PictureTile({ tile: t }: { tile: HomeTile }) {
  return (
    <Link
      href={t.href}
      className={`relative flex min-h-[132px] flex-col items-center justify-center gap-1.5 rounded-3xl border-2 border-b-[6px] p-3 text-center shadow-sm transition hover:-translate-y-0.5 hover:shadow-md active:translate-y-1 active:border-b-2 ${TILE_TONE[t.tone]}`}
    >
      {t.shortcut && (
        <kbd className="absolute right-2 top-2 hidden rounded-md bg-black/10 px-1.5 font-mono text-[11px] font-bold lg:block dark:bg-white/10">{t.shortcut}</kbd>
      )}
      <span className="emoji flex h-16 w-16 items-center justify-center rounded-full bg-white text-4xl shadow-sm dark:bg-white/10" aria-hidden="true">
        {t.emoji}
      </span>
      <Ur className="block text-xl font-bold leading-snug">{t.ur}</Ur>
      <span className="-mt-1 text-xs font-bold opacity-70">{t.en}</span>
    </Link>
  );
}

function MoneyCard({
  emoji,
  ur,
  en,
  value,
  sub,
  tone,
  href,
}: {
  emoji: string;
  ur: string;
  en: string;
  value: number;
  sub: string;
  tone: keyof typeof MONEY_TONE;
  href?: string;
}) {
  const body = (
    <>
      <span className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-white/10" />
      <div className="flex items-center gap-2">
        <span className="emoji flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-2xl shadow-sm" aria-hidden="true">
          {emoji}
        </span>
        <span className="min-w-0 leading-tight">
          <Ur className="block truncate text-lg font-bold">{ur}</Ur>
          <span className="block truncate text-xs font-bold text-white/80">{en}</span>
        </span>
      </div>
      <div className="mt-2 font-mono text-2xl font-extrabold tabular-nums tracking-tight sm:text-3xl">{formatPKR(value)}</div>
      <div className="text-xs font-semibold text-white/85">{sub}</div>
    </>
  );
  const cls = `relative block overflow-hidden rounded-3xl border-b-[6px] bg-gradient-to-br p-3.5 text-white shadow-md sm:p-4 ${MONEY_TONE[tone]}`;
  return href ? (
    <Link href={href} className={`${cls} transition active:translate-y-1 active:border-b-2`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function MiniStat({ emoji, ur, en, value, href }: { emoji: string; ur: string; en: string; value: number; href?: string }) {
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span className="emoji text-2xl" aria-hidden="true">{emoji}</span>
        <span className="min-w-0 leading-tight">
          <Ur className="block text-base font-bold text-foreground">{ur}</Ur>
          <span className="block text-[11px] font-semibold text-muted-foreground">{en}</span>
        </span>
      </span>
      <span className="font-mono text-lg font-extrabold tabular-nums text-foreground">{formatPKR(value)}</span>
    </>
  );
  const cls =
    'flex flex-col gap-1 rounded-2xl border border-border bg-card px-3 py-2.5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:gap-2';
  return href ? (
    <Link href={href} className={`${cls} transition hover:border-primary/40`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function SectionHeader({ id, emoji, ur, en }: { id?: string; emoji: string; ur: string; en: string }) {
  return (
    <h2 id={id} className="flex items-center gap-2">
      <span className="emoji text-2xl" aria-hidden="true">{emoji}</span>
      <Ur className="text-2xl font-bold text-foreground">{ur}</Ur>
      <span className="text-sm font-bold text-muted-foreground">· {en}</span>
    </h2>
  );
}

function SumPart({ emoji, ur, en, value, color }: { emoji: string; ur: string; en: string; value: number; color: string }) {
  return (
    <div className={`flex items-center gap-3 rounded-2xl p-3 sm:flex-col sm:items-start sm:gap-1 ${color}`}>
      <span className="emoji text-3xl" aria-hidden="true">{emoji}</span>
      <span className="min-w-0 flex-1 leading-tight">
        <Ur className="block text-lg font-bold">{ur}</Ur>
        <span className="block text-xs font-bold opacity-75">{en}</span>
      </span>
      <span className="font-mono text-xl font-extrabold tabular-nums">{formatPKR(value)}</span>
    </div>
  );
}

function Op({ children }: { children: React.ReactNode }) {
  return <span className="hidden self-center text-center text-3xl font-bold text-muted-foreground sm:block">{children}</span>;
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
