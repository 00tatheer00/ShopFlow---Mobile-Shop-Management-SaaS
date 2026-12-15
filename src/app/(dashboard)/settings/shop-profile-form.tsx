'use client';

import { useErrorToast } from '@/hooks/use-error-toast';
import { PageHeader } from '@/components/ui/kit';
import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  AlertCircle,
  Store,
  ImagePlus,
  Trash2,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Shop } from '@/lib/types';
import { updateShopProfile, uploadShopLogo, removeShopLogo } from './actions';

interface ShopProfileFormProps {
  shop: Shop;
}

export function ShopProfileForm({ shop }: ShopProfileFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  useErrorToast(feedback?.type === 'error' ? feedback.message : null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedback(null);
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      const res = await updateShopProfile(formData);
      if (res?.error) {
        setFeedback({ type: 'error', message: res.error });
      } else {
        setFeedback({ type: 'success', message: 'Shop details saved.' });
        toast.success('Saved', { description: 'محفوظ ہو گیا' });
        router.refresh();
      }
    });
  }

  return (
    <div className="max-w-3xl space-y-6">
      {/* Settings Navigation Tabs */}

      <PageHeader
        title="Shop Profile"
        ur="دکان کی معلومات"
        icon={Store}
        tone="slate"
        description={<>Shop name, city, phone and logo. These print on your bills.</>}
      />

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl p-4 text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
              : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          {feedback.message}
        </div>
      )}

      <ShopLogoCard shopName={shop.name} logoUrl={shop.logo_url} />

      <section className="rounded-xl border border-border bg-card p-6" aria-labelledby="data-h">
        <h2 id="data-h" className="text-base font-semibold text-foreground">
          Your data <span className="font-urdu text-sm font-normal text-muted-foreground">آپ کا ڈیٹا</span>
        </h2>
        <p className="mt-0.5 text-sm text-muted-foreground">Download your data as an Excel file. Your data always belongs to you.</p>
        <a href="/api/export/all" download className="btn btn-primary mt-3">Download all data (one Excel file)</a>
        <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Or one part only</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {[['bills', 'Bills'], ['sales', 'Sold items'], ['products', 'Stock'], ['imeis', 'IMEIs'], ['customers', 'Customers'], ['purchases', 'Stock In'], ['phone_buys', 'Phone buys'], ['suppliers', 'Suppliers'], ['expenses', 'Expenses'], ['returns', 'Returns'], ['day_closings', 'Day closing']].map(([k, t]) => (
            <a key={k} href={`/api/export/${k}`} className="btn btn-outline">{t}</a>
          ))}
          <a href="/products/import" className="btn btn-outline">Import from Excel</a>
        </div>
      </section>

      <form onSubmit={handleSubmit} className="rounded-xl border border-border bg-card p-6 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-foreground mb-1">
            Shop Name <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            name="name"
            required
            defaultValue={shop.name}
            className="field"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              City <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              name="city"
              required
              defaultValue={shop.city}
              placeholder="e.g. Lahore, Karachi, Rawalpindi"
              className="field"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1">
              Contact Phone
            </label>
            <input
              type="text"
              name="phone"
              defaultValue={shop.phone || ''}
              placeholder="e.g. 03001234567"
              className="field"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-foreground mb-1">
            Business Email
          </label>
          <input
            type="email"
            name="email"
            defaultValue={shop.email || ''}
            placeholder="e.g. info@shopflow.pk"
            className="field"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-foreground mb-1">
            Shop Address
          </label>
          <input
            type="text"
            name="address"
            defaultValue={shop.address || ''}
            placeholder="e.g. Shop # 14, 2nd Floor, Hafeez Centre, Main Boulevard Gulberg, Lahore"
            className="field"
          />
        </div>

        <div className="flex justify-end pt-3 border-t border-border">
          <button
            type="submit"
            disabled={isPending}
            className="rounded-lg bg-primary px-6 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {isPending ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Shrink a photo to at most 512px on its longest side (keeps transparency). */
async function shrinkImage(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('This file is not a picture.'));
      el.src = url;
    });
    const scale = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
    if (blob && blob.type === 'image/webp') return blob;
    // Older browsers without WebP encoding: fall back to PNG
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('Could not read this picture.');
    return png;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function ShopLogoCard({ shopName, logoUrl }: { shopName: string; logoUrl: string | null }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(logoUrl);

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose a picture (PNG, JPG or WebP).');
      return;
    }
    setBusy(true);
    try {
      const small = await shrinkImage(file);
      const fd = new FormData();
      fd.append('logo', small, small.type === 'image/png' ? 'logo.png' : 'logo.webp');
      const res = await uploadShopLogo(fd);
      if (res.error) {
        toast.error(res.error);
      } else {
        setPreview(res.logoUrl ?? null);
        toast.success('Logo saved');
        router.refresh();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not upload the logo.');
    } finally {
      setBusy(false);
    }
  }

  async function onRemove() {
    setBusy(true);
    const res = await removeShopLogo();
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
    } else {
      setPreview(null);
      toast.success('Logo removed');
      router.refresh();
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card p-6" aria-labelledby="logo-h">
      <h2 id="logo-h" className="text-base font-semibold text-foreground">
        Shop logo <span className="font-urdu text-sm font-normal text-muted-foreground">دکان کی تصویر</span>
      </h2>
      <p className="mt-0.5 text-sm text-muted-foreground">Shown at the top of the app and on printed bills. PNG, JPG or WebP.</p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-border bg-muted">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- user-uploaded logo from Supabase Storage
            <img src={preview} alt={`${shopName} logo`} className="h-full w-full object-contain" />
          ) : (
            <Store className="h-10 w-10 text-muted-foreground" />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onPick} />
          <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} className="btn btn-primary">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
            {preview ? 'Change logo' : 'Upload logo'}
          </button>
          {preview && (
            <button type="button" onClick={onRemove} disabled={busy} className="btn btn-outline text-destructive">
              <Trash2 className="h-4 w-4" /> Remove
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
