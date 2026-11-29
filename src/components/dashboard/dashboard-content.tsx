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
  // Where each number opens: today's report for owners/managers, the
  // matching screen for cashiers (who cannot open Reports).
  const go = {
    sale: canManage ? '/reports?range=today&tab=sales' : '/sales',
    cash: canManage ? '/reports?range=today&tab=pnl' : '/sales',
    profit: '/reports?range=today&tab=pnl',
    online: canManage ? '/reports?range=today&tab=sales' : '/sales',
    udhaar: '/udhaar',
    udhaarHistory: '/udhaar?action=history',
    expenses: canManage ? '/reports?range=today&tab=expenses' : '/expenses',
    lowStock: '/products?stock=low',
  };
  const tiles = HOME_TILES.filter((t) => (!t.manageOnly || canManage) && (!t.permission || hasPermission(role, t.permission)));

  return (
    <div className="space-y-5">
      {/* ================= Salaam + main actions ================= */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <Ur className="text-2xl font-bold text-foreground">السلام علیکم</Ur>
            <span className="text-base font-semibold text-muted-foreground">
              {firstName} · {greetingEn} <Ur className="text-sm">({greetingUr})</Ur>
            </span>
          </div>
          {isOwner && subscription?.status === 'paid' && (
            <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" /> {subscription.month_name} paid
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center">
          <Link
            href="/sales"
            className="order-2 flex h-16 items-center gap-2.5 rounded-xl border border-border bg-card px-4 shadow-sm transition duration-150 hover:-translate-y-0.5 hover:border-emerald-300 hover:bg-emerald-50/70 hover:shadow-md active:scale-[0.98] sm:order-1 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/40"
          >
            <span className="emoji text-2xl" aria-hidden="true">🧾</span>
            <span className="leading-tight">
              <Ur className="block text-lg font-bold text-foreground">سیل کا ریکارڈ</Ur>
              <span className="block text-[11px] font-semibold text-muted-foreground">Sales Record</span>
            </span>
          </Link>
          <Link
            href="/sales/new"
            className="order-1 flex h-16 items-center gap-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 text-white shadow-md transition duration-150 hover:-translate-y-0.5 hover:from-emerald-500 hover:to-teal-500 hover:shadow-lg active:scale-[0.98] sm:order-2 sm:px-5"
          >
            <span className="emoji flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-2xl" aria-hidden="true">
              🛒
            </span>
            <span className="flex-1 leading-tight">
              <Ur className="block text-2xl font-bold">نئی سیل</Ur>
              <span className="block text-[11px] font-semibold text-white/85">New Sale · Bill banayein</span>
            </span>
            <kbd className="hidden rounded bg-black/20 px-1.5 font-mono text-[11px] font-bold lg:inline">F2</kbd>
            <ChevronRight className="h-5 w-5" />
          </Link>
        </div>
      </header>

      {isOwner && <SubscriptionBanner subscription={subscription} onPayNow={() => setShowPay(true)} />}

      {/* ================= Today's numbers ================= */}
      <section aria-labelledby="today-h" className="space-y-2.5">
        <SectionHeader id="today-h" emoji="📅" ur="آج کا حساب" en="Today" />
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <MoneyCard emoji="🛍️" ur="آج کی سیل" en="Today's sale" value={metrics.today_sales} sub={`${metrics.today_sales_count ?? 0} bills`} tone="green" href={go.sale} />
          <MoneyCard emoji="💵" ur="گلے میں نقد" en="Cash in galla" value={metrics.today_cash} sub="Naqd paisay" tone="teal" href={go.cash} />
          {canManage ? (
            <MoneyCard
              emoji={net < 0 ? '📉' : '💰'}
              ur={net < 0 ? 'آج نقصان' : 'آج کی بچت'}
              en={net < 0 ? 'Loss today' : 'Profit today'}
              value={net}
              sub="Laagat aur kharcha nikaal kar"
              tone={net < 0 ? 'red' : 'violet'}
              href={go.profit}
            />
          ) : (
            <MoneyCard emoji="📲" ur="آن لائن رقم" en="Online" value={metrics.today_online_received ?? 0} sub="EasyPaisa · JazzCash" tone="sky" href={go.online} />
          )}
          <MoneyCard emoji="📒" ur="کل ادھار" en="Total udhaar" value={metrics.total_udhaar} sub="Logon ke zimme" tone="orange" href={go.udhaar} />
        </div>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {canManage && <MiniStat emoji="📲" ur="آن لائن آیا" en="Online received" value={metrics.today_online_received ?? 0} tone="sky" href={go.online} />}
          <MiniStat emoji="✍️" ur="آج کا نیا ادھار" en="Udhaar given" value={metrics.today_udhaar_given ?? 0} tone="orange" href={go.udhaarHistory} />
          <MiniStat emoji="🤝" ur="آج کی وصولی" en="Udhaar recovered" value={metrics.today_udhaar_recovered ?? 0} tone="green" href={go.udhaarHistory} />
          {canManage && <MiniStat emoji="💸" ur="نقد خرچہ" en="Cash spent" value={metrics.today_cash_expenses ?? 0} tone="red" href={go.expenses} />}
        </div>
      </section>

      {/* ================= What do you want to do? ================= */}
      <section aria-labelledby="menu-h" className="space-y-2.5">
        <SectionHeader id="menu-h" emoji="👇" ur="کیا کرنا ہے؟" en="What do you want to do?" />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(124px,1fr))] gap-2.5">
          {tiles.map((t) => (
            <PictureTile key={t.href} tile={t} />
          ))}
        </div>
      </section>

      {/* ================= Profit sum (owner / manager) ================= */}
      {canManage && (
        <section aria-labelledby="profit-h" className="grid grid-cols-1 gap-4 xl:grid-cols-5">
          <div className="panel p-4 xl:col-span-3">
            <SectionHeader id="profit-h" emoji="🧮" ur="آج کی بچت کا حساب" en="Today's profit" />
            <div className="mt-3 grid grid-cols-1 items-stretch gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
              <SumPart href={go.sale} emoji="🛍️" ur="سیل" en="Sale" value={metrics.today_sales} color="bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-950" />
              <Op>−</Op>
              <SumPart href={go.profit} emoji="📦" ur="مال کی لاگت" en="Item cost" value={metrics.today_cogs ?? 0} color="bg-sky-50 text-sky-800 hover:bg-sky-100 dark:bg-sky-950/50 dark:text-sky-200 dark:hover:bg-sky-950" />
              <Op>−</Op>
              <SumPart href={go.expenses} emoji="💸" ur="خرچہ" en="Expenses" value={metrics.today_expenses ?? 0} color="bg-rose-50 text-rose-800 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-950" />
            </div>
            <Link
              href={go.profit}
              className={`mt-2.5 flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 ${
                net < 0
                  ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
              }`}
            >
              <span className="flex items-center gap-3">
                <span className="emoji text-2xl" aria-hidden="true">{net < 0 ? '😟' : '😊'}</span>
                <span className="leading-tight">
                  <Ur className="block text-lg font-bold">= {net < 0 ? 'آج نقصان' : 'آج کی بچت'}</Ur>
                  <span className="text-xs font-bold opacity-80">{net < 0 ? 'Loss today' : 'Real profit'}</span>
                </span>
              </span>
              <span className="font-mono text-xl font-extrabold tabular-nums sm:text-2xl">{formatPKR(net)}</span>
            </Link>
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
          href={go.lowStock}
          className="group flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 transition hover:border-amber-400 hover:bg-amber-100 hover:shadow-md dark:border-amber-800 dark:bg-amber-950/30 dark:hover:bg-amber-950/60"
        >
          <span className="emoji text-2xl" aria-hidden="true">
            ⚠️
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <Ur className="block text-base font-bold text-amber-950 dark:text-amber-100">مال ختم ہو رہا ہے ({metrics.low_stock_count})</Ur>
            <span className="block text-xs font-semibold text-amber-900/80 dark:text-amber-200/80">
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

const TILE_HOVER: Record<TileTone, string> = {
  green: 'hover:border-emerald-300 hover:bg-emerald-50/70 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/40',
  teal: 'hover:border-teal-300 hover:bg-teal-50/70 dark:hover:border-teal-800 dark:hover:bg-teal-950/40',
  violet: 'hover:border-violet-300 hover:bg-violet-50/70 dark:hover:border-violet-800 dark:hover:bg-violet-950/40',
  red: 'hover:border-rose-300 hover:bg-rose-50/70 dark:hover:border-rose-800 dark:hover:bg-rose-950/40',
  orange: 'hover:border-orange-300 hover:bg-orange-50/70 dark:hover:border-orange-800 dark:hover:bg-orange-950/40',
  sky: 'hover:border-sky-300 hover:bg-sky-50/70 dark:hover:border-sky-800 dark:hover:bg-sky-950/40',
  pink: 'hover:border-pink-300 hover:bg-pink-50/70 dark:hover:border-pink-800 dark:hover:bg-pink-950/40',
  cyan: 'hover:border-cyan-300 hover:bg-cyan-50/70 dark:hover:border-cyan-800 dark:hover:bg-cyan-950/40',
  slate: 'hover:border-slate-300 hover:bg-slate-100/80 dark:hover:border-slate-600 dark:hover:bg-slate-800/60',
  amber: 'hover:border-amber-300 hover:bg-amber-50/70 dark:hover:border-amber-800 dark:hover:bg-amber-950/40',
};

const TILE_CHIP: Record<TileTone, string> = {
  green: 'bg-emerald-50 dark:bg-emerald-950',
  teal: 'bg-teal-50 dark:bg-teal-950',
  violet: 'bg-violet-50 dark:bg-violet-950',
  red: 'bg-rose-50 dark:bg-rose-950',
  orange: 'bg-orange-50 dark:bg-orange-950',
  sky: 'bg-sky-50 dark:bg-sky-950',
  pink: 'bg-pink-50 dark:bg-pink-950',
  cyan: 'bg-cyan-50 dark:bg-cyan-950',
  slate: 'bg-slate-100 dark:bg-slate-800',
  amber: 'bg-amber-50 dark:bg-amber-950',
};

const MONEY_TONE: Record<'green' | 'teal' | 'violet' | 'red' | 'orange' | 'sky', { chip: string; value: string; hover: string }> = {
  green: { chip: 'bg-emerald-50 dark:bg-emerald-950', value: 'text-emerald-700 dark:text-emerald-400', hover: 'hover:border-emerald-300 hover:bg-emerald-50/70 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/40' },
  teal: { chip: 'bg-teal-50 dark:bg-teal-950', value: 'text-teal-700 dark:text-teal-400', hover: 'hover:border-teal-300 hover:bg-teal-50/70 dark:hover:border-teal-800 dark:hover:bg-teal-950/40' },
  violet: { chip: 'bg-violet-50 dark:bg-violet-950', value: 'text-violet-700 dark:text-violet-400', hover: 'hover:border-violet-300 hover:bg-violet-50/70 dark:hover:border-violet-800 dark:hover:bg-violet-950/40' },
  red: { chip: 'bg-rose-50 dark:bg-rose-950', value: 'text-rose-700 dark:text-rose-400', hover: 'hover:border-rose-300 hover:bg-rose-50/70 dark:hover:border-rose-800 dark:hover:bg-rose-950/40' },
  orange: { chip: 'bg-orange-50 dark:bg-orange-950', value: 'text-orange-700 dark:text-orange-400', hover: 'hover:border-orange-300 hover:bg-orange-50/70 dark:hover:border-orange-800 dark:hover:bg-orange-950/40' },
  sky: { chip: 'bg-sky-50 dark:bg-sky-950', value: 'text-sky-700 dark:text-sky-400', hover: 'hover:border-sky-300 hover:bg-sky-50/70 dark:hover:border-sky-800 dark:hover:bg-sky-950/40' },
};

function PictureTile({ tile: t }: { tile: HomeTile }) {
  return (
    <Link
      href={t.href}
      className={`relative flex min-h-[104px] flex-col items-center justify-center gap-1 rounded-2xl border border-border bg-card p-2.5 text-center shadow-sm transition duration-150 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] ${TILE_HOVER[t.tone]}`}
    >
      {t.shortcut && (
        <kbd className="absolute right-1.5 top-1.5 hidden rounded bg-muted px-1 font-mono text-[10px] font-bold text-muted-foreground lg:block">{t.shortcut}</kbd>
      )}
      <span className={`emoji flex h-11 w-11 items-center justify-center rounded-full text-2xl ${TILE_CHIP[t.tone]}`} aria-hidden="true">
        {t.emoji}
      </span>
      <Ur className="block text-base font-bold leading-snug text-foreground">{t.ur}</Ur>
      <span className="-mt-0.5 text-[11px] font-semibold text-muted-foreground">{t.en}</span>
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
  const t = MONEY_TONE[tone];
  const body = (
    <>
      <div className="flex items-center gap-2">
        <span className={`emoji flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xl ${t.chip}`} aria-hidden="true">
          {emoji}
        </span>
        <span className="min-w-0 leading-tight">
          <Ur className="block truncate text-base font-bold text-foreground">{ur}</Ur>
          <span className="block truncate text-[11px] font-semibold text-muted-foreground">{en}</span>
        </span>
      </div>
      <div className={`mt-1.5 font-mono text-xl font-extrabold tabular-nums tracking-tight sm:text-2xl ${t.value}`}>{formatPKR(value)}</div>
      <div className="truncate text-xs font-medium text-muted-foreground">{sub}</div>
    </>
  );
  const cls = 'block rounded-2xl border border-border bg-card p-3.5 shadow-sm';
  return href ? (
    <Link href={href} className={`${cls} group transition duration-150 hover:-translate-y-0.5 hover:shadow-md ${t.hover}`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function MiniStat({
  emoji,
  ur,
  en,
  value,
  href,
  tone,
}: {
  emoji: string;
  ur: string;
  en: string;
  value: number;
  href?: string;
  tone: keyof typeof MONEY_TONE;
}) {
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span className="emoji text-xl" aria-hidden="true">{emoji}</span>
        <span className="min-w-0 leading-tight">
          <Ur className="block text-sm font-bold text-foreground">{ur}</Ur>
          <span className="block text-[11px] font-semibold text-muted-foreground">{en}</span>
        </span>
      </span>
      <span className="font-mono text-base font-extrabold tabular-nums text-foreground">{formatPKR(value)}</span>
    </>
  );
  const cls =
    'flex flex-col gap-0.5 rounded-xl border border-border bg-card px-3 py-2 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:gap-2';
  return href ? (
    <Link href={href} className={`${cls} transition duration-150 hover:-translate-y-0.5 hover:shadow-md ${MONEY_TONE[tone].hover}`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function SectionHeader({ id, emoji, ur, en }: { id?: string; emoji: string; ur: string; en: string }) {
  return (
    <h2 id={id} className="flex items-center gap-2">
      <span className="emoji text-lg" aria-hidden="true">{emoji}</span>
      <Ur className="text-xl font-bold text-foreground">{ur}</Ur>
      <span className="text-sm font-semibold text-muted-foreground">· {en}</span>
    </h2>
  );
}

function SumPart({
  emoji,
  ur,
  en,
  value,
  color,
  href,
}: {
  emoji: string;
  ur: string;
  en: string;
  value: number;
  color: string;
  href: string;
}) {
  return (
    <Link href={href} className={`flex items-center gap-2.5 rounded-xl px-3 py-2 transition duration-150 hover:-translate-y-0.5 hover:shadow-md ${color}`}>
      <span className="emoji text-2xl" aria-hidden="true">{emoji}</span>
      <span className="min-w-0 flex-1 leading-tight">
        <Ur className="block whitespace-nowrap text-base font-bold">{ur}</Ur>
        <span className="block whitespace-nowrap text-[11px] font-semibold opacity-75">{en}</span>
      </span>
      <span className="font-mono text-base font-extrabold tabular-nums">{formatPKR(value)}</span>
    </Link>
  );
}

function Op({ children }: { children: React.ReactNode }) {
  return <span className="hidden self-center text-center text-2xl font-bold text-muted-foreground sm:block">{children}</span>;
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
