'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  CreditCard,
  CheckCircle2,
  Clock,
  Mail,
  Search,
  Check,
  Send,
  Calendar,
  Building2,
  RefreshCw,
  PlusCircle,
  Eye,
  X,
  Download,
} from 'lucide-react';
import type { ShopSubscription, Shop, EmailLog } from '@/lib/types';
import { toRupees, formatPKR } from '@/lib/types';
import { exportToCSV } from '@/lib/export-csv';
import { SUBSCRIPTION_PRICE_PAISAS, SUBSCRIPTION_PRICE_RUPEES } from '@/lib/constants';
import { SHOPFLOW_PAYMENT_CHANNELS as PAY } from '@/lib/payment-channels';
import { MessageCircle } from 'lucide-react';

/** wa.me link with a ready Roman-Urdu fee reminder, or null when the shop has no phone. */
function waLink(sub: { amount: number; month_name: string; due_date: string; shop?: { name?: string | null; phone?: string | null } | null }): string | null {
  const digits = (sub.shop?.phone || '').replace(/\D/g, '');
  const intl = digits.startsWith('92') ? digits : digits.startsWith('0') ? '92' + digits.slice(1) : digits.length === 10 ? '92' + digits : '';
  if (intl.length !== 12) return null;
  const text = [
    `Assalam o Alaikum ${sub.shop?.name || ''},`,
    `ShopFlow ki ${sub.month_name} ki fees ${formatPKR(sub.amount)} baqi hai (aakhri tareekh ${sub.due_date}).`,
    `EasyPaisa/JazzCash: ${PAY.walletNumber}`,
    `Bank: ${PAY.bankName}, ${PAY.accountTitle}, IBAN ${PAY.iban}`,
    `Payment ke baad screenshot isi number par bhej dein. Shukriya!`,
  ].join('\n');
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}
import {
  approveSubscriptionPayment,
  revokeSubscriptionPayment,
  sendSubscriptionReminder,
  generateMonthlyBillsAction,
} from './actions';
import { toast } from 'sonner';

interface SubscriptionsClientProps {
  initialSubscriptions: ShopSubscription[];
  allShops: Shop[];
  initialEmailLogs: EmailLog[];
}

function formatBillingMonthName(monthStr: string): string {
  try {
    const [year, month] = monthStr.split('-').map(Number);
    if (!year || !month) return monthStr;
    const date = new Date(year, month - 1, 1);
    return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  } catch {
    return monthStr;
  }
}

export function SubscriptionsClient({
  initialSubscriptions,
  allShops,
  initialEmailLogs,
}: SubscriptionsClientProps) {
  // Strictly filter out any legacy October 2026 demo subscriptions
  // Always follow the latest server data (useState froze the first copy, so
  // "Mark Paid" only showed after a manual reload)
  const router = useRouter();
  const subscriptions = useMemo<ShopSubscription[]>(() =>
    initialSubscriptions.filter((s) => s.billing_month !== '2026-10')
  , [initialSubscriptions]);
  const emailLogs = initialEmailLogs;
  const [isPending, startTransition] = useTransition();

  // Filters: default to 'all' so all shop subscriptions are displayed clearly
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'unpaid' | 'overdue'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [approveModalSub, setApproveModalSub] = useState<ShopSubscription | null>(null);
  const [reminderModalSub, setReminderModalSub] = useState<ShopSubscription | null>(null);
  const [emailLogsModalOpen, setEmailLogsModalOpen] = useState(false);
  const [previewEmail, setPreviewEmail] = useState<EmailLog | null>(null);
  const [generateBillsModalOpen, setGenerateBillsModalOpen] = useState(false);

  // Approve form state (Single source of truth constant)
  const [payMethod, setPayMethod] = useState('easypaisa');
  const [payAmount, setPayAmount] = useState(String(SUBSCRIPTION_PRICE_RUPEES));
  const [payRefId, setPayRefId] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [sendConfirmationEmail, setSendConfirmationEmail] = useState(true);

  // Reminder form state
  const [reminderNote, setReminderNote] = useState('');

  // Generate bills state (dynamic based on current month)
  const now = new Date();
  const currentMonthCode = now.toISOString().slice(0, 7);
  const currentMonthTitle = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const defaultDueDate = new Date(now.getFullYear(), now.getMonth(), 10).toISOString().split('T')[0];

  const [genMonth, setGenMonth] = useState(currentMonthCode);
  const [genMonthName, setGenMonthName] = useState(currentMonthTitle);
  const [genDueDate, setGenDueDate] = useState(defaultDueDate);

  // Filtered subscriptions
  const filteredSubscriptions = subscriptions.filter((sub) => {
    // Month filter
    if (selectedMonth !== 'all' && sub.billing_month !== selectedMonth) {
      return false;
    }
    // Status filter
    if (statusFilter !== 'all' && sub.status !== statusFilter) {
      return false;
    }
    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const shopName = sub.shop?.name?.toLowerCase() || '';
      const displayId = sub.shop?.display_shop_id?.toLowerCase() || '';
      const phone = sub.shop?.phone?.toLowerCase() || '';
      const city = sub.shop?.city?.toLowerCase() || '';
      return shopName.includes(q) || displayId.includes(q) || phone.includes(q) || city.includes(q);
    }
    return true;
  });

  // Calculate metrics for selected month
  const targetSubs = selectedMonth === 'all' 
    ? subscriptions 
    : subscriptions.filter((s) => s.billing_month === selectedMonth);

  const totalShopsCount = allShops.filter((s) => s.status === 'active').length;
  const paidSubs = targetSubs.filter((s) => s.status === 'paid');
  const unpaidSubs = targetSubs.filter((s) => s.status === 'unpaid' || s.status === 'overdue');

  const totalCollectedPaisas = paidSubs.reduce((acc, curr) => acc + curr.amount, 0);
  const totalPendingPaisas = unpaidSubs.reduce((acc, curr) => acc + curr.amount, 0);

  // Distinct months list strictly from active subscriptions data (ignoring legacy October 2026)
  const availableMonths = Array.from(
    new Set(
      subscriptions
        .map((s) => s.billing_month)
        .filter((m) => m && m !== '2026-10')
    )
  ).sort().reverse();

  // Handlers
  function handleOpenApprove(sub: ShopSubscription) {
    setApproveModalSub(sub);
    setPayAmount(toRupees(sub.amount).toString());
    setPayMethod('easypaisa');
    setPayRefId('');
    setPayNotes('');
    setSendConfirmationEmail(true);
  }

  function handleApproveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!approveModalSub) return;

    startTransition(async () => {
      const res = await approveSubscriptionPayment({
        subscriptionId: approveModalSub.id,
        amountRupees: parseInt(payAmount, 10) || SUBSCRIPTION_PRICE_RUPEES,
        paymentMethod: payMethod,
        referenceId: payRefId,
        notes: payNotes,
        sendEmail: sendConfirmationEmail,
      });

      if (res?.error) {
        toast.error(res.error);
      } else {
        toast.success(`Payment approved for ${approveModalSub.shop?.name}! Marked as PAID.`);
        setApproveModalSub(null);
        router.refresh();
      }
    });
  }

  function handleRevoke(sub: ShopSubscription) {
    if (!confirm(`Are you sure you want to mark ${sub.shop?.name} as UNPAID for ${sub.month_name}?`)) {
      return;
    }

    startTransition(async () => {
      const res = await revokeSubscriptionPayment(sub.id);
      if (res?.error) {
        toast.error(res.error);
      } else {
        toast.success(`Payment revoked for ${sub.shop?.name}. Status set to Unpaid.`);
        router.refresh();
      }
    });
  }

  function handleSendReminderSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reminderModalSub) return;

    startTransition(async () => {
      const res = await sendSubscriptionReminder(reminderModalSub.id, reminderNote);
      if (res?.error) {
        toast.error(res.error);
      } else {
        toast.success(`Reminder notice sent to ${res.recipient}.`);
        setReminderModalSub(null);
        router.refresh();
        setReminderNote('');
      }
    });
  }

  function handleGenerateBills(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await generateMonthlyBillsAction(genMonth, genMonthName, genDueDate);
      if (res?.error) {
        toast.error(res.error);
      } else {
        toast.success(`Generated ${res.count} invoices for ${genMonthName}!`);
        setGenerateBillsModalOpen(false);
        router.refresh();
        setSelectedMonth(genMonth);
      }
    });
  }

  const handleExportCSV = () => {
    const headers = [
      'Shop ID',
      'Shop Name',
      'City',
      'Phone',
      'Billing Month',
      'Amount (PKR)',
      'Status',
      'Paid At',
      'Payment Method',
      'Reference ID',
    ];
    const rows = filteredSubscriptions.map((s) => [
      s.shop?.display_shop_id || s.shop_id.substring(0, 8),
      s.shop?.name || 'Shop',
      s.shop?.city || '',
      s.shop?.phone || '',
      s.month_name,
      toRupees(s.amount),
      s.status.toUpperCase(),
      s.paid_at ? new Date(s.paid_at).toLocaleDateString('en-PK') : 'N/A',
      s.payment_method?.toUpperCase() || 'N/A',
      s.reference_id || 'N/A',
    ]);
    exportToCSV(`subscriptions_${selectedMonth}`, headers, rows);
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight whitespace-nowrap text-foreground">
                Shop Subscriptions & Billing
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Monthly SaaS billing &bull; Standard rate: <strong className="text-emerald-400 font-mono">{formatPKR(SUBSCRIPTION_PRICE_PAISAS)} / month</strong> per shop
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCSV}
            className="btn btn-outline"
          >
            <Download className="h-4 w-4 text-emerald-500" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={() => setEmailLogsModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-accent hover:text-accent-foreground transition cursor-pointer"
          >
            <Mail className="h-4 w-4 text-primary" />
            <span>Email History</span>
            <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary font-bold">
              {emailLogs.length}
            </span>
          </button>

          <button
            onClick={() => setGenerateBillsModalOpen(true)}
            className="btn btn-primary"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Generate Monthly Bills</span>
          </button>
        </div>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Rate Card */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
            <span>Monthly Subscription Fee</span>
            <Building2 className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-2xl font-bold tracking-tight whitespace-nowrap text-foreground font-mono">{formatPKR(SUBSCRIPTION_PRICE_PAISAS)}</span>
            <span className="text-xs text-muted-foreground">/ shop / month</span>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {totalShopsCount} active tenant shops on platform
          </p>
        </div>

        {/* Paid This Month */}
        <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-5 shadow-sm">
          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 text-xs font-medium">
            <span>Collected / Paid</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-2xl font-bold tracking-tight whitespace-nowrap text-emerald-600 dark:text-emerald-400">
              Rs. {toRupees(totalCollectedPaisas).toLocaleString()}
            </span>
            <span className="text-xs text-emerald-700/70 dark:text-emerald-400/70 font-semibold">
              ({paidSubs.length} shops)
            </span>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Approved payments for {selectedMonth === 'all' ? 'All Months' : formatBillingMonthName(selectedMonth)}
          </p>
        </div>

        {/* Unpaid / Pending */}
        <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-5 shadow-sm">
          <div className="flex items-center justify-between text-amber-600 dark:text-amber-400 text-xs font-medium">
            <span>Pending / Unpaid</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-2xl font-bold tracking-tight whitespace-nowrap text-amber-600 dark:text-amber-400">
              Rs. {toRupees(totalPendingPaisas).toLocaleString()}
            </span>
            <span className="text-xs text-amber-700/70 dark:text-amber-400/70 font-semibold">
              ({unpaidSubs.length} shops)
            </span>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Awaiting shopkeeper transfer
          </p>
        </div>

        {/* Collection Rate */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
            <span>Collection Status</span>
            <Calendar className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-2xl font-bold tracking-tight whitespace-nowrap text-foreground">
              {targetSubs.length > 0 ? Math.round((paidSubs.length / targetSubs.length) * 100) : 0}%
            </span>
            <span className="text-xs text-muted-foreground">
              {paidSubs.length} of {targetSubs.length} billed
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all"
              style={{
                width: `${targetSubs.length > 0 ? (paidSubs.length / targetSubs.length) * 100 : 0}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          {/* Month Selector */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Month:</span>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="field cursor-pointer"
            >
              <option value="all">All Months</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatBillingMonthName(m)}
                </option>
              ))}
            </select>
          </div>

          {/* Status Segmented Buttons */}
          <div className="flex items-center rounded-xl bg-muted p-1 text-xs">
            {(['all', 'paid', 'unpaid'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold capitalize transition cursor-pointer ${
                  statusFilter === st
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Search input */}
        <div className="relative w-full lg:w-72">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search shop, code, city, phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="field pr-3 pl-10"
          />
        </div>
      </div>

      {/* Subscriptions Table */}
      <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3.5">Shop & Owner</th>
                <th className="hidden px-4 py-3.5 xl:table-cell">Billing Month</th>
                <th className="px-4 py-3.5">Fee (Monthly)</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="hidden px-4 py-3.5 xl:table-cell">Payment Details</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-xs">
              {filteredSubscriptions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">
                    <Building2 className="mx-auto h-8 w-8 text-muted-foreground/50 mb-2" />
                    <p className="font-semibold text-sm">No shop subscriptions found</p>
                    <p className="text-xs mt-1">Try changing month or search filter, or generate monthly bills above.</p>
                  </td>
                </tr>
              ) : (
                filteredSubscriptions.map((sub) => {
                  const isPaid = sub.status === 'paid';
                  return (
                    <tr key={sub.id} className="hover:bg-muted/20 transition-colors">
                      {/* Shop Column */}
                      <td className="px-4 py-4">
                        <div className="font-semibold text-foreground text-sm flex items-center gap-2">
                          <span>{sub.shop?.name || 'Unnamed Shop'}</span>
                          {sub.shop?.display_shop_id && (
                            <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-mono font-bold text-primary">
                              {sub.shop.display_shop_id}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground flex items-center gap-2 mt-0.5">
                          <span>{sub.shop?.city || 'Pakistan'}</span>
                          {sub.shop?.phone && (
                            <>
                              <span>&bull;</span>
                              <span className="font-mono">{sub.shop.phone}</span>
                            </>
                          )}
                        </div>
                      </td>

                      {/* Billing Month */}
                      <td className="hidden px-4 py-4 xl:table-cell">
                        <div className="font-medium text-foreground">{sub.month_name}</div>
                        <div className="text-[11px] text-muted-foreground">
                          Due: {new Date(sub.due_date).toLocaleDateString()}
                        </div>
                      </td>

                      {/* Fee */}
                      <td className="px-4 py-4">
                        <span className="font-bold text-sm text-foreground font-mono">
                          Rs. {toRupees(sub.amount).toLocaleString()}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-4">
                        {isPaid ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                            <Check className="h-3.5 w-3.5" />
                            PAID
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-600 dark:text-amber-400 border border-amber-500/20">
                            <Clock className="h-3.5 w-3.5" />
                            UNPAID
                          </span>
                        )}
                      </td>

                      {/* Payment Details */}
                      <td className="hidden px-4 py-4 text-[11px] xl:table-cell">
                        {isPaid ? (
                          <div>
                            <div className="font-medium text-foreground">
                              {sub.payment_method ? sub.payment_method.toUpperCase().replace('_', ' ') : 'VERIFIED'}
                            </div>
                            {sub.reference_id && (
                              <div className="text-muted-foreground font-mono truncate max-w-[140px]" title={sub.reference_id}>
                                Ref: {sub.reference_id}
                              </div>
                            )}
                            <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                              Paid: {sub.paid_at ? new Date(sub.paid_at).toLocaleDateString() : 'N/A'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground italic">No payment received yet</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {!isPaid ? (
                            <>
                              <button
                                onClick={() => handleOpenApprove(sub)}
                                disabled={isPending}
                                className="btn btn-success"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>Mark Paid</span>
                              </button>

                              <button
                                onClick={() => {
                                  setReminderModalSub(sub);
                                  setReminderNote('');
                                }}
                                disabled={isPending}
                                title="Send reminder notice to the shop's app"
                                className="inline-flex items-center gap-1 rounded-xl border border-border bg-card hover:bg-accent px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                <Send className="h-3.5 w-3.5 text-amber-400" />
                                <span className="sr-only">App reminder</span>
                              </button>

                              {waLink(sub) && (
                                <a
                                  href={waLink(sub)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Send reminder on WhatsApp"
                                  className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" />
                                  <span>WhatsApp</span>
                                </a>
                              )}
                            </>
                          ) : (
                            <button
                              onClick={() => handleRevoke(sub)}
                              disabled={isPending}
                              className="inline-flex items-center gap-1 rounded-xl border border-border bg-card hover:bg-destructive/10 hover:text-destructive px-2.5 py-1 text-xs font-medium text-muted-foreground transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              <RefreshCw className="h-3 w-3" />
                              <span>Mark Unpaid</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ================= MODAL 1: APPROVE PAYMENT ================= */}
      {approveModalSub && (
        <div className="sheet-backdrop">
          <div className="sheet sm:max-w-lg p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">Approve Subscription Payment</h3>
                  <p className="text-xs text-muted-foreground">{approveModalSub.shop?.name} &bull; {approveModalSub.month_name}</p>
                </div>
              </div>
              <button
                onClick={() => setApproveModalSub(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleApproveSubmit} className="mt-5 space-y-4 text-xs">
              {/* Fee Amount */}
              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">Subscription Fee (PKR)</label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 font-bold text-muted-foreground">Rs.</span>
                  <input
                    type="number"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    required
                    className="field pr-3 pl-10"
                  />
                </div>
              </div>

              {/* Payment Method */}
              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">Payment Channel Received</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground"
                >
                  <option value="easypaisa">EasyPaisa Mobile Account</option>
                  <option value="jazzcash">JazzCash Mobile Account</option>
                  <option value="bank_transfer">Online Bank Transfer (Meezan / HBL / UBL)</option>
                  <option value="cash">Direct Cash Handover</option>
                  <option value="other">Other Channel</option>
                </select>
              </div>

              {/* Transaction Reference ID */}
              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">Transaction ID / Bank Reference (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. TR-9823192 or Bank Ref 083921"
                  value={payRefId}
                  onChange={(e) => setPayRefId(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground"
                />
              </div>

              {/* Notes */}
              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">Super Admin Notes</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Verified by Usman on WhatsApp screenshot"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground"
                />
              </div>

              {/* Confirmation Email Checkbox */}
              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-border bg-muted/30 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendConfirmationEmail}
                  onChange={(e) => setSendConfirmationEmail(e.target.checked)}
                  className="rounded border-border text-primary focus:ring-primary h-4 w-4"
                />
                <div>
                  <div className="font-semibold text-foreground text-xs">Tell the shop in their app (payment received)</div>
                  <div className="text-[11px] text-muted-foreground">
                    Shows a &quot;payment received&quot; notice in the shop&apos;s app and extends the subscription automatically.
                  </div>
                </div>
              </label>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setApproveModalSub(null)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-accent cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 text-xs font-bold shadow-md shadow-emerald-600/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isPending ? 'Approving...' : 'Confirm & Mark Paid'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL 2: SEND REMINDER EMAIL ================= */}
      {reminderModalSub && (
        <div className="sheet-backdrop">
          <div className="sheet sm:max-w-lg p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400">
                  <Send className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">Send Subscription Payment Notice</h3>
                  <p className="text-xs text-muted-foreground">{reminderModalSub.shop?.name} &bull; {reminderModalSub.month_name}</p>
                </div>
              </div>
              <button
                onClick={() => setReminderModalSub(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSendReminderSubmit} className="mt-5 space-y-4 text-xs">
              <div className="p-3.5 rounded-xl border border-amber-500/20 bg-amber-500/5 text-amber-600 dark:text-amber-400 text-xs">
                <p className="font-semibold">Notice Details:</p>
                <p className="mt-1 text-[11px] leading-relaxed">
                  A notice will appear in <strong>{reminderModalSub.shop?.name || 'the shop'}</strong>&apos;s app (bell + pop-up) about the pending amount of <strong>Rs. {toRupees(reminderModalSub.amount).toLocaleString()}</strong>. No email is sent. Use the WhatsApp button to send payment details.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">Custom Message / Urgent Note (Optional)</label>
                <textarea
                  rows={3}
                  placeholder="e.g. Please clear by 15th to avoid POS access interruptions."
                  value={reminderNote}
                  onChange={(e) => setReminderNote(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setReminderModalSub(null)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-accent cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-5 py-2 text-xs font-bold shadow-md shadow-amber-600/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isPending ? 'Sending...' : 'Send Reminder Notice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL 3: GENERATE MONTHLY BILLS ================= */}
      {generateBillsModalOpen && (
        <div className="sheet-backdrop">
          <div className="sheet sm:max-w-md p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Calendar className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">Generate Monthly Invoices</h3>
                  <p className="text-xs text-muted-foreground">Creates Rs. 6,500 bills for all active shops</p>
                </div>
              </div>
              <button
                onClick={() => setGenerateBillsModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleGenerateBills} className="mt-5 space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">Billing Month Code (YYYY-MM)</label>
                <input
                  type="text"
                  value={genMonth}
                  onChange={(e) => setGenMonth(e.target.value)}
                  placeholder="2026-11"
                  required
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-mono text-foreground"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">Month Display Title</label>
                <input
                  type="text"
                  value={genMonthName}
                  onChange={(e) => setGenMonthName(e.target.value)}
                  placeholder="November 2026"
                  required
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-foreground">Payment Due Date</label>
                <input
                  type="date"
                  value={genDueDate}
                  onChange={(e) => setGenDueDate(e.target.value)}
                  required
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => setGenerateBillsModalOpen(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-accent cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground px-5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isPending ? 'Generating...' : 'Generate Bills'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL 4: EMAIL DISPATCH LOGS ================= */}
      {emailLogsModalOpen && (
        <div className="sheet-backdrop">
          <div className="sheet sm:max-w-3xl p-6 flex flex-col pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between pb-4 border-b border-border shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Mail className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground">Email Dispatch History & Audit</h3>
                  <p className="text-xs text-muted-foreground">Log of all subscription receipts and notices sent to shop owners</p>
                </div>
              </div>
              <button
                onClick={() => setEmailLogsModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto mt-4 divide-y divide-border text-xs">
              {emailLogs.length === 0 ? (
                <div className="py-12 text-center text-muted-foreground">
                  <Mail className="mx-auto h-8 w-8 text-muted-foreground/40 mb-2" />
                  <p className="font-semibold">No emails dispatched yet</p>
                  <p className="text-xs mt-1">Approving payments or sending reminders will record logs here.</p>
                </div>
              ) : (
                emailLogs.map((log) => (
                  <div key={log.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground text-sm truncate">{log.subject}</span>
                        <span className="rounded bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 text-[10px] font-bold uppercase">
                          {log.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-2">
                        <span>To: <strong className="text-foreground">{log.recipient_email}</strong></span>
                        <span>&bull;</span>
                        <span>{new Date(log.created_at).toLocaleString()}</span>
                      </div>
                    </div>
                    <button
                      onClick={() => setPreviewEmail(log)}
                      className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-primary/10 transition shrink-0 cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Preview</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 5: EMAIL HTML PREVIEW ================= */}
      {previewEmail && (
        <div className="sheet-backdrop">
          <div className="sheet sm:max-w-2xl p-6 flex flex-col pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between pb-4 border-b border-border shrink-0">
              <div>
                <h3 className="text-sm font-bold text-foreground truncate">{previewEmail.subject}</h3>
                <p className="text-[11px] text-muted-foreground">Recipient: {previewEmail.recipient_email}</p>
              </div>
              <button
                onClick={() => setPreviewEmail(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto mt-4 rounded-xl border border-border p-4 bg-slate-950">
              <div
                dangerouslySetInnerHTML={{ __html: previewEmail.content_html }}
                className="text-xs"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
