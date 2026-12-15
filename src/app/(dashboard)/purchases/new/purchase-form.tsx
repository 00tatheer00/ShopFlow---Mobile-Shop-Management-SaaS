'use client';

import { useErrorToast } from '@/hooks/use-error-toast';
import { toast } from 'sonner';
import { InfoTooltip } from '@/components/dashboard/info-tooltip';
import { PageHeader } from '@/components/ui/kit';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Trash2,
  Smartphone,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  X,
  PackagePlus,
} from 'lucide-react';
import type { Product, Supplier } from '@/lib/types';
import { formatPKR, toRupees } from '@/lib/types';
import { createPurchase } from '../actions';
import { createSupplier } from '../../suppliers/actions';
import { parseImeiText } from '@/lib/validations';

interface PurchaseFormProps {
  suppliers: Supplier[];
  products: Product[];
}

interface PurchaseItemInput {
  productId: string;
  quantity: number;
  unitPrice: number; // in rupees
  imeiText: string; // newline or comma separated
}

export function PurchaseForm({ suppliers: initialSuppliers, products }: PurchaseFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [supplierId, setSupplierId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<PurchaseItemInput[]>([
    { productId: products[0]?.id || '', quantity: 1, unitPrice: toRupees(products[0]?.purchase_price || 0), imeiText: '' },
  ]);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useErrorToast(errorMessage);

  // Quick add supplier
  const [isAddSupplierOpen, setIsAddSupplierOpen] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>(initialSuppliers);

  function addItem() {
    if (products.length === 0) return;
    setItems((prev) => [
      ...prev,
      {
        productId: products[0].id,
        quantity: 1,
        unitPrice: toRupees(products[0].purchase_price || 0),
        imeiText: '',
      },
    ]);
  }

  function removeItem(index: number) {
    if (items.length <= 1) {
      toast.error('A purchase must have at least one product item.');
      return;
    }
    setItems((prev) => prev.filter((_, i) => i !== index));
  }

  function updateItem(index: number, patch: Partial<PurchaseItemInput>) {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;
        const updated = { ...item, ...patch };

        // If product changed, update default unitPrice
        if (patch.productId && patch.productId !== item.productId) {
          const selectedProd = products.find((p) => p.id === patch.productId);
          if (selectedProd) {
            updated.unitPrice = toRupees(selectedProd.purchase_price || 0);
          }
        }
        return updated;
      })
    );
  }

  // Calculate total purchase cost
  const totalCost = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supplierId) {
      setErrorMessage('Supplier chunein (Please select a supplier).');
      return;
    }
    const noCost = items.find((it) => !(Number(it.unitPrice) > 0));
    if (noCost) {
      const name = products.find((p) => p.id === noCost.productId)?.name || 'item';
      setErrorMessage(`"${name}" ki unit cost likhein. Cost ke baghair munafa ghalat dikhega.`);
      return;
    }

    // Validate IMEIs for tracked products
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const prod = products.find((p) => p.id === item.productId);
      if (prod?.is_imei_tracked) {
        const parsed = parseImeiText(item.imeiText.split('\n').slice(0, item.quantity).join('\n'));

        if (parsed.duplicates.length > 0) {
          setErrorMessage(
            `Duplicate IMEI(s) detected for "${prod.name}": ${parsed.duplicates.join(', ')}`
          );
          return;
        }

        if (parsed.invalid.length > 0) {
          setErrorMessage(
            `Invalid IMEI(s) for "${prod.name}": ${parsed.invalid.join(', ')}. Each must be exactly 15 numeric digits.`
          );
          return;
        }

        if (parsed.valid.length !== item.quantity) {
          setErrorMessage(
            `Product "${prod.name}" requires exactly ${item.quantity} valid 15-digit IMEI(s). You entered ${parsed.valid.length}.`
          );
          return;
        }
      }
    }

    setErrorMessage(null);

    const payload = {
      supplier_id: supplierId,
      purchase_date: purchaseDate,
      notes: notes || undefined,
      items: items.map((item) => {
        const prod = products.find((p) => p.id === item.productId);
        const imeis = prod?.is_imei_tracked ? parseImeiText(item.imeiText.split('\n').slice(0, item.quantity).join('\n')).valid : [];

        return {
          product_id: item.productId,
          quantity: item.quantity,
          unit_price: item.unitPrice,
          imei_numbers: imeis,
        };
      }),
    };

    startTransition(async () => {
      const res = await createPurchase(payload);
      if (res.error) {
        setErrorMessage(res.error);
      } else {
        toast.success('Stock In saved', { description: 'نیا مال اسٹاک میں آ گیا' });
        router.push('/purchases');
      }
    });
  }

  async function handleQuickAddSupplier(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await createSupplier(formData);
      if (res.error) {
        toast.error(res.error);
      } else {
        if (res.supplier) {
          setSuppliers((prev) => [...prev, res.supplier as Supplier]);
          setSupplierId(res.supplier.id);
        }
        setIsAddSupplierOpen(false);
        toast.success('Supplier added', { description: 'سپلائر شامل ہو گیا' });
        router.refresh();
      }
    });
  }

  return (
    <div className="max-w-4xl space-y-6">
      {/* Top Header */}
      <PageHeader
        title="Stock In (New Purchase)"
        ur="مال آیا"
        icon={PackagePlus}
        tone="cyan"
        backHref="/purchases"
        description={<>New stock from a supplier. Phones need their IMEI.</>}
      />

      {errorMessage && (
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 p-4 text-sm font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Supplier & Purchase Date Card */}
        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          <h2 className="text-sm font-bold text-foreground">Purchase Details</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-foreground">
                  Supplier <span className="text-rose-500">*</span> <InfoTooltip title="Supplier" urduText="جس ڈیلر یا دکان سے آپ نے یہ مال خریدا۔ نیا ہو تو + New Supplier دبائیں۔" />
                </label>
                <button
                  type="button"
                  onClick={() => setIsAddSupplierOpen(true)}
                  className="text-xs text-primary font-semibold hover:underline"
                >
                  + New Supplier
                </button>
              </div>

              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                required
                className="field"
              >
                <option value="">-- Select Vendor / Supplier --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.company ? `(${s.company})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-foreground mb-1">
                Purchase Date <span className="text-rose-500">*</span> <InfoTooltip title="Purchase Date" urduText="جس دن مال دکان پر آیا۔" />
              </label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                required
                className="field"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Notes / Delivery Bilty Reference <InfoTooltip title="Notes" urduText="کوئی بات یاد رکھنے کے لیے، جیسے بلٹی نمبر یا ڈیلر کا بل نمبر۔ ضروری نہیں۔" />
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Shipment from Hall Road, Bilty # 98452"
              className="field"
            />
          </div>
        </div>

        {/* Product Items Card */}
        <div className="rounded-xl border border-border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">Products Received</h2>
            <button
              type="button"
              onClick={addItem}
              className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
            >
              <Plus className="h-4 w-4" /> Add Another Product
            </button>
          </div>

          <div className="space-y-4">
            {items.map((item, idx) => {
              const selectedProd = products.find((p) => p.id === item.productId);
              const isImei = selectedProd?.is_imei_tracked;

              return (
                <div
                  key={idx}
                  className="rounded-lg border border-border bg-muted/20 p-4 space-y-3 text-xs"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-end">
                    <div className="sm:col-span-5">
                      <label className="mb-1 flex items-center gap-1 font-semibold">Product <InfoTooltip title="Product" urduText="کون سی چیز آئی ہے۔ لسٹ میں نہ ہو تو پہلے Add Product سے بنائیں۔" /></label>
                      <select
                        value={item.productId}
                        onChange={(e) => updateItem(idx, { productId: e.target.value })}
                        className="field"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} {p.model ? `(${p.model})` : ''} {p.is_imei_tracked ? '[IMEI]' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 flex items-center gap-1 font-semibold">Quantity <InfoTooltip title="Quantity" urduText="کتنے پیس آئے۔ فون ہو تو ہر فون کا IMEI نیچے الگ خانے میں لکھیں۔" /></label>
                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) =>
                          updateItem(idx, { quantity: Math.max(1, Number(e.target.value)) })
                        }
                        className="field"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 flex items-center gap-1 font-semibold">Unit Cost (PKR) <InfoTooltip title="Unit Cost" urduText="ایک پیس کی خرید قیمت، یعنی ڈیلر کو ایک چیز کے کتنے پیسے دیے۔ منافع اسی سے نکلتا ہے۔" /></label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={item.unitPrice}
                        onChange={(e) =>
                          updateItem(idx, { unitPrice: Math.max(0, Number(e.target.value)) })
                        }
                        className="field"
                      />
                    </div>

                    <div className="sm:col-span-2 text-right">
                      <label className="mb-1 flex items-center gap-1 font-semibold">Total <InfoTooltip title="Total" urduText="تعداد × ایک پیس کی قیمت۔ یہ خود بنتا ہے۔" /></label>
                      <div className="p-2 font-bold text-foreground">
                        {formatPKR(item.quantity * item.unitPrice * 100)}
                      </div>
                    </div>

                    <div className="sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        className="rounded p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        title="Remove Item"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* IMEI inputs if tracked */}
                  {isImei && (() => {
                    const parsed = parseImeiText(item.imeiText.split('\n').slice(0, item.quantity).join('\n'));
                    const isCountMatch =
                      parsed.valid.length === item.quantity &&
                      parsed.duplicates.length === 0 &&
                      parsed.invalid.length === 0;

                    return (
                      <div className="mt-2 rounded-lg border border-primary/20 bg-primary/5 p-3.5 space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs font-semibold text-primary">
                          <span className="flex items-center gap-1.5">
                            <Smartphone className="h-4 w-4" />
                            {item.quantity} phone ke IMEI likhein: {selectedProd?.name}
                          </span>
                          <span className="text-[11px] text-muted-foreground font-normal">
                            Har phone ka alag box · scanner ya copy-paste bhi chalega
                          </span>
                        </div>
<div className="grid gap-2 sm:grid-cols-2">
                          {Array.from({ length: Math.min(Math.max(item.quantity, 0), 200) }, (_, i) => {
                            const slots = item.imeiText.split('\n');
                            const v = slots[i] || '';
                            const setSlot = (value: string) => {
                              const next = Array.from({ length: Math.max(item.quantity, slots.length) }, (_, k) => slots[k] || '');
                              const parts = value.split(/[\s,]+/).filter(Boolean);
                              if (parts.length > 1) next.splice(i, parts.length, ...parts.map((p) => p.replace(/\D/g, '').slice(0, 15)));
                              else next[i] = value.replace(/\D/g, '').slice(0, 15);
                              updateItem(idx, { imeiText: next.join('\n'), ...(parts.length > 1 && i + parts.length > item.quantity ? { quantity: i + parts.length } : {}) });
                            };
                            const bad = v !== '' && v.length !== 15;
                            return (
                              <div key={i} className="flex items-center gap-2">
                                <span className="w-14 shrink-0 text-xs font-bold text-muted-foreground">Phone {i + 1}</span>
                                <input
                                  value={v}
                                  onChange={(e) => setSlot(e.target.value)}
                                  onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/[\s,]/.test(t.trim())) { e.preventDefault(); setSlot(t); } }}
                                  inputMode="numeric"
                                  placeholder="15 digit IMEI"
                                  className={`field h-10 min-h-10 min-w-0 flex-1 font-mono text-sm ${bad ? 'border-rose-500' : ''}`}
                                />
                                <span className={`w-10 shrink-0 text-right font-mono text-[11px] ${v.length === 15 ? 'text-emerald-600' : 'text-muted-foreground'}`}>{v.length}/15</span>
                              </div>
                            );
                          })}
                        </div>

                        {/* Live IMEI Feedback Summary Bar */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <div
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              isCountMatch
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {isCountMatch ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <AlertTriangle className="h-3 w-3" />
                            )}
                            {parsed.valid.length} of {item.quantity} valid IMEIs
                          </div>

                          <span className="text-[11px] text-muted-foreground">
                            Total entered: <strong>{parsed.total}</strong>
                          </span>

                          {parsed.duplicates.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                              {parsed.duplicates.length} duplicate(s)
                            </span>
                          )}

                          {parsed.invalid.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                              {parsed.invalid.length} invalid format (not 15 digits)
                            </span>
                          )}

                          {parsed.valid.length > 0 && parsed.validLuhnCount === parsed.valid.length && (
                            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                              (all IMEIs look correct)
                            </span>
                          )}
                        </div>

                        {/* Error details if any */}
                        {parsed.duplicates.length > 0 && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                            Duplicate IMEI: {parsed.duplicates.join(', ')}
                          </p>
                        )}
                        {parsed.invalid.length > 0 && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                            Invalid (must be 15 digits): {parsed.invalid.join(', ')}
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        </div>

        {/* Total & Submit Button */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-border bg-card p-5">
          <div>
            <span className="text-xs text-muted-foreground uppercase font-semibold">
              Total Purchase Cost
            </span>
            <div className="text-2xl font-extrabold text-foreground">
              {formatPKR(totalCost * 100)}
            </div>
          </div>

          <div className="flex gap-3">
            <Link
              href="/purchases"
              className="rounded-lg border border-border px-4 py-2.5 text-sm font-semibold hover:bg-muted"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={isPending || items.length === 0}
              className="rounded-lg bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground shadow hover:bg-primary/90 disabled:opacity-50"
            >
              {isPending ? 'Saving...' : 'Record Purchase'}
            </button>
          </div>
        </div>
      </form>

      {/* Quick Add Supplier Modal */}
      {isAddSupplierOpen && (
        <div className="sheet-backdrop">
          <div className="sheet sm:max-w-sm p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="font-bold text-sm text-foreground">Add New Supplier</h3>
              <button onClick={() => setIsAddSupplierOpen(false)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>

            <form onSubmit={handleQuickAddSupplier} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Supplier Name *</label>
                <input
                  type="text"
                  name="name"
                  required
                  autoFocus
                  placeholder="e.g. Tariq Mehmood"
                  className="field"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Company</label>
                <input
                  type="text"
                  name="company"
                  placeholder="e.g. Star Mobile Traders"
                  className="field"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Phone Number</label>
                <input
                  type="text"
                  name="phone"
                  placeholder="e.g. 03001234567"
                  className="field"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddSupplierOpen(false)}
                  className="rounded border border-border px-3 py-1.5 hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded bg-primary px-3 py-1.5 font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  {isPending ? 'Saving...' : 'Add Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
