'use client';

import { useErrorToast } from '@/hooks/use-error-toast';
import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Smartphone,
  AlertCircle,
  Plus,
  Minus,
  X,
  Loader2,
  PackagePlus,
  ImagePlus,
  Trash2,
  Headphones,
} from 'lucide-react';
import { validateImeiString } from '@/lib/validations';
import type { Product, ProductCategory, Brand } from '@/lib/types';
import { toRupees } from '@/lib/types';
import { createProduct, updateProduct, createCategory, createBrand, uploadProductImage } from '../actions';
import { toast } from 'sonner';
import { InfoTooltip } from '@/components/dashboard/info-tooltip';

interface ProductFormProps {
  categories: ProductCategory[];
  brands: Brand[];
  initialProduct?: Product;
}

export function ProductForm({
  categories: initialCategories,
  brands: initialBrands,
  initialProduct,
}: ProductFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  useErrorToast(errorMessage);
  const [isImeiTracked, setIsImeiTracked] = useState(initialProduct?.is_imei_tracked ?? true);

  // Dynamic lists and selected values
  const [localCategories, setLocalCategories] = useState<ProductCategory[]>(initialCategories);
  const [localBrands, setLocalBrands] = useState<Brand[]>(initialBrands);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(initialProduct?.category_id || '');
  const [selectedBrandId, setSelectedBrandId] = useState<string>(initialProduct?.brand_id || '');

  // Quick Add Modals
  const [isAddCategoryOpen, setIsAddCategoryOpen] = useState(false);
  const [categoryName, setCategoryName] = useState('');
  const [categoryDesc, setCategoryDesc] = useState('');
  const [categoryPending, setCategoryPending] = useState(false);

  const [isAddBrandOpen, setIsAddBrandOpen] = useState(false);
  const [brandName, setBrandName] = useState('');
  const [brandPending, setBrandPending] = useState(false);

  const isEdit = Boolean(initialProduct);

  // Photo + phone details
  const [imageUrl, setImageUrl] = useState(initialProduct?.image_url || '');
  const [uploading, setUploading] = useState(false);
  const [condition, setCondition] = useState<string>(initialProduct?.condition || 'new');
  const [storage, setStorage] = useState(initialProduct?.storage || '');
  const [ram, setRam] = useState(initialProduct?.ram || '');
  const initColour = initialProduct?.color || '';
  const [colour, setColour] = useState(initColour);
  const [pta, setPta] = useState<string>(initialProduct?.pta_status || '');
  const [warranty, setWarranty] = useState(initialProduct?.warranty || '');
  const [salePrice, setSalePrice] = useState(initialProduct ? String(toRupees(initialProduct.sale_price)) : '');
  const [costPrice, setCostPrice] = useState(initialProduct ? String(toRupees(initialProduct.purchase_price)) : '');
  // One IMEI box per phone. "Stock" = how many boxes. New phone starts with 1.
  const [imeiSlots, setImeiSlots] = useState<string[]>(() => (isEdit ? [] : ['']));
  const [qtyStock, setQtyStock] = useState<string>(initialProduct?.stock_quantity ? String(initialProduct.stock_quantity) : '');
  const imeiBoxRef = useRef<HTMLDivElement>(null);
  const stockBoxRef = useRef<HTMLDivElement>(null);
  const imeiList = Array.from(new Set(imeiSlots.flatMap((x) => x.split(/[\s,]+/)).map((x) => x.trim()).filter(Boolean)));
  const missingImei = imeiSlots.filter((x) => !x.trim()).length;
  function setPhoneCount(n: number) {
    const count = Math.max(isEdit ? 0 : 1, Math.min(100, n));
    setImeiSlots((old) => (count > old.length ? [...old, ...Array(count - old.length).fill('')] : old.slice(0, count)));
  }
  function setSlot(i: number, value: string) {
    // Pasting many IMEIs into one box spreads them into new boxes.
    const parts = value.split(/[\s,]+/).filter(Boolean);
    setImeiSlots((old) => {
      const next = [...old];
      if (parts.length > 1) next.splice(i, 1, ...parts);
      else next[i] = value.replace(/\D/g, '').slice(0, 15);
      return next;
    });
  }
  function focusImei() {
    const box = imeiBoxRef.current?.querySelector<HTMLInputElement>('input[data-empty="1"]') ?? imeiBoxRef.current?.querySelector<HTMLInputElement>('input');
    box?.focus();
    imeiBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  const badImeis = imeiList.filter((x) => !validateImeiString(x).isValidFormat);
  const sale = Number(salePrice) || 0;
  const cost = Number(costPrice) || 0;
  const profit = sale - cost;

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast.error('Please choose a picture.');
    setUploading(true);
    try {
      const small = await shrinkPhoto(file);
      const fd = new FormData();
      fd.append('image', small, 'photo.webp');
      const res = await uploadProductImage(fd);
      if (res.error) toast.error(res.error);
      else setImageUrl(res.url!);
    } catch {
      toast.error('Could not read this picture.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    const formData = new FormData(e.currentTarget);
    formData.set('is_imei_tracked', String(isImeiTracked));
    formData.set('category_id', selectedCategoryId);
    formData.set('brand_id', selectedBrandId);
    formData.set('image_url', imageUrl);
    formData.set('condition', condition);
    formData.set('storage', storage);
    formData.set('ram', isImeiTracked ? ram : '');
    formData.set('color', colour);
    formData.set('pta_status', isImeiTracked ? pta : '');
    formData.set('warranty', warranty);
    formData.set('imei_numbers', imeiList.join('\n'));
    if (isImeiTracked && badImeis.length) {
      setErrorMessage(`IMEI "${badImeis[0]}" is not valid. Each IMEI must be 15 digits.`);
      focusImei();
      return;
    }
    if (isImeiTracked && !isEdit && imeiList.length === 0) {
      setErrorMessage('Phone ka IMEI likhein. IMEI ke baghair phone stock mein nahi aata (Out of Stock dikhega). Har phone ka 15 digit IMEI neeche box mein likhein.');
      focusImei();
      return;
    }
    if (!isImeiTracked && !isEdit && !(Number(qtyStock) > 0)) {
      setErrorMessage('Stock likhein: ye cheez kitni hai? + button dabayein (kam az kam 1).');
      stockBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (isImeiTracked && missingImei > 0) {
      setErrorMessage(`Stock ${imeiSlots.length} phone likha hai, lekin ${missingImei} phone ka IMEI khali hai. Har phone ka IMEI likhein, ya Stock kam karein.`);
      focusImei();
      return;
    }

    startTransition(async () => {
      const res = isEdit && initialProduct
        ? await updateProduct(initialProduct.id, formData)
        : await createProduct(formData);

      if (res?.error) {
        setErrorMessage(res.error);
      } else {
        const name = String(formData.get('name') || 'Product');
        const added = isImeiTracked ? imeiList.length : Number(formData.get('stock_quantity')) || 0;
        const nowInStock = isImeiTracked ? (initialProduct?.stock_quantity ?? 0) + added : isEdit ? initialProduct?.stock_quantity ?? 0 : added;
        if (nowInStock <= 0) {
          toast.warning(`"${name}" saved, lekin stock 0 hai (Out of Stock).`, {
            description: isImeiTracked ? 'Bechne ke liye phone ke IMEI add karein (Edit ya Stock In se).' : 'Bechne ke liye stock daalein (Stock In se).',
            duration: 9000,
          });
        } else if (isImeiTracked && added > 0) {
          toast.success(`"${name}" saved · ${added} phone${added === 1 ? '' : 's'} stock mein add ho gaye.`);
        } else {
          toast.success(`"${name}" saved.`);
        }
        router.push('/products');
        router.refresh();
      }
    });
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!categoryName.trim()) {
      toast.error('Category name is required.');
      return;
    }

    setCategoryPending(true);
    const formData = new FormData();
    formData.append('name', categoryName.trim());
    if (categoryDesc.trim()) {
      formData.append('description', categoryDesc.trim());
    }

    const res = await createCategory(formData);
    setCategoryPending(false);

    if (res?.error) {
      toast.error(res.error);
    } else if (res?.category) {
      toast.success(`Category "${res.category.name}" added.`);
      setLocalCategories((prev) =>
        [...prev, res.category as ProductCategory].sort((a, b) => a.name.localeCompare(b.name))
      );
      setSelectedCategoryId(res.category.id);
      setCategoryName('');
      setCategoryDesc('');
      setIsAddCategoryOpen(false);
    }
  }

  async function handleCreateBrand(e: React.FormEvent) {
    e.preventDefault();
    if (!brandName.trim()) {
      toast.error('Brand name is required.');
      return;
    }

    setBrandPending(true);
    const formData = new FormData();
    formData.append('name', brandName.trim());

    const res = await createBrand(formData);
    setBrandPending(false);

    if (res?.error) {
      toast.error(res.error);
    } else if (res?.brand) {
      toast.success(`Brand "${res.brand.name}" added.`);
      setLocalBrands((prev) =>
        [...prev, res.brand as Brand].sort((a, b) => a.name.localeCompare(b.name))
      );
      setSelectedBrandId(res.brand.id);
      setBrandName('');
      setIsAddBrandOpen(false);
    }
  }

  const chip = (on: boolean) =>
    `h-9 rounded-md border px-3 text-sm font-semibold transition ${on ? 'border-primary bg-primary text-white' : 'border-border bg-card text-foreground hover:bg-muted'}`;
  const section = 'rounded-lg border border-border bg-card p-4';
  const label = 'mb-1.5 block text-xs font-bold uppercase tracking-wide text-muted-foreground';

  return (
    <div className="mx-auto max-w-[1500px]">
      <form onSubmit={handleSubmit} className="overflow-hidden rounded-xl border border-slate-300 bg-background shadow-sm dark:border-slate-700">
        {/* Header band */}
        <div className="flex flex-wrap items-center gap-3 bg-gradient-to-r from-slate-950 via-slate-900 to-black px-4 py-3 text-white sm:px-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 ring-1 ring-amber-400/60">
            <PackagePlus className="h-5 w-5 text-amber-300" />
          </span>
          <div className="min-w-0">
            <h1 className="bg-gradient-to-b from-amber-200 to-amber-500 bg-clip-text text-xl font-black uppercase tracking-wide text-transparent">
              {isEdit ? 'Edit Product' : 'Add Product'}
            </h1>
            <p className="font-urdu text-xs text-white/80">{isEdit ? 'مال میں تبدیلی' : 'نیا مال شامل کریں'}</p>
          </div>
        </div>

        {errorMessage && (
          <div role="alert" className="mx-4 mt-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" /> {errorMessage}
          </div>
        )}

        <div className="grid gap-4 p-4 lg:grid-cols-[250px_minmax(0,1fr)_320px]">
          {/* ===== Left: photo, type, condition ===== */}
          <div className="space-y-4">
            <div className={section}>
              <span className={label}>Photo</span>
              <div className="relative flex h-36 items-center justify-center overflow-hidden rounded-md border border-dashed border-border bg-muted sm:h-auto sm:aspect-square">
                {imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- product photo from Supabase Storage
                  <img src={imageUrl} alt="Product photo" className="h-full w-full object-contain" />
                ) : (
                  <Smartphone className="h-14 w-14 text-muted-foreground/50" />
                )}
                {uploading && (
                  <span className="absolute inset-0 flex items-center justify-center bg-white/70 dark:bg-black/50">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  </span>
                )}
              </div>
              <div className="mt-2 flex gap-2">
                <label className="btn btn-outline h-9 min-h-9 flex-1 cursor-pointer justify-center">
                  <ImagePlus className="h-4 w-4" /> {imageUrl ? 'Change' : 'Add photo'}
                  <input type="file" accept="image/png,image/jpeg,image/webp" capture="environment" className="sr-only" onChange={onPhoto} disabled={uploading} />
                </label>
                {imageUrl && (
                  <button type="button" onClick={() => setImageUrl('')} className="btn btn-outline h-9 min-h-9 text-destructive" aria-label="Remove photo">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            <div className={section}>
              <span className={`${label} flex items-center gap-1`}>Type <InfoTooltip title="Type" urduText="فون: ہر موبائل کا اپنا IMEI ہوتا ہے، اس لیے ہر فون الگ گنا جاتا ہے۔ ایکسیسری: چارجر، کور، ہینڈز فری جیسی چیزیں جو گنتی سے بکتی ہیں۔" /></span>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" disabled={isEdit && initialProduct?.is_imei_tracked} onClick={() => setIsImeiTracked(true)} className={`flex flex-col items-center gap-1 rounded-md border p-2.5 text-sm font-semibold ${isImeiTracked ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted'}`}>
                  <Smartphone className="h-5 w-5" /> Phone
                  <span className="text-[10px] font-normal text-muted-foreground">with IMEI</span>
                </button>
                <button type="button" disabled={isEdit && initialProduct?.is_imei_tracked} onClick={() => setIsImeiTracked(false)} className={`flex flex-col items-center gap-1 rounded-md border p-2.5 text-sm font-semibold ${!isImeiTracked ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted'}`}>
                  <Headphones className="h-5 w-5" /> Accessory
                  <span className="text-[10px] font-normal text-muted-foreground">by quantity</span>
                </button>
              </div>
            </div>

            <div className={section}>
              <span className={`${label} flex items-center gap-1`}>Condition <InfoTooltip title="Condition" urduText="نیا = باکس پیک۔ Used = استعمال شدہ (سیکنڈ ہینڈ)۔ Refurbished = مرمت شدہ۔" /></span>
              <div className="flex flex-wrap gap-2">
                {[['new', 'New'], ['used', 'Used'], ['refurbished', 'Refurbished']].map(([v, t]) => (
                  <button key={v} type="button" onClick={() => setCondition(v)} className={chip(condition === v)}>{t}</button>
                ))}
              </div>
            </div>
          </div>

          {/* ===== Middle: details ===== */}
          <div className="min-w-0 space-y-4">
            <div className={`${section} grid gap-3 sm:grid-cols-2`}>
              <label className="block sm:col-span-2">
                <span className={`${label} flex items-center gap-1`}>Product name * <InfoTooltip title="Product name" urduText="وہ نام جو بل پر چھپے گا اور تلاش میں آئے گا۔ مثلاً Samsung A15 8/256" /></span>
                <input name="name" required maxLength={200} defaultValue={initialProduct?.name || ''} placeholder="e.g. Samsung Galaxy A15 8/256" className="field h-11 text-base font-semibold" autoFocus={!isEdit} />
              </label>
              <div>
                <span className={`${label} flex items-center gap-1`}>Brand <InfoTooltip title="Brand" urduText="کمپنی کا نام، جیسے سام سنگ، انفینکس، ایپل۔ نیا برانڈ + بٹن سے بنائیں۔" /></span>
                <div className="flex gap-1.5">
                  <select value={selectedBrandId} onChange={(e) => setSelectedBrandId(e.target.value)} className="field h-10 min-h-10 py-0" aria-label="Brand">
                    <option value="">No brand</option>
                    {localBrands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                  <button type="button" onClick={() => setIsAddBrandOpen(true)} className="btn btn-outline h-10 min-h-10 px-2.5" aria-label="Add brand"><Plus className="h-4 w-4" /></button>
                </div>
              </div>
              <div>
                <span className={`${label} flex items-center gap-1`}>Category <InfoTooltip title="Category" urduText="مال کا گروپ، جیسے موبائل، چارجر، کور۔ رپورٹ میں حساب اسی سے الگ ہوتا ہے۔" /></span>
                <div className="flex gap-1.5">
                  <select value={selectedCategoryId} onChange={(e) => setSelectedCategoryId(e.target.value)} className="field h-10 min-h-10 py-0" aria-label="Category">
                    <option value="">No category</option>
                    {localCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <button type="button" onClick={() => setIsAddCategoryOpen(true)} className="btn btn-outline h-10 min-h-10 px-2.5" aria-label="Add category"><Plus className="h-4 w-4" /></button>
                </div>
              </div>
              <label className="block sm:col-span-2">
                <span className={`${label} flex items-center gap-1`}>Model / variant <InfoTooltip title="Model / variant" urduText="ماڈل نمبر، جیسے SM-A155F۔ ضروری نہیں۔" /></span>
                <input name="model" maxLength={100} defaultValue={initialProduct?.model || ''} placeholder="e.g. SM-A155F" className="field h-10 min-h-10" />
              </label>
            </div>

            <div className={`${section} space-y-3`}>
              <div>
                <span className={`${label} flex items-center gap-1`}>Storage <InfoTooltip title="Storage" urduText="موبائل کی میموری (اسٹوریج)، جیسے 128GB۔" /></span>
                <div className="flex flex-wrap gap-2">
                  {['32GB', '64GB', '128GB', '256GB', '512GB', '1TB'].map((g) => (
                    <button key={g} type="button" onClick={() => setStorage(storage === g ? '' : g)} className={chip(storage === g)}>{g}</button>
                  ))}
                </div>
              </div>
              {isImeiTracked && <div>
                <span className={`${label} flex items-center gap-1`}>RAM <InfoTooltip title="RAM" urduText="موبائل کی ریم، جیسے 8GB۔" /></span>
                <div className="flex flex-wrap gap-2">
                  {['2GB', '3GB', '4GB', '6GB', '8GB', '12GB', '16GB'].map((g) => (
                    <button key={g} type="button" onClick={() => setRam(ram === g ? '' : g)} className={chip(ram === g)}>{g}</button>
                  ))}
                </div>
              </div>}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <span className={`${label} flex items-center gap-1`}>Colour <InfoTooltip title="Colour" urduText="موبائل یا چیز کا رنگ۔" /></span>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setColour(colour === 'Black' ? '' : 'Black')} title="Black" aria-pressed={colour === 'Black'} className={`h-8 w-8 shrink-0 rounded-full bg-slate-800 ring-offset-2 ${colour === 'Black' ? 'ring-2 ring-primary' : ''}`} />
                    <button type="button" onClick={() => setColour(colour === 'White' ? '' : 'White')} title="White" aria-pressed={colour === 'White'} className={`h-8 w-8 shrink-0 rounded-full border-2 border-slate-300 bg-white ring-offset-2 ${colour === 'White' ? 'ring-2 ring-primary' : ''}`} />
                    <input value={colour === 'Black' || colour === 'White' ? '' : colour} onChange={(e) => setColour(e.target.value.slice(0, 40))} placeholder="Other colour" aria-label="Other colour" className="field h-9 min-h-9" />
                  </div>
                </div>
                {isImeiTracked && <div>
                  <span className={`${label} flex items-center gap-1`}>PTA status <InfoTooltip title="PTA status" urduText="PTA = منظور شدہ، پاکستانی سم چلتی ہے۔ Non PTA = سم نہیں چلتی۔ JV = جوائنٹ ونچر سیٹ۔" /></span>
                  <div className="flex gap-2">
                    {[['pta', 'PTA'], ['non_pta', 'Non PTA'], ['jv', 'JV']].map(([v, t]) => (
                      <button key={v} type="button" onClick={() => setPta(pta === v ? '' : v)} className={chip(pta === v)}>{t}</button>
                    ))}
                  </div>
                </div>}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className={`${label} flex items-center gap-1`}>Warranty <InfoTooltip title="Warranty" urduText="دکان کی طرف سے کتنی وارنٹی ہے۔ یہ بل پر چھپتی ہے۔" /></span>
                  <select value={warranty} onChange={(e) => setWarranty(e.target.value)} className="field h-10 min-h-10 py-0">
                    <option value="">No warranty</option>
                    {['7 days check', '1 month', '3 months', '6 months', '1 year', 'Official warranty'].map((w) => <option key={w} value={w}>{w}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className={`${label} flex items-center gap-1`}>Note <InfoTooltip title="Note" urduText="کوئی اضافی بات، جیسے باکس پیک، چارجر کے ساتھ۔" /></span>
                  <input name="notes" maxLength={500} defaultValue={initialProduct?.notes || ''} placeholder="e.g. Box pack, with charger" className="field h-10 min-h-10" />
                </label>
              </div>
            </div>
          </div>

          {/* ===== Right: price + stock + save ===== */}
          <div className="flex flex-col gap-4">
            <div className="overflow-hidden rounded-lg border-2 border-slate-900 dark:border-slate-600">
              <PriceRow label="SALE PRICE *" help="قیمتِ فروخت: جس قیمت پر آپ یہ چیز گاہک کو بیچتے ہیں۔ یہ بل پر چھپتی ہے۔">
                <input name="sale_price" type="number" min={0} required value={salePrice} onChange={(e) => setSalePrice(e.target.value)} placeholder="0" className="h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-right font-mono text-lg font-bold dark:border-slate-600 dark:bg-slate-900" />
              </PriceRow>
              <PriceRow label="COST PRICE" help="قیمتِ خرید: جس قیمت پر آپ نے یہ مال خریدا۔ گاہک کو نظر نہیں آتی، صرف منافع کے حساب کے لیے ہے۔">
                <input name="purchase_price" type="number" min={0} value={costPrice} onChange={(e) => setCostPrice(e.target.value)} placeholder="0" className="h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-right font-mono text-base font-bold dark:border-slate-600 dark:bg-slate-900" />
              </PriceRow>
              <PriceRow label="PROFIT" help="منافع = بیچنے کی قیمت − خرید کی قیمت۔ ایک چیز بیچنے پر آپ کو کتنا بچتا ہے۔">
                <span className={`font-mono text-lg font-black ${profit < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  Rs {profit.toLocaleString('en-PK')}
                  {sale > 0 && cost > 0 && <span className="ml-1 text-xs font-semibold">({Math.round((profit / sale) * 100)}%)</span>}
                </span>
              </PriceRow>
            </div>

            <div className={section}>
              {isImeiTracked ? (
                <div ref={imeiBoxRef}>
                  {isEdit && (
                    <span className="mb-2 block text-sm text-muted-foreground">
                      <b className="text-foreground">{initialProduct?.stock_quantity ?? 0}</b> phones in stock now. Add more below (or use <Link href="/purchases/new" className="font-semibold text-primary">Stock In</Link> to record the supplier).
                    </span>
                  )}
                  <span className={`${label} flex items-center gap-1`}>{isEdit ? 'Add more phones (stock)' : 'Stock: kitne phone hain? *'} <InfoTooltip title="Stock" urduText="کتنے موبائل آئے ہیں۔ + دبائیں، ہر فون کے لیے IMEI کا خانہ کھل جائے گا۔" /></span>
                  <Stepper value={imeiSlots.length} min={isEdit ? 0 : 1} onChange={setPhoneCount} unit={imeiSlots.length === 1 ? 'phone' : 'phones'} />
                  {imeiSlots.length > 0 && (
                    <div className="mt-3 space-y-2">
                      <span className={`${label} flex items-center gap-1`}>Har phone ka IMEI (15 digit) * <InfoTooltip title="Har phone ka IMEI (15 digit)" urduText="IMEI ڈبے پر لکھا ہوتا ہے، یا فون میں *#06# ڈائل کریں۔ یہ 15 ہندسوں کا نمبر ہے۔" /></span>
                      {imeiSlots.map((v, i) => {
                        const bad = v.trim() !== '' && !validateImeiString(v.trim()).isValidFormat;
                        return (
                          <div key={i} className="flex items-center gap-2">
                            <span className="w-14 shrink-0 text-xs font-bold text-muted-foreground">Phone {i + 1}</span>
                            <input
                              value={v}
                              data-empty={v.trim() ? '0' : '1'}
                              onChange={(e) => setSlot(i, e.target.value)}
                              onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/[\s,]/.test(t.trim())) { e.preventDefault(); setSlot(i, t); } }}
                              inputMode="numeric"
                              placeholder="356789012345678"
                              className={`field h-10 min-h-10 min-w-0 flex-1 font-mono text-sm ${bad ? 'border-rose-500' : ''}`}
                            />
                            <span className={`w-10 shrink-0 text-right font-mono text-[11px] ${v.length === 15 && !bad ? 'text-emerald-600' : 'text-muted-foreground'}`}>{v.length}/15</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <span className={`mt-2 block text-xs font-semibold ${badImeis.length ? 'text-rose-600' : 'text-muted-foreground'}`}>
                    {imeiList.length} phone{imeiList.length === 1 ? '' : 's'} will be added to stock
                    {missingImei ? ` · ${missingImei} IMEI baqi` : ''}
                    {badImeis.length ? ` · ${badImeis.length} not valid (must be 15 digits)` : ''}
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2" ref={stockBoxRef}>
                    <span className={`${label} flex items-center gap-1`}>{isEdit ? 'In stock' : 'Stock: kitna maal hai? *'} <InfoTooltip title="Stock" urduText="ابھی دکان میں یہ چیز کتنی ہے۔ − اور + سے گنتی بدلیں۔" /></span>
                    {isEdit ? (
                      <span className="block text-sm text-muted-foreground"><b className="text-foreground">{initialProduct?.stock_quantity ?? 0}</b> in stock. Stock badhane ke liye <Link href="/purchases/new" className="font-semibold text-primary">Stock In</Link> karein.</span>
                    ) : (
                      <>
                        <Stepper value={Number(qtyStock) || 0} min={0} onChange={(n) => setQtyStock(String(Math.max(0, Math.min(100000, n))))} unit="pcs" />
                        <input type="hidden" name="stock_quantity" value={Number(qtyStock) || 0} />
                      </>
                    )}
                  </div>
                  <label className="block">
                    <span className={`${label} flex items-center gap-1`}>Low stock at <InfoTooltip title="Low stock at" urduText="جب مال اس گنتی تک کم ہو جائے تو ایپ بتائے گی کہ نیا مال منگوائیں۔" /></span>
                    <input name="low_stock_threshold" type="number" min={0} defaultValue={initialProduct?.low_stock_threshold ?? 5} className="field h-10 min-h-10 font-mono" />
                  </label>
                </div>
              )}
              {isImeiTracked && <input type="hidden" name="low_stock_threshold" value={initialProduct?.low_stock_threshold ?? 2} />}
            </div>

            <button type="submit" disabled={isPending || uploading} className="inline-flex h-14 items-center justify-center gap-2 rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 px-6 text-lg font-black text-slate-950 shadow hover:from-amber-200 hover:to-amber-400 disabled:opacity-60">
              {isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <PackagePlus className="h-5 w-5" />}
              {isEdit ? 'Save changes' : 'Save product'}
            </button>
            <Link href="/products" className="inline-flex h-10 items-center justify-center rounded-lg border border-border text-sm font-semibold text-foreground hover:bg-muted">
              Cancel
            </Link>
          </div>
        </div>
      </form>

      {isAddCategoryOpen && (
        <div
          className="sheet-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !categoryPending) setIsAddCategoryOpen(false);
          }}
        >
          <div className="sheet sm:max-w-xs p-4 space-y-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h3 className="font-semibold text-xs text-foreground">Add New Category</h3>
              <button
                type="button"
                onClick={() => setIsAddCategoryOpen(false)}
                disabled={categoryPending}
                className="p-1 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCategory} className="space-y-2.5 text-xs">
              <div>
                <label className="block font-medium text-foreground mb-0.5 text-[10px]">
                  Category Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. Smart Phones"
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  className="field"
                />
              </div>

              <div>
                <label className="block font-medium text-foreground mb-0.5 text-[10px]">
                  Description <span className="text-muted-foreground font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Touchscreen Android and iOS devices"
                  value={categoryDesc}
                  onChange={(e) => setCategoryDesc(e.target.value)}
                  className="field"
                />
              </div>

              <div className="pt-1.5 flex justify-end gap-1.5 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsAddCategoryOpen(false)}
                  disabled={categoryPending}
                  className="px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={categoryPending || !categoryName.trim()}
                  className="btn btn-primary"
                >
                  {categoryPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Save Category</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Brand Modal */}
      {isAddBrandOpen && (
        <div
          className="sheet-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !brandPending) setIsAddBrandOpen(false);
          }}
        >
          <div className="sheet sm:max-w-xs p-4 space-y-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h3 className="font-semibold text-xs text-foreground">Add New Brand</h3>
              <button
                type="button"
                onClick={() => setIsAddBrandOpen(false)}
                disabled={brandPending}
                className="p-1 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBrand} className="space-y-2.5 text-xs">
              <div>
                <label className="block font-medium text-foreground mb-0.5 text-[10px]">
                  Brand Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. Infinix, Samsung, Apple"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className="field"
                />
              </div>

              <div className="pt-1.5 flex justify-end gap-1.5 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsAddBrandOpen(false)}
                  disabled={brandPending}
                  className="px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={brandPending || !brandName.trim()}
                  className="btn btn-primary"
                >
                  {brandPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Save Brand</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function PriceRow({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[124px_1fr] border-b border-slate-300 last:border-b-0 dark:border-slate-600">
      <span className="flex items-center gap-1 whitespace-nowrap bg-slate-900 px-3 text-[11px] font-black tracking-wide text-white dark:bg-black">
        {label}
        {help && <InfoTooltip title={label.replace(' *', '')} urduText={help} className="text-white/70 hover:text-white" />}
      </span>
      <div className="flex items-center justify-end bg-white px-3 py-2 dark:bg-slate-900">{children}</div>
    </div>
  );
}

/** Shrink a photo to at most 800px (WebP) before upload. */
async function shrinkPhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('bad image'));
      el.src = url;
    });
    const scale = Math.min(1, 800 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.85));
    if (blob && blob.type === 'image/webp') return blob;
    const jpg = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (!jpg) throw new Error('encode failed');
    return jpg;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Big − / number / + control so stock can be set without a keyboard. */
function Stepper({ value, min, onChange, unit }: { value: number; min: number; onChange: (n: number) => void; unit: string }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label="Kam karein" className="inline-flex h-11 w-11 items-center justify-center rounded-lg border-2 border-border text-foreground hover:bg-muted disabled:opacity-40"><Minus className="h-5 w-5" /></button>
      <input
        type="number"
        min={min}
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        onFocus={(e) => e.target.select()}
        className="field h-11 min-h-11 w-20 text-center font-mono text-lg font-black"
        aria-label="Stock"
      />
      <button type="button" onClick={() => onChange(value + 1)} aria-label="Zyada karein" className="inline-flex h-11 w-11 items-center justify-center rounded-lg border-2 border-primary bg-primary/10 text-primary hover:bg-primary/20"><Plus className="h-5 w-5" /></button>
      <span className="text-sm font-semibold text-muted-foreground">{unit}</span>
    </div>
  );
}
