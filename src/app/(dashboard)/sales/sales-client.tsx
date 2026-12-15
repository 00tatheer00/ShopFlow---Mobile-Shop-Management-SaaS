'use client';

import { useErrorToast } from '@/hooks/use-error-toast';
import { toast } from 'sonner';
import { Badge, PageHeader, Segmented } from '@/components/ui/kit';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Plus,
  Search,
  ShoppingCart,
  Receipt,
  Eye,
  Ban,
  Undo2,
  X,
  ChevronLeft,
  ChevronRight,
  Download,
  CalendarDays,
} from 'lucide-react';
import type { Customer, Sale, UserRole } from '@/lib/types';
import { formatPKR } from '@/lib/types';
import { cancelSale } from './actions';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';
import { ReceiptModal, type ReceiptData } from '@/components/ui/receipt-modal';
import { returnSale } from './actions';
import { exportToCSV } from '@/lib/export-csv';
import { Ur } from '@/components/ui/urdu';
import { addDaysStr, type SalesPeriod } from '@/lib/time';
import type { SalesSummary } from './page';

const PERIODS: { value: Exclude<SalesPeriod, 'custom'>; label: string; ur: string }[] = [
  { value: 'today', label: 'Today', ur: 'آج' },
  { value: 'yesterday', label: 'Yesterday', ur: 'کل' },
  { value: 'week', label: 'This week', ur: 'یہ ہفتہ' },
  { value: 'month', label: 'This month', ur: 'یہ مہینہ' },
  { value: 'all', label: 'All', ur: 'سب' },
];

/** "30 Nov 2026" from a PKT calendar date (YYYY-MM-DD). */
function formatDay(dateStr: string, withYear = false): string {
  return new Date(`${dateStr}T00:00:00Z`).toLocaleDateString('en-PK', {
    timeZone: 'UTC',
    weekday: withYear ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
    year: withYear ? 'numeric' : undefined,
  });
}

interface SaleWithRelations extends Sale {
  customer?: Customer;
  sale_items?: {
    id: string;
    product_id: string;
    quantity: number;
    unit_price: number;
    total_price: number;
    product?: { name: string; model: string | null } | null;
    imei?: string | null;
  }[];
}

interface SalesClientProps {
  sales: SaleWithRelations[];
  /** Totals for the selected period (all bills, not just this page) */
  summary: SalesSummary;
  period: SalesPeriod;
  /** First and last PKT day shown (YYYY-MM-DD); null for "all" */
  fromDate: string | null;
  toDate: string | null;
  todayDate: string;
  userRole: UserRole;
  currentPage: number;
  totalPages: number;
  totalCount: number;
  search: string;
  statusFilter: string;
  shopName?: string;
  shopPhone?: string | null;
  shopLogoUrl?: string | null;
  shopCity?: string | null;
  headerNote?: string | null;
  footerNote?: string | null;
  shopPhones?: string | null;
  billStyle?: 'shop' | 'tax';
  taxNtn?: string | null;
  taxStrn?: string | null;
  shopAddress?: string | null;
}

const PAY_LABEL: Record<string, string> = { cash: 'Cash', easypaisa: 'EasyPaisa', jazzcash: 'JazzCash', bank_transfer: 'Bank', other: 'Online' };

export function SalesClient({
  sales,
  summary,
  period,
  fromDate,
  toDate,
  todayDate,
  userRole,
  currentPage,
  totalPages,
  totalCount,
  search: initialSearch,
  statusFilter,
  shopName,
  shopPhone,
  shopLogoUrl,
  shopCity,
  headerNote,
  footerNote,
  shopPhones,
  billStyle,
  taxNtn,
  taxStrn,
  shopAddress,
}: SalesClientProps) {
  const router = useRouter();
  const urlParams = useSearchParams();
  const [search, setSearch] = useState(initialSearch);
  const [customFrom, setCustomFrom] = useState(fromDate || todayDate);
  const [customTo, setCustomTo] = useState(toDate || todayDate);
  const [isPending, startTransition] = useTransition();

  const [receiptData, setReceiptData] = useState<ReceiptData | null>(null);
  const [saleToCancel, setSaleToCancel] = useState<SaleWithRelations | null>(null);

  const canCancel = userRole === 'shop_owner' || userRole === 'manager';
  const [saleToReturn, setSaleToReturn] = useState<SaleWithRelations | null>(null);
  // Filtering, search and paging all happen on the server.
  const displayedSales = sales;
  const currentStatus = statusFilter;

  /** Navigate keeping the current filters, with some of them changed. */
  function go(changes: Record<string, string | null>) {
    const params = new URLSearchParams(urlParams.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v) params.set(k, v);
      else params.delete(k);
    }
    if (!('page' in changes)) params.delete('page');
    const qs = params.toString();
    router.push(qs ? `/sales?${qs}` : '/sales');
  }

  function choosePeriod(p: SalesPeriod) {
    go({ period: p, from: null, to: null });
  }

  function showCustom(e: React.FormEvent) {
    e.preventDefault();
    go({ period: 'custom', from: customFrom, to: customTo || customFrom });
  }

  /** One day back / forward (only offered when a single day is shown). */
  function shiftDay(days: number) {
    if (!fromDate) return;
    const next = addDaysStr(fromDate, days);
    if (next > todayDate) return;
    if (next === todayDate) go({ period: 'today', from: null, to: null });
    else go({ period: 'custom', from: next, to: next });
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    go({ search: search.trim() || null });
  }

  function handleFilterStatus(status: string) {
    go({ status: status || null });
  }

  function handlePageChange(newPage: number) {
    go({ page: String(newPage) });
  }

  const singleDay = fromDate !== null && fromDate === toDate;
  const rangeLabel =
    period === 'all' || !fromDate
      ? 'All dates · تمام تاریخیں'
      : singleDay
        ? formatDay(fromDate, true)
        : `${formatDay(fromDate)} – ${formatDay(toDate!, true)}`;

  async function executeCancel(sale: SaleWithRelations) {
    startTransition(async () => {
      const res = await cancelSale(sale.id);
      if (res.error) {
        toast.error(res.error);
      } else {
        setSaleToCancel(null);
        toast.success('Sale cancelled — stock returned', { description: 'سیل منسوخ، مال واپس اسٹاک میں' });
        router.refresh();
      }
    });
  }

  function openReceipt(sale: SaleWithRelations) {
    const data: ReceiptData = {
      shopName: shopName || 'ShopFlow Mobile',
      shopPhone: shopPhone || null,
      shopLogoUrl: shopLogoUrl || null,
      shopAddress: shopAddress || null,
      shopCity: shopCity || null,
      shopPhones: shopPhones || null,
      defaultStyle: billStyle,
      taxNtn: taxNtn || null,
      taxStrn: taxStrn || null,
      headerNote: headerNote || null,
      footerNote: footerNote || null,
      invoiceNumber: sale.invoice_number,
      date: new Date(sale.created_at).toLocaleString('en-PK', {
        timeZone: 'Asia/Karachi',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      customerName: sale.customer?.name || 'Walk-in Customer',
      customerPhone: sale.customer?.phone || null,
      items: (sale.sale_items || []).map((item) => ({
        id: item.id,
        name: item.product?.name || 'Mobile Product',
        quantity: item.quantity,
        unit_price: item.unit_price,
        total_price: item.total_price,
        imei: item.imei || null,
        details: (item as { details?: string | null }).details || null,
      })),
      cashPaid: (sale as { cash_paid?: number }).cash_paid,
      onlinePaid: (sale as { online_paid?: number }).online_paid,
      subtotal: sale.subtotal,
      discount: sale.discount,
      totalAmount: sale.total_amount,
      amountPaid: sale.amount_paid,
      amountDue: 0,
      paymentMethod: (() => {
        const x = sale as { cash_paid?: number; online_paid?: number; online_method?: string };
        const online = PAY_LABEL[x.online_method || ''] || 'Online';
        if ((x.cash_paid || 0) > 0 && (x.online_paid || 0) > 0) return `Cash + ${online}`;
        if ((x.online_paid || 0) > 0) return online;
        return PAY_LABEL[sale.payment_method] || sale.payment_method;
      })(),
    };
    setReceiptData(data);
  }

  const handleExportCSV = () => {
    const headers = [
      'Invoice #',
      'Date',
      'Customer Name',
      'Customer Phone',
      'Items Summary',
      'Subtotal (PKR)',
      'Discount (PKR)',
      'Total Amount (PKR)',
      'Amount Paid (PKR)',
      'Payment Method',
      'Status',
    ];
    const rows = displayedSales.map((sale) => [
      sale.invoice_number,
      new Date(sale.created_at).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', dateStyle: 'short', timeStyle: 'short' }),
      sale.customer?.name || 'Walk-in',
      sale.customer?.phone || '',
      (sale.sale_items || []).map((i) => `${i.product?.name || 'Item'} (x${i.quantity})`).join('; '),
      Math.round(sale.subtotal / 100),
      Math.round(sale.discount / 100),
      Math.round(sale.total_amount / 100),
      Math.round(sale.amount_paid / 100),
      sale.payment_method.toUpperCase(),
      sale.status.toUpperCase(),
    ]);
    exportToCSV('sales_history', headers, rows);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <PageHeader
        title="Sales Record"
        ur="سیل کا ریکارڈ"
        icon={Receipt}
        tone="emerald"
        description={<>{rangeLabel} · {totalCount} bill{totalCount !== 1 ? 's' : ''}</>}
        actions={
        <>
          <button
            type="button"
            onClick={handleExportCSV}
            className="btn btn-outline"
          >
            <Download className="h-4 w-4 text-emerald-600" />
            <span>Export CSV</span>
          </button>

          <Link
            href="/sales/new"
            className="btn btn-primary"
          >
            <Plus className="h-4 w-4" />
            <span>New Sale</span>
          </Link>
        </>
      }
      />

      {/* ===== Toolbar: which days ===== */}
      <section className="panel p-3" aria-label="Choose dates">
        <div className="flex flex-wrap items-center gap-3">
          <div className="no-scrollbar inline-flex max-w-full overflow-x-auto rounded-lg bg-muted p-1" role="group" aria-label="Period">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => choosePeriod(p.value)}
                aria-pressed={period === p.value}
                title={p.ur}
                className={`h-9 shrink-0 rounded-md px-2 text-[13px] font-semibold transition sm:px-3.5 sm:text-sm ${
                  period === p.value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <form onSubmit={showCustom} className="flex flex-wrap items-center gap-2">
            <input type="date" value={customFrom} max={todayDate} onChange={(e) => setCustomFrom(e.target.value)} aria-label="From date" className="field h-10 w-[150px] py-0" required />
            <span className="text-sm text-muted-foreground">to</span>
            <input type="date" value={customTo} min={customFrom} max={todayDate} onChange={(e) => setCustomTo(e.target.value)} aria-label="To date" className="field h-10 w-[150px] py-0" />
            <button type="submit" className="btn btn-outline h-10 min-h-10">
              <CalendarDays className="h-4 w-4" /> Show
            </button>
          </form>

          <div className="ml-auto flex items-center gap-1.5">
            {singleDay && (
              <button type="button" onClick={() => shiftDay(-1)} className="icon-btn border border-border" aria-label="Previous day">
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
            <span className="px-1 text-sm font-semibold text-foreground">{rangeLabel}</span>
            {singleDay && (
              <button type="button" onClick={() => shiftDay(1)} disabled={fromDate! >= todayDate} className="icon-btn border border-border disabled:opacity-40" aria-label="Next day">
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ===== Totals for these days (all bills, not just this page) ===== */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Total sale" ur="کل سیل" value={formatPKR(summary.total_sales)} note={summary.discount > 0 ? `Discount ${formatPKR(summary.discount)}` : 'Completed bills'} accent="text-foreground" />
        <Kpi label="Cash" ur="نقد" value={formatPKR(summary.cash_received)} note="Received in cash" accent="text-emerald-600 dark:text-emerald-400" />
        <Kpi label="Online" ur="آن لائن" value={formatPKR(summary.online_received)} note="EasyPaisa · JazzCash · Bank" accent="text-primary" />
        <Kpi label="Bills" ur="بل" value={String(summary.bills)} note={summary.cancelled ? `${summary.cancelled} cancelled (not counted)` : 'No cancelled bills'} accent="text-foreground" />
      </div>

      {/* Search + status */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <form onSubmit={handleSearch} className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice no., customer name or phone…"
            className="field h-10 min-h-10 pl-10 pr-4"
          />
        </form>
        <Segmented
          value={currentStatus}
          onChange={handleFilterStatus}
          options={[
            { value: '', label: 'All' },
            { value: 'completed', label: 'Completed' },
            { value: 'cancelled', label: 'Cancelled' },
          ]}
        />
      </div>

      {/* Sales Table */}
      {displayedSales.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 p-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <ShoppingCart className="h-6 w-6 text-muted-foreground" />
          </div>
          <h3 className="mt-4 text-base font-semibold text-foreground">No sales found</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {search || currentStatus ? 'Try a different search or status.' : period === 'all' ? 'Create your first sale in the POS terminal.' : 'No bills on these dates. Choose other dates above.'}
          </p>
          {!search && !currentStatus && (
            <Link
              href="/sales/new"
              className="btn btn-primary mt-4"
            >
              <Plus className="h-4 w-4" />
              Open POS
            </Link>
          )}
        </div>
      ) : (
        <div className="panel overflow-hidden">
          {/* Phone: card list */}
          <ul className="divide-y divide-border sm:hidden">
            {displayedSales.map((sale) => {
              const isCancelled = sale.status === 'cancelled';
              return (
                <li key={sale.id} className={`flex items-start justify-between gap-3 p-4 ${isCancelled ? 'opacity-60' : ''}`}>
                  <button type="button" onClick={() => openReceipt(sale)} className="min-w-0 flex-1 text-left">
                    <p className="truncate font-semibold text-foreground">{sale.customer?.name || 'Walk-in customer'}</p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {sale.invoice_number} ·{' '}
                      {new Date(sale.created_at).toLocaleString('en-PK', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Karachi' })}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge tone={isCancelled ? 'rose' : 'emerald'} dot>{isCancelled ? 'Cancelled' : 'Completed'}</Badge>
                      <Badge tone="slate">{sale.payment_method.replace('_', ' ')}</Badge>
                    </div>
                  </button>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="font-mono text-base font-bold text-foreground">{formatPKR(sale.total_amount)}</span>
                    <div className="flex">
                      <button onClick={() => openReceipt(sale)} className="icon-btn" aria-label="View receipt">
                        <Eye className="h-4 w-4" />
                      </button>
                      {canCancel && !isCancelled && (
                        <button onClick={() => setSaleToReturn(sale)} className="icon-btn hover:!text-amber-600" aria-label="Return items">
                          <Undo2 className="h-4 w-4" />
                        </button>
                      )}
                      {canCancel && !isCancelled && (
                        <button onClick={() => setSaleToCancel(sale)} className="icon-btn hover:!text-rose-600" aria-label="Cancel sale">
                          <Ban className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="hidden overflow-x-auto sm:block">
            <table className="sf-table">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Invoice #</th>
                  <th className="px-4 py-3 font-semibold">Date & Time</th>
                  <th className="px-4 py-3 font-semibold">Customer</th>
                  <th className="px-4 py-3 font-semibold">Payment</th>
                  <th className="px-4 py-3 font-semibold text-right">Total</th>
                  <th className="px-4 py-3 font-semibold text-right">Paid</th>
                  <th className="px-4 py-3 font-semibold text-center">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {displayedSales.map((sale) => {
                  const isCancelled = sale.status === 'cancelled';
                  return (
                    <tr
                      key={sale.id}
                      className={`transition-colors hover:bg-muted/30 ${isCancelled ? 'opacity-60 bg-muted/20' : ''}`}
                    >
                      <td className="px-4 py-3.5 font-mono text-xs font-semibold text-foreground">
                        {sale.invoice_number}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-muted-foreground whitespace-nowrap">
                        {new Date(sale.created_at).toLocaleString('en-PK', {
                          timeZone: 'Asia/Karachi',
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="px-4 py-3.5">
                        {sale.customer ? (
                          <div>
                            <div className="font-medium text-foreground">{sale.customer.name}</div>
                            <div className="text-xs text-muted-foreground font-mono">{sale.customer.phone}</div>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground italic">Walk-in Customer</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex rounded-md bg-muted px-2 py-0.5 text-xs font-medium uppercase text-muted-foreground">
                          {sale.payment_method.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-foreground">
                        {formatPKR(sale.total_amount)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-medium text-emerald-600 dark:text-emerald-400">
                        {formatPKR(sale.amount_paid)}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <Badge tone={isCancelled ? 'rose' : 'emerald'} dot>
                          {isCancelled ? 'Cancelled' : 'Completed'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openReceipt(sale)}
                            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                            title="View Receipt"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          {canCancel && !isCancelled && (
                            <button
                              onClick={() => setSaleToReturn(sale)}
                              className="rounded p-1.5 text-muted-foreground hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-950/30 transition-colors"
                              title="Return / exchange"
                            >
                              <Undo2 className="h-4 w-4" />
                            </button>
                          )}
                          {canCancel && !isCancelled && (
                            <button
                              onClick={() => setSaleToCancel(sale)}
                              className="rounded p-1.5 text-muted-foreground hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 transition-colors"
                              title="Cancel Sale"
                            >
                              <Ban className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
              <span>
                Page {currentPage} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={currentPage <= 1}
                  onClick={() => handlePageChange(currentPage - 1)}
                  className="inline-flex items-center gap-1 rounded border border-border px-2.5 py-1 font-medium hover:bg-muted disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" /> Previous
                </button>
                <button
                  disabled={currentPage >= totalPages}
                  onClick={() => handlePageChange(currentPage + 1)}
                  className="inline-flex items-center gap-1 rounded border border-border px-2.5 py-1 font-medium hover:bg-muted disabled:opacity-40"
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Standard 80mm Printable Thermal Receipt Modal */}
      <ReceiptModal
        open={!!receiptData}
        onClose={() => setReceiptData(null)}
        data={receiptData}
      />

      {saleToReturn && <ReturnDialog sale={saleToReturn} onClose={() => setSaleToReturn(null)} onDone={() => { setSaleToReturn(null); router.refresh(); }} />}

      {/* Confirmation Dialog for Sale Cancellation */}
      <ConfirmationDialog
        open={!!saleToCancel}
        onClose={() => setSaleToCancel(null)}
        onConfirm={() => {
          if (saleToCancel) executeCancel(saleToCancel);
        }}
        title="Cancel Sale Invoice?"
        description={`Are you sure you want to cancel Invoice #${saleToCancel?.invoice_number}? This will permanently void this sale, and return the sold items to your stock.`}
        confirmLabel="Cancel Sale"
        variant="danger"
        loading={isPending}
      />
    </div>
  );
}

function Kpi({ label, ur, value, note, accent }: { label: string; ur: string; value: string; note: string; accent: string }) {
  return (
    <div className="panel px-4 py-3">
      <p className="flex items-baseline gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label} <Ur className="text-xs normal-case tracking-normal">{ur}</Ur>
      </p>
      <p className={`mt-1 font-mono text-2xl font-bold tabular-nums tracking-tight ${accent}`}>{value}</p>
      <p className="truncate text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

type ReturnLine = { id: string; name: string; quantity: number; returned: number; unit: number; imei: string | null };

function ReturnDialog({ sale, onClose, onDone }: { sale: SaleWithRelations; onClose: () => void; onDone: () => void }) {
  const lines: ReturnLine[] = (sale.sale_items || []).map((i) => ({
    id: i.id,
    name: i.product?.name || 'Item',
    quantity: i.quantity,
    returned: (i as { returned_quantity?: number }).returned_quantity || 0,
    unit: i.unit_price,
    imei: i.imei || null,
  }));
  const ratio = sale.subtotal > 0 ? sale.total_amount / sale.subtotal : 1;
  const [qty, setQty] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<'cash' | 'easypaisa' | 'jazzcash' | 'bank_transfer'>('cash');
  const [amountInput, setAmountInput] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useErrorToast(error);
  const [done, setDone] = useState<number | null>(null);
  const worth = Math.round(lines.reduce((s, l) => s + (qty[l.id] || 0) * l.unit * ratio, 0));
  const refund = amountInput.trim() === '' ? worth : Math.min(worth, Math.round((Number(amountInput) || 0) * 100));
  const anyLeft = lines.some((l) => l.quantity - l.returned > 0);

  async function submit() {
    setError(null);
    const items = Object.entries(qty).filter(([, q]) => q > 0).map(([sale_item_id, quantity]) => ({ sale_item_id, quantity }));
    if (!items.length) return setError('Choose the items the customer brought back.');
    setBusy(true);
    const res = await returnSale({ saleId: sale.id, items, refundMethod: method, refundAmount: amountInput.trim() === '' ? null : Number(amountInput), reason });
    setBusy(false);
    if (res.error) return setError(res.error);
    toast.success('Return saved', { description: `Refund ${formatPKR(res.refund ?? 0)} · stock updated` });
    setDone(res.refund ?? 0);
  }

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Return items" onClick={(e) => e.target === e.currentTarget && !busy && (done !== null ? onDone() : onClose())}>
      <div className="sheet p-5 sm:max-w-lg">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-foreground">Return / exchange <span className="font-urdu text-sm font-normal text-muted-foreground">واپسی</span></h2>
            <p className="text-sm text-muted-foreground">Bill {sale.invoice_number} · {formatPKR(sale.total_amount)}</p>
          </div>
          <button type="button" onClick={done !== null ? onDone : onClose} className="icon-btn" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>

        {done !== null ? (
          <div className="mt-4 space-y-3 text-center">
            <p className="text-base font-semibold text-emerald-700 dark:text-emerald-400">Return saved. Give back {formatPKR(done)}.</p>
            <p className="text-sm text-muted-foreground">Items are back in stock. For an exchange, make a new sale for the new item.</p>
            <div className="flex justify-center gap-2">
              <Link href="/sales/new" className="btn btn-primary">New sale (exchange)</Link>
              <button type="button" onClick={onDone} className="btn btn-outline">Done</button>
            </div>
          </div>
        ) : !anyLeft ? (
          <p className="mt-4 rounded-lg bg-muted p-3 text-sm text-muted-foreground">Everything on this bill has already been returned.</p>
        ) : (
          <div className="mt-4 space-y-4">
            <ul className="divide-y divide-border rounded-lg border border-border">
              {lines.map((l) => {
                const left = l.quantity - l.returned;
                const q = qty[l.id] || 0;
                return (
                  <li key={l.id} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{l.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {l.imei ? `IMEI ${l.imei} · ` : ''}{formatPKR(l.unit)} each{l.returned ? ` · ${l.returned} already returned` : ''}
                      </p>
                    </div>
                    {left <= 0 ? (
                      <span className="text-xs font-semibold text-muted-foreground">Returned</span>
                    ) : left === 1 ? (
                      <button type="button" onClick={() => setQty((p) => ({ ...p, [l.id]: q ? 0 : 1 }))} aria-pressed={q === 1} className={`btn h-9 min-h-9 ${q ? 'btn-primary' : 'btn-outline'}`}>
                        {q ? 'Returning' : 'Return'}
                      </button>
                    ) : (
                      <input type="number" min={0} max={left} value={q || ''} onChange={(e) => setQty((p) => ({ ...p, [l.id]: Math.min(left, Math.max(0, Math.floor(Number(e.target.value) || 0))) }))} placeholder={`0–${left}`} aria-label={`Quantity to return of ${l.name}`} className="field h-9 min-h-9 w-20 text-center" />
                    )}
                  </li>
                );
              })}
            </ul>

            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Give money back by</p>
              <div className="inline-flex rounded-lg bg-muted p-1">
                {([['cash', 'Cash'], ['easypaisa', 'EasyPaisa'], ['jazzcash', 'JazzCash'], ['bank_transfer', 'Bank']] as const).map(([v, t]) => (
                  <button key={v} type="button" onClick={() => setMethod(v)} className={`h-8 rounded-md px-3 text-sm font-semibold ${method === v ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'}`}>{t}</button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Refund (Rs)</span>
                <input type="number" min={0} value={amountInput} onChange={(e) => setAmountInput(e.target.value)} placeholder={String(Math.round(worth / 100))} className="field h-10 min-h-10 font-mono" />
                <span className="mt-0.5 block text-[11px] text-muted-foreground">Items are worth {formatPKR(worth)}. Keep less for damage if needed.</span>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reason</span>
                <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Camera fault, changed mind" className="field h-10 min-h-10" />
              </label>
            </div>

            {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}

            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <p className="text-sm">Give back <b className="font-mono text-lg">{formatPKR(refund)}</b></p>
              <button type="button" onClick={submit} disabled={busy} className="btn btn-primary">
                {busy ? 'Saving…' : 'Save return'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
