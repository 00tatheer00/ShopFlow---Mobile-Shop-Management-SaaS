'use client';

import { useState } from 'react';
import { SHOPFLOW_PAYMENT_CHANNELS } from '@/lib/payment-channels';
import Link from 'next/link';
import {
  TrendingUp,
  Banknote,
  AlertTriangle,
  ArrowUpRight,
  ArrowRight,
  Package,
  Receipt,
  Wallet,
  PiggyBank,
  CreditCard,
  CheckCircle2,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { DashboardMetrics, UserRole, ShopSubscription, PaymentMethod } from '@/lib/types';
import { formatPKR, toRupees } from '@/lib/types';
import { CardInfoTooltip } from '@/components/ui/card-info-tooltip';
import { modulesForRole, type AppModule } from '@/lib/modules';

export interface RecentSaleRow {
  id: string;
  invoice_number: string;
  customer_name: string | null;
  total_amount: number;
  amount_paid: number;
  amount_due: number;
  payment_method: PaymentMethod;
  status: 'completed' | 'cancelled';
  created_at: string;
}

export interface LowStockRow {
  id: string;
  name: string;
  model: string | null;
  stock_quantity: number;
  low_stock_threshold: number;
}

interface DashboardContentProps {
  metrics: DashboardMetrics;
  userName: string;
  role: UserRole;
  subscription?: ShopSubscription | null;
  recentSales: RecentSaleRow[];
  lowStock: LowStockRow[];
}

export function DashboardContent({ metrics, userName, role, subscription, recentSales, lowStock }: DashboardContentProps) {
  const modules = modulesForRole(role);
  const today = new Date().toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const [showBankDetails, setShowBankDetails] = useState(false);
  const greeting = getGreeting();
  const firstName = userName.split(' ')[0];
  const isPrivileged = role === 'shop_owner' || role === 'manager';
  const isOwner = role === 'shop_owner';

  return (
    <div className="space-y-5 lg:space-y-6">
      {/* Greeting & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-3xl">
            {greeting}, {firstName} 👋
          </h1>
          <p className="mt-1 text-sm font-semibold text-muted-foreground" suppressHydrationWarning>
            {today}
          </p>
        </div>

        {/* Subscription Quick Badge for Owner */}
        {isOwner && subscription && (
          <div className="flex items-center gap-2">
            {subscription.status === 'paid' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 border-2 border-emerald-400 px-3 py-1 text-xs font-black text-emerald-950 dark:bg-emerald-950/70 dark:border-emerald-600 dark:text-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>{subscription.month_name} Active (Paid)</span>
              </span>
            ) : (
              <button
                onClick={() => setShowBankDetails(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border-2 border-amber-500 px-3.5 py-1 text-xs font-black text-amber-950 hover:bg-amber-200 dark:bg-amber-950/80 dark:border-amber-500 dark:text-amber-200 transition cursor-pointer shadow-xs"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                <span>{subscription.month_name} Due (Rs. 8,000) &bull; Pay Now</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Subscription Alert Banner if Unpaid */}
      {isOwner && subscription && subscription.status !== 'paid' && (() => {
        const effectiveAmount = (subscription.amount === 650000 || subscription.amount < 800000) ? 800000 : subscription.amount;
        return (
          <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 dark:bg-amber-950/40 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-start sm:items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white font-bold shadow-xs">
                <CreditCard className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-amber-950 dark:text-amber-100">
                  Monthly Subscription Due: Rs. {toRupees(effectiveAmount).toLocaleString()} ({subscription.month_name})
                </h3>
                <p className="text-xs font-medium text-amber-900/80 dark:text-amber-200/80 mt-0.5">
                  Due Date: {new Date(subscription.due_date).toLocaleDateString()}. Please send Rs. 8,000 to keep uninterrupted POS and inventory access.
                </p>
              </div>
            </div>
            <button
              onClick={() => setShowBankDetails(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2.5 text-xs font-black shadow-md transition shrink-0 cursor-pointer"
            >
              <span>View Bank / EasyPaisa Details</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })()}

      {/* Bank Details Modal */}
      {showBankDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl animate-in fade-in-0 zoom-in-95 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <CreditCard className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">ShopFlow Subscription Payment</h3>
                  <p className="text-xs text-muted-foreground">Official Accounts for Rs. 8,000 / month</p>
                </div>
              </div>
              <button
                onClick={() => setShowBankDetails(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="p-3.5 rounded-xl border border-border bg-muted/40 space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Monthly Fee:</span>
                  <span className="font-bold text-sm text-foreground font-mono">Rs. 8,000 / month</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Billing Month:</span>
                  <span className="font-semibold text-foreground">{subscription?.month_name || 'Current Month'}</span>
                </div>
              </div>

              {/* EasyPaisa & Mobile Wallet (Primary) */}
              <div className="p-3.5 rounded-xl border border-border bg-card space-y-2.5">
                <div className="font-bold text-xs text-emerald-600 dark:text-emerald-400 uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                  <span>📱</span>
                  <span>EasyPaisa / JazzCash Mobile Account</span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-border/50">
                  <span className="text-muted-foreground text-[11px]">Account Name:</span>
                  <span className="font-bold text-foreground text-sm">{SHOPFLOW_PAYMENT_CHANNELS.accountTitle}</span>
                </div>
                <div className="flex justify-between items-center py-1">
                  <span className="text-muted-foreground text-[11px]">EasyPaisa / Number:</span>
                  <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-base tracking-wide select-all">
                    {SHOPFLOW_PAYMENT_CHANNELS.walletNumber}
                  </span>
                </div>
              </div>

              {/* Online Bank Transfer */}
              <div className="p-3.5 rounded-xl border border-border bg-card space-y-2">
                <div className="font-bold text-xs text-foreground uppercase tracking-wider text-[10px] text-muted-foreground">
                  Online Bank Transfer ({SHOPFLOW_PAYMENT_CHANNELS.bankName})
                </div>
                <div>
                  <div className="text-muted-foreground text-[11px]">Bank Name:</div>
                  <div className="font-bold text-foreground">{SHOPFLOW_PAYMENT_CHANNELS.bankName}</div>
                </div>
                <div>
                  <div className="text-muted-foreground text-[11px]">Account Title:</div>
                  <div className="font-bold text-foreground">{SHOPFLOW_PAYMENT_CHANNELS.accountTitle}</div>
                </div>
                <div>
                  <div className="text-muted-foreground text-[11px]">Account / Mobile:</div>
                  <div className="font-mono font-bold text-foreground">{SHOPFLOW_PAYMENT_CHANNELS.accountNumber}</div>
                </div>
                <div>
                  <div className="text-muted-foreground text-[11px]">IBAN:</div>
                  <div className="font-mono text-xs text-foreground">{SHOPFLOW_PAYMENT_CHANNELS.iban}</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 text-primary text-[11px] leading-relaxed">
                After transfer, send your receipt screenshot to WhatsApp <strong className="font-mono">{SHOPFLOW_PAYMENT_CHANNELS.whatsapp}</strong> or reply to your monthly email. Super Admin will approve your payment within 15 minutes.
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                onClick={() => setShowBankDetails(false)}
                className="rounded-xl bg-primary px-5 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90 transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}


      {/* ===== Today at a glance ===== */}
      <section className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 xl:grid-cols-6" aria-label="Today">
        <Stat
          label="Today's Sale"
          urdu="آج کی سیل"
          value={formatPKR(metrics.today_sales)}
          sub={`${metrics.today_sales_count} bill${metrics.today_sales_count === 1 ? '' : 's'}`}
          icon={TrendingUp}
          tone="from-emerald-500 to-emerald-700"
          info="آج کے دن دکان میں کل کتنی فروخت (سیل) ہوئی ہے، چاہے نقد بکا ہو یا ادھار پر۔"
          href="/sales"
        />
        <Stat
          label="Cash Received"
          urdu="نقد وصولی"
          value={formatPKR(metrics.today_cash)}
          sub="Paid at counter"
          icon={Banknote}
          tone="from-sky-500 to-sky-700"
          info="آج دکان کے گلے (کاؤنٹر) میں نقد رقم کتنی وصول ہوئی ہے۔"
        />
        {isPrivileged && (
          <Stat
            label="Net Profit"
            urdu="آج کا منافع"
            value={formatPKR(metrics.today_net_profit ?? 0)}
            sub={`Gross ${formatPKR(metrics.today_profit)}`}
            icon={PiggyBank}
            tone={(metrics.today_net_profit ?? 0) < 0 ? 'from-rose-500 to-rose-700' : 'from-violet-500 to-violet-700'}
            info="سامان کی اصل لاگت اور دکان کے تمام اخراجات نکال کر آج کی اصل خالص بچت۔"
            href="/reports"
          />
        )}
        {isPrivileged && (
          <Stat
            label="Expenses"
            urdu="آج کے اخراجات"
            value={formatPKR(metrics.today_expenses ?? 0)}
            sub="Today"
            icon={Receipt}
            tone="from-fuchsia-500 to-purple-700"
            info="آج دکان کے روزمرہ اخراجات (چائے، کھانا، بجلی، کرایہ وغیرہ) پر کتنا خرچ ہوا۔"
            href="/expenses"
          />
        )}
        <Stat
          label="Udhaar Due"
          urdu="ادھار باقی"
          value={formatPKR(metrics.total_udhaar)}
          sub="To collect"
          icon={Wallet}
          tone="from-rose-500 to-red-700"
          info="گاہکوں کے ذمے کل کتنا ادھار باقی ہے جو دکان کو مارکیٹ سے وصول کرنا ہے۔"
          href="/udhaar"
        />
        <Stat
          label="Low Stock"
          urdu="کم اسٹاک"
          value={String(metrics.low_stock_count)}
          sub={`of ${metrics.total_products} products`}
          icon={AlertTriangle}
          tone={metrics.low_stock_count > 0 ? 'from-orange-500 to-amber-700' : 'from-slate-500 to-slate-700'}
          info="وہ سامان جس کا اسٹاک ختم ہونے کے قریب ہے تاکہ آپ بروقت نیا مال منگوا سکیں۔"
          href="/products?stock=low"
        />
      </section>

      {/* ===== Main menu: big buttons ===== */}
      <section aria-label="Main menu">
        <div className="mb-3 flex items-end justify-between">
          <h2 className="text-lg font-black text-foreground">
            Main Menu <span className="font-urdu text-base font-normal text-muted-foreground">· مین مینو</span>
          </h2>
          <span className="hidden text-xs font-semibold text-muted-foreground sm:block">Tip: press the F-key shown on a button</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {modules.map((m, i) => (
            <ModuleTile key={m.key} module={m} hero={i === 0 && m.key === 'sale'} />
          ))}
        </div>
      </section>

      {/* ===== Recent bills + low stock ===== */}
      <section className="grid gap-4 xl:grid-cols-3">
        <div className="overflow-hidden rounded-2xl border-2 border-border bg-card shadow-sm xl:col-span-2">
          <PanelHeader title="Recent Bills" urdu="حالیہ بل" href="/sales" />
          {recentSales.length === 0 ? (
            <EmptyState />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className="text-left">Time</th>
                    <th className="text-left">Invoice</th>
                    <th className="text-left">Customer</th>
                    <th className="text-left hidden sm:table-cell">Payment</th>
                    <th className="text-right">Total</th>
                    <th className="text-right hidden md:table-cell">Paid</th>
                    <th className="text-right">Udhaar</th>
                    <th className="text-center hidden sm:table-cell">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentSales.map((s) => {
                    const cancelled = s.status === 'cancelled';
                    return (
                      <tr key={s.id} className={cancelled ? 'opacity-60' : ''}>
                        <td className="whitespace-nowrap text-muted-foreground" suppressHydrationWarning>{formatRelativeTime(s.created_at)}</td>
                        <td className="whitespace-nowrap font-mono font-bold">{s.invoice_number}</td>
                        <td className="max-w-[160px] truncate">{s.customer_name || <span className="text-muted-foreground">Walk-in</span>}</td>
                        <td className="hidden capitalize sm:table-cell">{s.payment_method.replace('_', ' ')}</td>
                        <td className={`text-right font-mono font-black tabular-nums ${cancelled ? 'line-through' : ''}`}>{formatPKR(s.total_amount)}</td>
                        <td className="hidden text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 md:table-cell">{formatPKR(s.amount_paid)}</td>
                        <td className={`text-right font-mono tabular-nums ${s.amount_due > 0 ? 'font-bold text-rose-700 dark:text-rose-400' : 'text-muted-foreground'}`}>
                          {s.amount_due > 0 ? formatPKR(s.amount_due) : '—'}
                        </td>
                        <td className="hidden text-center sm:table-cell">
                          <span className={`sf-pill ${cancelled ? 'sf-pill-muted' : s.amount_due > 0 ? 'sf-pill-warn' : 'sf-pill-ok'}`}>
                            {cancelled ? 'Cancelled' : s.amount_due > 0 ? 'Udhaar' : 'Paid'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="overflow-hidden rounded-2xl border-2 border-border bg-card shadow-sm">
          <PanelHeader title="Low Stock" urdu="کم اسٹاک" href="/products?stock=low" />
          {lowStock.length === 0 ? (
            <div className="flex items-center gap-3 px-5 py-8 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" /> All products have enough stock.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="text-left">Product</th>
                  <th className="text-center">Stock</th>
                  <th className="text-center">Min</th>
                </tr>
              </thead>
              <tbody>
                {lowStock.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="font-bold">{p.name}</div>
                      {p.model && <div className="text-xs text-muted-foreground">{p.model}</div>}
                    </td>
                    <td className="text-center">
                      <span className={`sf-pill ${p.stock_quantity <= 0 ? 'sf-pill-bad' : 'sf-pill-warn'}`}>{p.stock_quantity}</span>
                    </td>
                    <td className="text-center font-mono text-muted-foreground">{p.low_stock_threshold}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}

function Stat({
  label,
  urdu,
  value,
  sub,
  icon: Icon,
  tone,
  info,
  href,
}: {
  label: string;
  urdu: string;
  value: string;
  sub: string;
  icon: LucideIcon;
  tone: string;
  info: string;
  href?: string;
}) {
  const inner = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1 text-[11px] font-black uppercase tracking-wide text-white/90">
            <span className="truncate">{label}</span>
          </div>
          <div className="font-urdu text-[11px] leading-[1.9] text-white/85">{urdu}</div>
        </div>
        <span className="rounded-lg bg-white/20 p-1.5 ring-1 ring-white/25">
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-1 font-mono text-lg font-black tabular-nums tracking-tight sm:text-xl">{value}</div>
      <div className="text-[11px] font-semibold text-white/85">{sub}</div>
    </>
  );
  const cls = `relative block rounded-2xl bg-gradient-to-br ${tone} p-3 text-white shadow-md ring-1 ring-black/5`;
  return (
    <div className="relative">
      {href ? (
        <Link href={href} className={`${cls} transition hover:-translate-y-0.5 hover:shadow-lg`}>
          {inner}
        </Link>
      ) : (
        <div className={cls}>{inner}</div>
      )}
      <span className="absolute bottom-2.5 right-2.5 z-10">
        <CardInfoTooltip title={label} urduDetail={info} variant="invert" />
      </span>
    </div>
  );
}

function ModuleTile({ module: m, hero }: { module: AppModule; hero: boolean }) {
  const Icon = m.icon;
  const extra = m.actions.filter((a) => a.href !== m.href);
  return (
    <div
      className={`group relative overflow-hidden rounded-3xl bg-gradient-to-br ${m.gradient} p-4 text-white shadow-lg ring-1 ring-black/5 transition duration-150 hover:-translate-y-1 hover:shadow-2xl active:scale-[0.98] sm:p-5 ${
        hero ? 'col-span-2 min-h-[190px] lg:row-span-2 lg:min-h-[340px]' : 'min-h-[150px] sm:min-h-[170px]'
      }`}
    >
      <Link href={m.href} className="absolute inset-0 z-0" aria-label={m.label} />
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
      <div className="pointer-events-none absolute -bottom-12 -left-6 h-32 w-32 rounded-full bg-black/10" />

      <div className="pointer-events-none relative flex items-start justify-between">
        <span
          className={`flex items-center justify-center rounded-2xl bg-white/20 ring-1 ring-white/30 backdrop-blur-sm ${
            hero ? 'h-16 w-16 lg:h-20 lg:w-20' : 'h-12 w-12 sm:h-14 sm:w-14'
          }`}
        >
          <Icon className={hero ? 'h-9 w-9 lg:h-11 lg:w-11' : 'h-7 w-7 sm:h-8 sm:w-8'} />
        </span>
        {m.shortcut && (
          <kbd className="rounded-lg bg-black/25 px-2 py-0.5 font-mono text-xs font-black ring-1 ring-white/20">{m.shortcut}</kbd>
        )}
      </div>

      <div className={`pointer-events-none relative ${hero ? 'mt-4 lg:mt-10' : 'mt-3'}`}>
        <div className={`font-black leading-tight tracking-tight ${hero ? 'text-2xl sm:text-3xl lg:text-4xl' : 'text-base sm:text-xl'}`}>
          {m.label}
        </div>
        <div className={`font-urdu leading-[2] text-white/90 ${hero ? 'text-lg lg:text-xl' : 'text-sm'}`}>{m.urdu}</div>
        {hero && (
          <div className="mt-2 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-black text-emerald-700 shadow-md lg:mt-4 lg:text-base">
            Start Billing <ArrowRight className="h-4 w-4" />
          </div>
        )}
      </div>

      {extra.length > 0 && !hero && (
        <div className="relative z-10 mt-2 flex flex-wrap gap-1.5">
          {extra.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              className="rounded-lg bg-white/20 px-2.5 py-1 text-[11px] font-bold ring-1 ring-white/25 transition hover:bg-white/35 sm:text-xs"
            >
              {a.label}
            </Link>
          ))}
        </div>
      )}
      {hero && extra.length > 0 && (
        <div className="relative z-10 mt-3 flex flex-wrap gap-2">
          {extra.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              className="rounded-xl bg-black/20 px-3 py-1.5 text-xs font-bold ring-1 ring-white/25 transition hover:bg-black/30"
            >
              {a.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function PanelHeader({ title, urdu, href }: { title: string; urdu: string; href: string }) {
  return (
    <div className="flex items-center justify-between border-b-2 border-border px-4 py-3">
      <h2 className="text-base font-black text-foreground">
        {title} <span className="font-urdu text-sm font-normal text-muted-foreground">· {urdu}</span>
      </h2>
      <Link href={href} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-primary hover:bg-primary/10">
        View all <ArrowUpRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-muted/50">
        <Package className="h-6 w-6 text-muted-foreground" />
      </div>
      <h3 className="mt-4 text-sm font-bold text-foreground">No bills yet today</h3>
      <Link
        href="/sales/new"
        className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-emerald-700"
      >
        Make the first sale <ArrowUpRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

// ---- Utilities ----

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString('en-PK', {
    month: 'short',
    day: 'numeric',
  });
}
