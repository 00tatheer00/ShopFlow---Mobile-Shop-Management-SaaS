'use client';

import { useErrorToast } from '@/hooks/use-error-toast';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { toast } from 'sonner';
import { MapPin, Phone, Plus, Trash2, Loader2, Printer, RotateCcw, Store, Search } from 'lucide-react';
import { ReceiptModal, type ReceiptData } from '@/components/ui/receipt-modal';
import { createInvoiceSale } from '../actions';

export interface FormProduct {
  id: string;
  name: string;
  model: string | null;
  sale_price: number; // paisas
  stock_quantity: number;
  is_imei_tracked: boolean;
  imei_records?: { id: string; imei_number: string; status: string }[];
  image_url?: string | null;
  storage?: string | null;
  color?: string | null;
  pta_status?: 'pta' | 'non_pta' | 'jv' | null;
}

interface ShopInfo {
  name: string;
  phone: string | null;
  address: string | null;
  city: string | null;
  logoUrl: string | null;
  headerNote: string | null;
  footerNote: string | null;
  phones: string | null;
  billStyle: 'shop' | 'tax';
  taxNtn: string | null;
  taxStrn: string | null;
}

interface Row {
  key: string;
  productId: string;
  query: string;
  qty: string;
  price: string; // rupees
}

type Pta = '' | 'pta' | 'non_pta' | 'jv';
type OnlineMethod = 'easypaisa' | 'jazzcash' | 'bank_transfer';

const STORAGES = ['64GB', '128GB', '256GB', '512GB', '1TB'];
const ONLINE: { id: OnlineMethod; label: string }[] = [
  { id: 'easypaisa', label: 'EasyPaisa' },
  { id: 'jazzcash', label: 'JazzCash' },
  { id: 'bank_transfer', label: 'Bank' },
];
const PTA_LABEL: Record<string, string> = { pta: 'PTA', non_pta: 'Non PTA', jv: 'JV' };
const rs = (n: number) => `Rs ${Math.round(n).toLocaleString('en-PK')}`;
const newKey = () => Math.random().toString(36).slice(2, 10);
const blankRow = (): Row => ({ key: newKey(), productId: '', query: '', qty: '1', price: '' });
const newTx = () => `inv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export function InvoiceForm({ products: initialProducts, shop }: { products: FormProduct[]; shop: ShopInfo }) {
  const [products, setProducts] = useState(initialProducts);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [rows, setRows] = useState<Row[]>([blankRow()]);
  const [openRow, setOpenRow] = useState<string | null>(null);
  // Phone details (one block, like the paper) — for the chosen line
  const [detailsFor, setDetailsFor] = useState<string>('');
  const [imeiText, setImeiText] = useState('');
  const [imeiId, setImeiId] = useState('');
  const [imeiLast4, setImeiLast4] = useState('');
  const [storage, setStorage] = useState('');
  const [colour, setColour] = useState<'' | 'Black' | 'White' | 'other'>('');
  const [otherColour, setOtherColour] = useState('');
  const [pta, setPta] = useState<Pta>('');
  const [cashInput, setCashInput] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [discountMode, setDiscountMode] = useState<'rs' | 'percent'>('rs');
  const [onlineInput, setOnlineInput] = useState('');
  const [method, setMethod] = useState<OnlineMethod>('easypaisa');
  const [error, setError] = useState<string | null>(null);
  useErrorToast(error);
  const [txKey, setTxKey] = useState(newTx);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [pending, startTransition] = useTransition();
  const nameRef = useRef<HTMLInputElement>(null);

  // ---- Draft autosave: a bad connection or a refresh never loses the bill ----
  const DRAFT_KEY = `sf_invoice_draft_${shop.name}`;
  const draft = { customerName, customerPhone, rows, detailsFor, imeiText, imeiId, storage, colour, otherColour, pta, cashInput, onlineInput, method, discountInput, discountMode, txKey };
  const hasContent = Boolean(customerName || customerPhone || rows.some((r) => r.productId || r.query));
  const draftJson = JSON.stringify(draft);
  useEffect(() => {
    try {
      if (hasContent) localStorage.setItem(DRAFT_KEY, JSON.stringify({ at: Date.now(), d: JSON.parse(draftJson) }));
    } catch {
      /* storage blocked: nothing to do */
    }
  }, [DRAFT_KEY, draftJson, hasContent]);
  const [draftDismissed, setDraftDismissed] = useState(false);
  const savedDraft = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        const raw = localStorage.getItem(DRAFT_KEY);
        if (!raw) return null;
        const at = Number((JSON.parse(raw) as { at?: number }).at) || 0;
        return Date.now() - at < 24 * 3600e3 ? raw : null; // drafts older than a day are ignored
      } catch {
        return null;
      }
    },
    () => null
  );
  const restorable = !draftDismissed && !hasContent && savedDraft ? (() => {
    try {
      const v = JSON.parse(savedDraft) as { at: number; d: typeof draft };
      return v.d.rows?.some((r) => r.productId) ? v.d : null;
    } catch {
      return null;
    }
  })() : null;
  function restoreDraft() {
    if (!restorable) return;
    const d = restorable;
    setCustomerName(d.customerName || '');
    setCustomerPhone(d.customerPhone || '');
    setRows(d.rows?.length ? d.rows : [blankRow()]);
    setDetailsFor(d.detailsFor || '');
    setImeiText(d.imeiText || '');
    setImeiId(d.imeiId || '');
    setStorage(d.storage || '');
    setColour(d.colour || '');
    setOtherColour(d.otherColour || '');
    setPta(d.pta || '');
    setCashInput(d.cashInput || '');
    setOnlineInput(d.onlineInput || '');
    setMethod(d.method || 'easypaisa');
    setDiscountInput(d.discountInput || '');
    setDiscountMode(d.discountMode || 'rs');
    if (d.txKey) setTxKey(d.txKey); // same key: a sale that did reach the server is never saved twice
    setDraftDismissed(true);
  }
  function clearDraft() {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
  }

  const today = useMemo(
    () => new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Karachi' }),
    []
  );
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const lines = rows.map((r) => {
    const p = byId.get(r.productId);
    const qty = p?.is_imei_tracked ? 1 : Math.max(0, Math.floor(Number(r.qty) || 0));
    const price = Math.max(0, Number(r.price) || 0);
    return { ...r, product: p, qtyN: qty, priceN: price, amount: qty * price };
  });
  const subtotal = lines.reduce((s, l) => s + (l.product ? l.amount : 0), 0);
  const discountRaw = Math.max(0, Number(discountInput) || 0);
  const discount = Math.min(subtotal, Math.round(discountMode === 'percent' ? (subtotal * Math.min(discountRaw, 100)) / 100 : discountRaw));
  const total = subtotal - discount;
  const online = Math.max(0, Number(onlineInput) || 0);
  const cash = cashInput.trim() === '' ? Math.max(0, total - online) : Math.max(0, Number(cashInput) || 0);
  const balance = total - cash - online;

  const detailLine = lines.find((l) => l.key === detailsFor && l.product) || lines.find((l) => l.product);
  const detailProduct = detailLine?.product;
  const availableImeis = (detailProduct?.imei_records || []).filter((r) => r.status === 'in_stock');
  const shownImeis = imeiLast4 ? availableImeis.filter((r) => r.imei_number.endsWith(imeiLast4) || r.imei_number.includes(imeiLast4)) : availableImeis;
  function typeLast4(v: string) {
    const d = v.replace(/\D/g, '').slice(0, 15);
    setImeiLast4(d);
    const hits = d.length >= 4 ? availableImeis.filter((r) => r.imei_number.endsWith(d)) : [];
    setImeiId(hits.length === 1 ? hits[0].id : '');
  }
  const colourValue = colour === 'other' ? otherColour.trim() : colour;

  function patchRow(key: string, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function pick(key: string, p: FormProduct) {
    // Typed IMEI digits (e.g. last 4) in the item box pick that phone's IMEI too.
    const typed = (rows.find((r) => r.key === key)?.query || '').replace(/\D/g, '');
    const hits = typed.length >= 4 ? (p.imei_records || []).filter((r) => r.status === 'in_stock' && r.imei_number.includes(typed)) : [];
    patchRow(key, { productId: p.id, query: p.name, price: String(p.sale_price / 100), qty: '1' });
    setOpenRow(null);
    // Fill the phone details from the product (shopkeeper can still change them)
    if (!detailsFor || detailsFor === key) {
      setDetailsFor(key);
      setImeiLast4(hits.length === 1 ? hits[0].imei_number.slice(-4) : '');
      setImeiId(hits.length === 1 ? hits[0].id : '');
      if (p.storage) setStorage(p.storage);
      if (p.color) {
        if (p.color === 'Black' || p.color === 'White') setColour(p.color);
        else { setColour('other'); setOtherColour(p.color); }
      }
      if (p.pta_status) setPta(p.pta_status);
    }
  }

  function matches(q: string) {
    const t = q.trim().toLowerCase();
    return products
      .filter((p) => (p.is_imei_tracked ? (p.imei_records || []).length > 0 : p.stock_quantity > 0))
      .filter((p) => !t || `${p.name} ${p.model || ''}`.toLowerCase().includes(t) || (p.imei_records || []).some((r) => r.imei_number.includes(t)))
      .slice(0, 8);
  }

  function reset() {
    clearDraft();
    setDraftDismissed(true);
    setCustomerName('');
    setCustomerPhone('');
    setRows([blankRow()]);
    setDetailsFor('');
    setImeiText('');
    setImeiId('');
    setImeiLast4('');
    setStorage('');
    setColour('');
    setOtherColour('');
    setPta('');
    setCashInput('');
    setOnlineInput('');
    setDiscountInput('');
    setError(null);
    setTxKey(newTx());
    setTimeout(() => nameRef.current?.focus(), 50);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return setError('No internet. The bill is kept on this screen — press Save again when the internet is back. (انٹرنیٹ نہیں)');
    }
    const filled = lines.filter((l) => l.product || l.query.trim());
    if (filled.length === 0) return setError('Add at least one item from stock. (کم از کم ایک چیز لکھیں)');
    const bad = filled.find((l) => !l.product);
    if (bad) return setError(`"${bad.query}" is not in stock. Pick it from the list. (لسٹ سے چنیں)`);
    if (filled.some((l) => l.priceN <= 0)) return setError('Every item needs a price.');
    if (filled.some((l) => l.qtyN <= 0)) return setError('Quantity must be at least 1.');
    for (const l of filled) {
      const p = l.product!;
      if (!p.is_imei_tracked && l.qtyN > p.stock_quantity) return setError(`Only ${p.stock_quantity} "${p.name}" left in stock.`);
    }
    const tracked = filled.filter((l) => l.product!.is_imei_tracked);
    if (tracked.length > 1) return setError('One invoice can have only one IMEI phone. Make a second invoice for the next phone.');
    if (tracked.length === 1 && (detailLine?.key !== tracked[0].key || !imeiId)) {
      setDetailsFor(tracked[0].key);
      return setError('IMEI ke last 4 digit likhein ya list se IMEI chunein. (IMEI چنیں)');
    }
    if (online > total) return setError('Online payment is more than the total.');
    if (balance > 0) return setError(`Balance ${rs(balance)} — take the full amount. (پوری رقم لیں)`);

    const items = filled.map((l) => {
      const isDetail = l.key === detailLine?.key;
      return {
        product_id: l.product!.id,
        imei_record_id: isDetail && l.product!.is_imei_tracked ? imeiId : undefined,
        quantity: l.qtyN,
        unit_price: l.priceN,
        imei_text: isDetail && !l.product!.is_imei_tracked ? imeiText.trim() : '',
        storage: isDetail ? storage : '',
        color: isDetail ? colourValue : '',
        pta_status: (isDetail ? pta : '') as Pta,
      };
    });

    startTransition(async () => {
      let res: Awaited<ReturnType<typeof createInvoiceSale>>;
      try {
        res = await createInvoiceSale({
          customer_name: customerName,
          customer_phone: customerPhone,
          items,
          cash_amount: cash,
          online_amount: online,
          online_method: method,
          discount,
          idempotency_key: txKey,
        });
      } catch {
        setError('Internet problem — the invoice was NOT saved. Please try again.');
        return;
      }
      if (!res.success) {
        setError(res.error);
        toast.error('Invoice not saved', { description: res.error });
        return;
      }
      clearDraft();
      toast.success(`Invoice ${res.invoiceNumber} saved`, { description: 'بل محفوظ ہو گیا' });
      // Update on-screen stock
      setProducts((prev) =>
        prev.map((p) => {
          const sold = items.filter((i) => i.product_id === p.id);
          if (!sold.length) return p;
          const ids = new Set(sold.map((i) => i.imei_record_id).filter(Boolean));
          return {
            ...p,
            stock_quantity: Math.max(0, p.stock_quantity - sold.reduce((s, i) => s + i.quantity, 0)),
            imei_records: (p.imei_records || []).filter((r) => !ids.has(r.id)),
          };
        })
      );
      const onlineLabel = ONLINE.find((m) => m.id === method)?.label || 'Online';
      const paidCash = Math.min(cash, Math.max(total - online, 0));
      setReceipt({
        shopName: shop.name,
        shopLogoUrl: shop.logoUrl,
        shopPhone: shop.phone,
        shopPhones: shop.phones,
        shopAddress: shop.address,
        shopCity: shop.city,
        headerNote: shop.headerNote,
        footerNote: shop.footerNote,
        defaultStyle: shop.billStyle,
        taxNtn: shop.taxNtn,
        taxStrn: shop.taxStrn,
        invoiceNumber: res.invoiceNumber,
        date: new Date().toLocaleString('en-PK', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' }),
        customerName: customerName.trim() || 'Walk-in Customer',
        customerPhone: customerPhone.trim() || null,
        items: filled.map((l, i) => {
          const it = items[i];
          const p = l.product!;
          const imei = it.imei_record_id ? p.imei_records?.find((r) => r.id === it.imei_record_id)?.imei_number : it.imei_text;
          return {
            id: l.key,
            name: p.name,
            quantity: l.qtyN,
            unit_price: Math.round(l.priceN * 100),
            total_price: Math.round(l.amount * 100),
            imei: imei || null,
            details: [it.storage, it.color, it.pta_status ? PTA_LABEL[it.pta_status] : ''].filter(Boolean).join(' · ') || null,
          };
        }),
        subtotal: Math.round(subtotal * 100),
        discount: Math.round(discount * 100),
        totalAmount: Math.round(total * 100),
        amountPaid: Math.round(total * 100),
        amountDue: 0,
        cashPaid: Math.round(paidCash * 100),
        onlinePaid: Math.round(online * 100),
        cashChange: balance < 0 ? Math.round(-balance * 100) : undefined,
        paymentMethod: online > 0 && paidCash > 0 ? `Cash + ${onlineLabel}` : online > 0 ? onlineLabel : 'Cash',
      });
    });
  }

  const box = 'flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border-2 text-[11px] transition';
  const tick = (on: boolean) => `${box} ${on ? 'border-amber-500 bg-amber-500 text-white' : 'border-slate-400 bg-white dark:bg-slate-900'}`;
  const phones = [shop.phone, ...(shop.phones || '').split(',')].map((x) => x?.trim()).filter(Boolean) as string[];
  const cell = 'rounded-lg border border-slate-300 px-3 py-2 dark:border-slate-600';

  return (
    <div className="h-full overflow-y-auto bg-background p-2 sm:p-3 lg:p-4">
      <form
        onSubmit={submit}
        onChange={() => error && setError(null)}
        className="mx-auto flex max-w-[1500px] flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900"
      >
        {/* ===== Header band (like the printed pad) ===== */}
        <div className="relative flex flex-wrap items-center gap-x-6 gap-y-2 overflow-hidden bg-gradient-to-r from-slate-950 via-slate-900 to-black px-4 py-3 text-white sm:px-5">
          <div aria-hidden className="pointer-events-none absolute -right-8 top-0 h-full w-40 skew-x-[-25deg] bg-gradient-to-b from-amber-400/35 to-amber-600/10" />
          <div className="relative flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/10 ring-1 ring-amber-400/60">
              {shop.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- shop logo from Supabase Storage
                <img src={shop.logoUrl} alt="" className="h-full w-full bg-white object-contain" />
              ) : (
                <Store className="h-6 w-6 text-amber-300" />
              )}
            </span>
            <div className="min-w-0">
              <h1 className="truncate bg-gradient-to-b from-amber-200 to-amber-500 bg-clip-text text-xl font-black uppercase tracking-wide text-transparent sm:text-2xl">
                {shop.name}
              </h1>
              {shop.headerNote && <p className="truncate text-[11px] font-bold uppercase tracking-wide text-white/85">{shop.headerNote}</p>}
            </div>
          </div>
          <div className="relative ml-auto min-w-0 text-right text-xs">
            {shop.address && (
              <p className="flex items-center justify-end gap-1 truncate text-white/80">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-400" /> {shop.address}
              </p>
            )}
            {phones.length > 0 && (
              <p className="mt-0.5 flex flex-wrap justify-end gap-x-3 font-semibold">
                {phones.map((x) => (
                  <span key={x} className="inline-flex items-center gap-1">
                    <Phone className="h-3 w-3 text-emerald-400" /> {x}
                  </span>
                ))}
              </p>
            )}
          </div>
        </div>

        {restorable && (
          <div className="mx-3 mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200 sm:mx-4">
            <span className="flex-1 font-semibold">An unsaved bill was found on this device. <span className="font-urdu font-normal">پچھلا بل محفوظ نہیں ہوا تھا</span></span>
            <button type="button" onClick={restoreDraft} className="btn btn-primary h-9 min-h-9">Restore bill</button>
            <button type="button" onClick={() => { clearDraft(); setDraftDismissed(true); }} className="btn btn-outline h-9 min-h-9">Discard</button>
          </div>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-3 sm:p-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          {/* ===== Left: customer, items, phone details ===== */}
          <div className="min-w-0 space-y-3">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-x-5 gap-y-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
              <PaperField label="Customer Name" ur="گاہک کا نام">
                <input ref={nameRef} value={customerName} onChange={(e) => setCustomerName(e.target.value)} maxLength={100} placeholder="Walk-in customer" className="paper-input" autoFocus />
              </PaperField>
              <PaperField label="Customer Mobile No" ur="موبائل نمبر">
                <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} inputMode="tel" maxLength={16} placeholder="03XX-XXXXXXX" className="paper-input font-mono" />
              </PaperField>
              <div className="flex items-center gap-2 text-xs">
                <span className="rounded-l-full rounded-r bg-slate-900 px-3 py-1 font-black tracking-[0.18em] text-white dark:bg-black">INVOICE</span>
                <span className="rounded border border-slate-300 px-2 py-1 font-mono font-bold text-rose-600 dark:border-slate-600">Auto</span>
                <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{today}</span>
              </div>
            </div>

            {/* Items table */}
            <div className="relative rounded-lg border-2 border-slate-900 dark:border-slate-600">
              <div className="grid grid-cols-[minmax(0,1fr)_42px_74px_84px_28px] sm:grid-cols-[minmax(0,1fr)_64px_100px_110px_34px] rounded-t-[6px] bg-slate-900 text-[11px] font-bold uppercase tracking-wider text-white">
                <span className="px-3 py-2">Description</span>
                <span className="border-l border-white/20 px-2 py-2 text-center">Qty</span>
                <span className="border-l border-white/20 px-2 py-2 text-right">Price</span>
                <span className="border-l border-white/20 px-2 py-2 text-right">Amount</span>
                <span />
              </div>
              <div className="relative min-h-[96px]">
                {shop.logoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- faint watermark like the paper pad
                  <img src={shop.logoUrl} alt="" aria-hidden className="pointer-events-none absolute inset-0 m-auto h-20 w-20 object-contain opacity-[0.06]" />
                )}
                {lines.map((l) => {
                  const list = openRow === l.key ? matches(l.query) : [];
                  return (
                    <div key={l.key} className="relative grid grid-cols-[minmax(0,1fr)_42px_74px_84px_28px] sm:grid-cols-[minmax(0,1fr)_64px_100px_110px_34px] border-b border-slate-200 last:border-b-0 dark:border-slate-700">
                      <div className="relative px-1.5 py-1">
                        <div className="relative">
                          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            value={l.query}
                            onChange={(e) => patchRow(l.key, { query: e.target.value, productId: '' })}
                            onFocus={() => setOpenRow(l.key)}
                            onBlur={() => setTimeout(() => setOpenRow((k) => (k === l.key ? null : k)), 150)}
                            placeholder="Type item name or IMEI…"
                            aria-label="Item"
                            className={`h-9 w-full rounded-md border bg-white/80 pl-7 pr-2 text-sm font-semibold outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 dark:bg-slate-900/80 ${
                              l.query && !l.product ? 'border-rose-400' : 'border-transparent'
                            }`}
                          />
                        </div>
                      </div>
                      <div className="border-l border-slate-200 px-1 py-1 dark:border-slate-700">
                        <input
                          type="number"
                          min={1}
                          value={l.product?.is_imei_tracked ? '1' : l.qty}
                          disabled={l.product?.is_imei_tracked}
                          onChange={(e) => patchRow(l.key, { qty: e.target.value })}
                          aria-label="Quantity"
                          className="h-9 w-full rounded-md border border-transparent bg-transparent text-center font-mono text-sm font-bold outline-none focus:border-amber-500 disabled:opacity-60"
                        />
                      </div>
                      <div className="border-l border-slate-200 px-1 py-1 dark:border-slate-700">
                        <input
                          type="number"
                          min={0}
                          value={l.price}
                          onChange={(e) => patchRow(l.key, { price: e.target.value })}
                          aria-label="Price"
                          className="h-9 w-full rounded-md border border-transparent bg-transparent text-right font-mono text-sm font-bold outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="flex items-center justify-end border-l border-slate-200 px-2 font-mono text-sm font-extrabold text-slate-900 dark:border-slate-700 dark:text-slate-100">
                        {l.product ? rs(l.amount) : ''}
                      </div>
                      <div className="flex items-center justify-center">
                        {rows.length > 1 && (
                          <button type="button" onClick={() => setRows((prev) => prev.filter((r) => r.key !== l.key))} className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove line">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      {list.length > 0 && (
                        <ul className="absolute left-1.5 right-1.5 top-full z-30 mt-1 max-h-64 overflow-auto rounded-lg border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900" role="listbox">
                          {list.map((p) => (
                            <li key={p.id}>
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => pick(l.key, p)}
                                className="flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left text-sm hover:bg-amber-50 dark:hover:bg-slate-800"
                              >
                                {p.image_url ? (
                                  // eslint-disable-next-line @next/next/no-img-element -- product photo
                                  <img src={p.image_url} alt="" className="h-9 w-9 shrink-0 rounded-md border border-slate-200 object-contain" />
                                ) : null}
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-semibold text-slate-900 dark:text-slate-100">{p.name}</span>
                                  <span className="block text-[11px] text-slate-500">
                                    {p.is_imei_tracked ? `${(p.imei_records || []).length} IMEI in stock` : `${p.stock_quantity} in stock`}
                                  </span>
                                </span>
                                <span className="shrink-0 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">{rs(p.sale_price / 100)}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <button type="button" onClick={() => setRows((prev) => [...prev, blankRow()])} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-semibold text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-slate-800">
                <Plus className="h-4 w-4" /> Add another item
              </button>
              {lines.filter((l) => l.product).length > 1 && (
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Phone details for
                  <select value={detailLine?.key || ''} onChange={(e) => { setDetailsFor(e.target.value); setImeiId(''); setImeiLast4(''); }} className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs dark:border-slate-600 dark:bg-slate-900">
                    {lines.filter((l) => l.product).map((l) => (
                      <option key={l.key} value={l.key}>{l.product!.name}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {/* Phone details: 2 x 2 like the paper */}
            <div className="grid grid-cols-[minmax(0,1fr)] gap-2 md:grid-cols-2">
              <div className={`flex items-center gap-3 ${cell}`}>
                <span className="w-12 shrink-0 text-xs font-black uppercase text-slate-700 dark:text-slate-200">IMEI</span>
                {detailProduct?.is_imei_tracked ? (
                  <>
                    <input value={imeiLast4} onChange={(e) => typeLast4(e.target.value)} inputMode="numeric" placeholder="Last 4" aria-label="IMEI last 4 digits" className="paper-input !h-8 w-20 shrink-0 text-center font-mono" />
                    <select value={imeiId} onChange={(e) => { setImeiId(e.target.value); const r = availableImeis.find((x) => x.id === e.target.value); if (r) setImeiLast4(r.imei_number.slice(-4)); }} aria-label="IMEI" className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 font-mono text-sm dark:border-slate-600 dark:bg-slate-900">
                      <option value="">{shownImeis.length ? `Choose IMEI… (${shownImeis.length})` : 'No IMEI ends with these digits'}</option>
                      {shownImeis.map((r) => (
                        <option key={r.id} value={r.id}>…{r.imei_number.slice(-4)} · {r.imei_number}</option>
                      ))}
                    </select>
                  </>
                ) : (
                  <input value={imeiText} onChange={(e) => setImeiText(e.target.value.slice(0, 100))} inputMode="numeric" placeholder="15-digit IMEI" aria-label="IMEI" className="paper-input !h-8 min-w-0 flex-1 font-mono" />
                )}
              </div>
              <div className={`flex items-center gap-2.5 ${cell}`}>
                <span className="shrink-0 text-xs font-black uppercase text-slate-700 dark:text-slate-200">Colour</span>
                <button type="button" onClick={() => setColour(colour === 'Black' ? '' : 'Black')} aria-pressed={colour === 'Black'} title="Black" className={`h-6 w-6 shrink-0 rounded-full bg-slate-800 ring-offset-2 ${colour === 'Black' ? 'ring-2 ring-amber-500' : ''}`} />
                <button type="button" onClick={() => setColour(colour === 'White' ? '' : 'White')} aria-pressed={colour === 'White'} title="White" className={`h-6 w-6 shrink-0 rounded-full border-2 border-slate-400 bg-white ring-offset-2 ${colour === 'White' ? 'ring-2 ring-amber-500' : ''}`} />
                <input value={otherColour} onChange={(e) => { setOtherColour(e.target.value.slice(0, 40)); setColour(e.target.value ? 'other' : ''); }} placeholder="Other colour" aria-label="Other colour" className="paper-input !h-8 min-w-0 flex-1" />
              </div>
              <div className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1 ${cell}`}>
                {STORAGES.map((g) => (
                  <button key={g} type="button" onClick={() => setStorage(storage === g ? '' : g)} aria-pressed={storage === g} className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300">
                    {g} <span className={tick(storage === g)}>{storage === g ? '✓' : ''}</span>
                  </button>
                ))}
              </div>
              <div className={`flex items-center justify-between gap-2 ${cell}`}>
                {(['jv', 'non_pta', 'pta'] as const).map((v) => (
                  <button key={v} type="button" onClick={() => setPta(pta === v ? '' : v)} aria-pressed={pta === v} className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200">
                    {PTA_LABEL[v]} <span className={tick(pta === v)}>{pta === v ? '✓' : ''}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* ===== Right: totals + save ===== */}
          <div className="flex flex-col gap-3">
            <div className="overflow-hidden rounded-lg border-2 border-slate-900 dark:border-slate-600">
              <TotalRow label="DISCOUNT">
                <div className="flex w-full items-center gap-1.5">
                  <div className="flex shrink-0 overflow-hidden rounded-md border border-slate-300 dark:border-slate-600">
                    {(['rs', 'percent'] as const).map((m) => (
                      <button key={m} type="button" onClick={() => setDiscountMode(m)} className={`h-9 w-9 text-xs font-bold ${discountMode === m ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'}`}>
                        {m === 'rs' ? 'Rs' : '%'}
                      </button>
                    ))}
                  </div>
                  <input type="number" min={0} value={discountInput} onChange={(e) => setDiscountInput(e.target.value)} placeholder="0" aria-label="Discount" className="h-9 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 text-right font-mono text-base font-bold dark:border-slate-600 dark:bg-slate-900" />
                </div>
              </TotalRow>
              <TotalRow label="TOTAL">
                <span className="text-right">
                  {discount > 0 && <span className="block font-mono text-xs text-slate-500 line-through">{rs(subtotal)}</span>}
                  <span className="font-mono text-2xl font-black text-slate-900 dark:text-white">{rs(total)}</span>
                </span>
              </TotalRow>
              <TotalRow label="CASH PAYMENT">
                <input type="number" min={0} value={cashInput} onChange={(e) => setCashInput(e.target.value)} placeholder={String(Math.max(0, total - online))} aria-label="Cash payment" className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-right font-mono text-base font-bold dark:border-slate-600 dark:bg-slate-900" />
              </TotalRow>
              <TotalRow label="ONLINE PAYMENT">
                <div className="w-full space-y-1.5">
                  <input type="number" min={0} value={onlineInput} onChange={(e) => setOnlineInput(e.target.value)} placeholder="0" aria-label="Online payment" className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-right font-mono text-base font-bold dark:border-slate-600 dark:bg-slate-900" />
                  {online > 0 && (
                    <div className="flex gap-1">
                      {ONLINE.map((m) => (
                        <button key={m.id} type="button" onClick={() => setMethod(m.id)} className={`h-7 flex-1 rounded px-1 text-[10px] font-bold ${method === m.id ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>
                          {m.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </TotalRow>
              <TotalRow label={balance < 0 ? 'CHANGE BACK' : 'BALANCE'}>
                <span className={`font-mono text-xl font-black ${balance > 0 ? 'text-rose-600' : balance < 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{rs(Math.abs(balance))}</span>
              </TotalRow>
            </div>

            {error && (
              <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                {error}
              </p>
            )}

            <button type="submit" disabled={pending} className="inline-flex h-14 items-center justify-center gap-2 rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 px-6 text-lg font-black text-slate-950 shadow hover:from-amber-200 hover:to-amber-400 disabled:opacity-60">
              {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Printer className="h-5 w-5" />}
              Save &amp; Print <span className="font-urdu text-base font-bold">محفوظ کریں</span>
            </button>
            <button type="button" onClick={reset} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800">
              <RotateCcw className="h-4 w-4" /> Clear form
            </button>
            {shop.footerNote && (
              <p className="rounded-lg bg-slate-900 px-3 py-2 font-urdu text-xs leading-relaxed text-white/90 dark:bg-black" dir="auto">
                {shop.footerNote}
              </p>
            )}
          </div>
        </div>
      </form>

      <ReceiptModal
        open={Boolean(receipt)}
        data={receipt}
        onClose={() => {
          setReceipt(null);
          reset();
        }}
      />
    </div>
  );
}

function PaperField({ label, ur, children }: { label: string; ur: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="flex items-baseline gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
        {label}
        <span className="font-urdu text-[11px] font-normal text-slate-500">{ur}</span>
      </span>
      {children}
    </label>
  );
}

function TotalRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] border-b border-slate-300 last:border-b-0 dark:border-slate-600">
      <span className="flex items-center bg-slate-900 px-3 text-[11px] font-black tracking-wide text-white dark:bg-black">{label}</span>
      <div className="flex items-center justify-end bg-white px-3 py-2 dark:bg-slate-900">{children}</div>
    </div>
  );
}
