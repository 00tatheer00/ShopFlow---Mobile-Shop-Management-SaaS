'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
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
  const [storage, setStorage] = useState('');
  const [colour, setColour] = useState<'' | 'Black' | 'White' | 'other'>('');
  const [otherColour, setOtherColour] = useState('');
  const [pta, setPta] = useState<Pta>('');
  const [cashInput, setCashInput] = useState('');
  const [onlineInput, setOnlineInput] = useState('');
  const [method, setMethod] = useState<OnlineMethod>('easypaisa');
  const [error, setError] = useState<string | null>(null);
  const [txKey, setTxKey] = useState(newTx);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [pending, startTransition] = useTransition();
  const nameRef = useRef<HTMLInputElement>(null);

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
  const total = lines.reduce((s, l) => s + (l.product ? l.amount : 0), 0);
  const online = Math.max(0, Number(onlineInput) || 0);
  const cash = cashInput.trim() === '' ? Math.max(0, total - online) : Math.max(0, Number(cashInput) || 0);
  const balance = total - cash - online;

  const detailLine = lines.find((l) => l.key === detailsFor && l.product) || lines.find((l) => l.product);
  const detailProduct = detailLine?.product;
  const availableImeis = (detailProduct?.imei_records || []).filter((r) => r.status === 'in_stock');
  const colourValue = colour === 'other' ? otherColour.trim() : colour;

  function patchRow(key: string, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function pick(key: string, p: FormProduct) {
    patchRow(key, { productId: p.id, query: p.name, price: String(p.sale_price / 100), qty: '1' });
    setOpenRow(null);
    if (!detailsFor) setDetailsFor(key);
  }

  function matches(q: string) {
    const t = q.trim().toLowerCase();
    return products
      .filter((p) => (p.is_imei_tracked ? (p.imei_records || []).length > 0 : p.stock_quantity > 0))
      .filter((p) => !t || `${p.name} ${p.model || ''}`.toLowerCase().includes(t) || (p.imei_records || []).some((r) => r.imei_number.includes(t)))
      .slice(0, 8);
  }

  function reset() {
    setCustomerName('');
    setCustomerPhone('');
    setRows([blankRow()]);
    setDetailsFor('');
    setImeiText('');
    setImeiId('');
    setStorage('');
    setColour('');
    setOtherColour('');
    setPta('');
    setCashInput('');
    setOnlineInput('');
    setError(null);
    setTxKey(newTx());
    setTimeout(() => nameRef.current?.focus(), 50);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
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
      return setError('Choose the IMEI of this phone below. (IMEI چنیں)');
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
        subtotal: Math.round(total * 100),
        discount: 0,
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

  const box = 'flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition';
  const tick = (on: boolean) => `${box} ${on ? 'border-amber-500 bg-amber-500 text-white' : 'border-slate-400 bg-white dark:bg-slate-900'}`;

  return (
    <div className="mx-auto max-w-5xl">
      <form onSubmit={submit} onChange={() => error && setError(null)} className="overflow-hidden rounded-3xl border border-slate-300 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        {/* ===== Header band (like the printed pad) ===== */}
        <div className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-slate-900 to-black px-5 py-5 text-white sm:px-7">
          <div aria-hidden className="pointer-events-none absolute -right-10 top-0 h-full w-56 skew-x-[-25deg] bg-gradient-to-b from-amber-400/40 to-amber-600/10" />
          <div aria-hidden className="pointer-events-none absolute -right-24 top-0 h-full w-24 skew-x-[-25deg] bg-amber-400/30" />
          <div className="relative flex items-center gap-4">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/10 ring-2 ring-amber-400/60 sm:h-20 sm:w-20">
              {shop.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- shop logo from Supabase Storage
                <img src={shop.logoUrl} alt="" className="h-full w-full bg-white object-contain" />
              ) : (
                <Store className="h-8 w-8 text-amber-300" />
              )}
            </span>
            <div className="min-w-0">
              <h1 className="truncate bg-gradient-to-b from-amber-200 to-amber-500 bg-clip-text text-2xl font-black uppercase tracking-wide text-transparent sm:text-4xl">
                {shop.name}
              </h1>
              {shop.headerNote && <p className="mt-0.5 text-sm font-bold uppercase tracking-wide text-white/90">{shop.headerNote}</p>}
            </div>
          </div>
        </div>

        {/* Address + phones */}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800/60 sm:px-7">
          {shop.address && (
            <p className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
              <MapPin className="h-4 w-4 text-amber-600" /> {shop.address}
            </p>
          )}
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 font-bold text-slate-800 dark:text-slate-100">
            {[shop.phone, ...(shop.phones || '').split(',')].map((x) => x?.trim()).filter(Boolean).map((x) => (
              <span key={x} className="inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5 text-emerald-600" /> {x}
              </span>
            ))}
          </p>
        </div>

        {/* Customer + invoice */}
        <div className="grid gap-4 px-5 pt-5 sm:grid-cols-[1fr_auto] sm:px-7">
          <div className="space-y-3">
            <PaperField label="Customer Name:" ur="گاہک کا نام">
              <input ref={nameRef} value={customerName} onChange={(e) => setCustomerName(e.target.value)} maxLength={100} placeholder="Walk-in customer" className="paper-input" autoFocus />
            </PaperField>
            <PaperField label="Customer Mobile No:" ur="موبائل نمبر">
              <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} inputMode="tel" maxLength={16} placeholder="03XX-XXXXXXX" className="paper-input font-mono" />
            </PaperField>
          </div>
          <div className="space-y-2 sm:w-60">
            <div className="rounded-l-full rounded-r-md bg-slate-900 py-1.5 text-center text-xl font-black tracking-[0.2em] text-white dark:bg-black">INVOICE</div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Invoice No.</span>
              <span className="rounded-md border-2 border-slate-400 px-3 py-0.5 font-mono font-bold text-rose-600">Auto</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Date</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{today}</span>
            </div>
          </div>
        </div>

        {/* Items table */}
        <div className="px-5 pt-5 sm:px-7">
          <div className="relative overflow-visible rounded-xl border-2 border-slate-900 dark:border-slate-600">
            <div className="grid grid-cols-[minmax(0,1fr)_64px_96px_104px_36px] rounded-t-[10px] bg-slate-900 text-[11px] font-bold uppercase tracking-wider text-white sm:grid-cols-[minmax(0,1fr)_88px_120px_130px_40px] sm:text-xs">
              <span className="px-3 py-2">Description</span>
              <span className="border-l border-white/20 px-2 py-2 text-center">Qty</span>
              <span className="border-l border-white/20 px-2 py-2 text-right">Price</span>
              <span className="border-l border-white/20 px-2 py-2 text-right">Amount</span>
              <span />
            </div>
            <div className="relative min-h-[150px]">
              {shop.logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element -- faint watermark like the paper pad
                <img src={shop.logoUrl} alt="" aria-hidden className="pointer-events-none absolute inset-0 m-auto h-28 w-28 object-contain opacity-[0.06]" />
              )}
              {lines.map((l) => {
                const list = openRow === l.key ? matches(l.query) : [];
                return (
                  <div key={l.key} className="relative grid grid-cols-[minmax(0,1fr)_64px_96px_104px_36px] border-b border-slate-200 last:border-b-0 dark:border-slate-700 sm:grid-cols-[minmax(0,1fr)_88px_120px_130px_40px]">
                    <div className="relative px-2 py-1.5">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          value={l.query}
                          onChange={(e) => patchRow(l.key, { query: e.target.value, productId: '' })}
                          onFocus={() => setOpenRow(l.key)}
                          onBlur={() => setTimeout(() => setOpenRow((k) => (k === l.key ? null : k)), 150)}
                          placeholder="Type item name or IMEI…"
                          aria-label="Item"
                          className={`h-10 w-full rounded-lg border bg-white/80 pl-7 pr-2 text-sm font-semibold outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 dark:bg-slate-900/80 ${
                            l.query && !l.product ? 'border-rose-400' : 'border-transparent'
                          }`}
                        />
                      </div>
                      {list.length > 0 && (
                        <ul className="absolute left-2 right-2 top-full z-30 mt-1 max-h-64 overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900" role="listbox">
                          {list.map((p) => (
                            <li key={p.id}>
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => pick(l.key, p)}
                                className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-amber-50 dark:hover:bg-slate-800"
                              >
                                <span className="min-w-0">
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
                    <div className="border-l border-slate-200 px-1.5 py-1.5 dark:border-slate-700">
                      <input
                        type="number"
                        min={1}
                        value={l.product?.is_imei_tracked ? '1' : l.qty}
                        disabled={l.product?.is_imei_tracked}
                        onChange={(e) => patchRow(l.key, { qty: e.target.value })}
                        aria-label="Quantity"
                        className="h-10 w-full rounded-lg border border-transparent bg-transparent text-center font-mono text-sm font-bold outline-none focus:border-amber-500 disabled:opacity-60"
                      />
                    </div>
                    <div className="border-l border-slate-200 px-1.5 py-1.5 dark:border-slate-700">
                      <input
                        type="number"
                        min={0}
                        value={l.price}
                        onChange={(e) => patchRow(l.key, { price: e.target.value })}
                        aria-label="Price"
                        className="h-10 w-full rounded-lg border border-transparent bg-transparent text-right font-mono text-sm font-bold outline-none focus:border-amber-500"
                      />
                    </div>
                    <div className="flex items-center justify-end border-l border-slate-200 px-2 font-mono text-sm font-extrabold text-slate-900 dark:border-slate-700 dark:text-slate-100">
                      {l.product ? rs(l.amount) : ''}
                    </div>
                    <div className="flex items-center justify-center">
                      {rows.length > 1 && (
                        <button type="button" onClick={() => setRows((prev) => prev.filter((r) => r.key !== l.key))} className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove line">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <button type="button" onClick={() => setRows((prev) => [...prev, blankRow()])} className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-semibold text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-slate-800">
            <Plus className="h-4 w-4" /> Add another item
          </button>
        </div>

        {/* Phone details + totals */}
        <div className="grid gap-5 px-5 pb-5 pt-3 sm:px-7 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-2.5">
            {lines.filter((l) => l.product).length > 1 && (
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Details for
                <select value={detailLine?.key || ''} onChange={(e) => { setDetailsFor(e.target.value); setImeiId(''); }} className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-600 dark:bg-slate-900">
                  {lines.filter((l) => l.product).map((l) => (
                    <option key={l.key} value={l.key}>{l.product!.name}</option>
                  ))}
                </select>
              </label>
            )}
            <div className="flex items-center gap-3 rounded-xl border-2 border-slate-300 px-3 py-2 dark:border-slate-600">
              <span className="w-14 shrink-0 text-xs font-black uppercase text-slate-700 dark:text-slate-200">IMEI</span>
              {detailProduct?.is_imei_tracked ? (
                <select value={imeiId} onChange={(e) => setImeiId(e.target.value)} aria-label="IMEI" className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 font-mono text-sm dark:border-slate-600 dark:bg-slate-900">
                  <option value="">Choose IMEI…</option>
                  {availableImeis.map((r) => (
                    <option key={r.id} value={r.id}>{r.imei_number}</option>
                  ))}
                </select>
              ) : (
                <input value={imeiText} onChange={(e) => setImeiText(e.target.value.slice(0, 100))} inputMode="numeric" placeholder="15-digit IMEI" aria-label="IMEI" className="paper-input min-w-0 flex-1 font-mono" />
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-slate-300 px-3 py-2 dark:border-slate-600">
              {STORAGES.map((g) => (
                <button key={g} type="button" onClick={() => setStorage(storage === g ? '' : g)} aria-pressed={storage === g} className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 dark:text-slate-300">
                  {g} <span className={tick(storage === g)}>{storage === g ? '✓' : ''}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-slate-300 px-3 py-2 dark:border-slate-600">
              <span className="text-xs font-black uppercase text-slate-700 dark:text-slate-200">Phone colour</span>
              <button type="button" onClick={() => setColour(colour === 'Black' ? '' : 'Black')} aria-pressed={colour === 'Black'} title="Black" className={`h-6 w-6 rounded-full bg-slate-800 ring-offset-2 ${colour === 'Black' ? 'ring-2 ring-amber-500' : ''}`} />
              <button type="button" onClick={() => setColour(colour === 'White' ? '' : 'White')} aria-pressed={colour === 'White'} title="White" className={`h-6 w-6 rounded-full border-2 border-slate-400 bg-white ring-offset-2 ${colour === 'White' ? 'ring-2 ring-amber-500' : ''}`} />
              <button type="button" onClick={() => setColour(colour === 'other' ? '' : 'other')} aria-pressed={colour === 'other'} className="text-xs font-black uppercase text-slate-700 dark:text-slate-200">
                Other
              </button>
              <input value={otherColour} onChange={(e) => { setOtherColour(e.target.value.slice(0, 40)); setColour('other'); }} placeholder="e.g. Natural Titanium" aria-label="Other colour" className="paper-input min-w-[120px] flex-1" />
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-slate-300 px-3 py-2 dark:border-slate-600">
              {(['jv', 'non_pta', 'pta'] as const).map((v) => (
                <button key={v} type="button" onClick={() => setPta(pta === v ? '' : v)} aria-pressed={pta === v} className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200">
                  {PTA_LABEL[v]} <span className={tick(pta === v)}>{pta === v ? '✓' : ''}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Totals box */}
          <div className="self-start overflow-hidden rounded-xl border-2 border-slate-900 dark:border-slate-600">
            <TotalRow label="TOTAL">
              <span className="font-mono text-xl font-black text-slate-900 dark:text-white">{rs(total)}</span>
            </TotalRow>
            <TotalRow label="CASH PAYMENT">
              <input type="number" min={0} value={cashInput} onChange={(e) => setCashInput(e.target.value)} placeholder={String(Math.max(0, total - online))} aria-label="Cash payment" className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-right font-mono text-base font-bold dark:border-slate-600 dark:bg-slate-900" />
            </TotalRow>
            <TotalRow label="ONLINE PAYMENT">
              <div className="space-y-1.5">
                <input type="number" min={0} value={onlineInput} onChange={(e) => setOnlineInput(e.target.value)} placeholder="0" aria-label="Online payment" className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-right font-mono text-base font-bold dark:border-slate-600 dark:bg-slate-900" />
                {online > 0 && (
                  <div className="flex gap-1">
                    {ONLINE.map((m) => (
                      <button key={m.id} type="button" onClick={() => setMethod(m.id)} className={`h-7 flex-1 rounded-md px-1 text-[10px] font-bold ${method === m.id ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </TotalRow>
            <TotalRow label={balance < 0 ? 'CHANGE BACK' : 'BALANCE'}>
              <span className={`font-mono text-lg font-black ${balance > 0 ? 'text-rose-600' : balance < 0 ? 'text-amber-600' : 'text-emerald-600'}`}>{rs(Math.abs(balance))}</span>
            </TotalRow>
          </div>
        </div>

        {error && (
          <p role="alert" className="mx-5 mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300 sm:mx-7">
            {error}
          </p>
        )}

        {/* Footer band + actions */}
        <div className="bg-gradient-to-r from-black via-slate-900 to-black px-5 py-4 text-white sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="bg-gradient-to-b from-amber-200 to-amber-500 bg-clip-text text-2xl font-black text-transparent">Thank You!</p>
              <p className="text-xs font-bold uppercase tracking-wider text-white/80">For your trust</p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={reset} className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/25 px-4 text-sm font-semibold text-white hover:bg-white/10">
                <RotateCcw className="h-4 w-4" /> Clear
              </button>
              <button type="submit" disabled={pending} className="inline-flex h-12 items-center gap-2 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 px-6 text-base font-black text-slate-950 shadow-lg hover:from-amber-200 hover:to-amber-400 disabled:opacity-60">
                {pending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Printer className="h-5 w-5" />}
                Save &amp; Print <span className="font-urdu text-sm font-bold">محفوظ کریں</span>
              </button>
            </div>
          </div>
          {shop.footerNote && (
            <p className="mt-3 border-t border-white/15 pt-2 font-urdu text-sm leading-relaxed text-white/90" dir="auto">
              {shop.footerNote}
            </p>
          )}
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
    <label className="flex items-end gap-3">
      <span className="w-40 shrink-0 whitespace-nowrap pb-1.5 text-sm font-bold text-slate-700 dark:text-slate-200 sm:w-44">
        {label}
        <span className="block font-urdu text-[11px] font-normal text-slate-500">{ur}</span>
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}

function TotalRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[132px_1fr] border-b border-slate-300 last:border-b-0 dark:border-slate-600">
      <span className="flex items-center bg-slate-900 px-3 text-xs font-black tracking-wide text-white dark:bg-black">{label}</span>
      <div className="flex items-center justify-end bg-white px-3 py-2 dark:bg-slate-900">{children}</div>
    </div>
  );
}
