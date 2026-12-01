'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Store,
  User,
  Shield,
  Loader2,
  ArrowLeft,
  AlertCircle,
  Eye,
  EyeOff,
  CheckCircle2,
  MapPin,
  KeyRound,
} from 'lucide-react';
import { createShopAction, checkShopEmailAvailabilityAction } from '@/app/admin/actions';
import type { Plan } from '@/lib/types';
import { formatPKR } from '@/lib/types';
import { SUBSCRIPTION_PRICE_PAISAS } from '@/lib/constants';
import { toast } from 'sonner';
import { ShopCreatedPanel, type CreatedShopInfo } from './shop-created-panel';

interface NewShopFormProps {
  plans: Plan[];
  suggestedDisplayId: string;
}

export function NewShopForm({ plans, suggestedDisplayId }: NewShopFormProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [created, setCreated] = useState<CreatedShopInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [ownerPassword, setOwnerPassword] = useState('');
  const [preview, setPreview] = useState({ name: '', city: '', owner: '' });

  function onFormChange(e: React.FormEvent<HTMLFormElement>) {
    const f = new FormData(e.currentTarget);
    setPreview({
      name: String(f.get('name') || ''),
      city: String(f.get('city') || ''),
      owner: String(f.get('owner_name') || ''),
    });
  }

  // Email conflict states
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerEmailConflict, setOwnerEmailConflict] = useState<string | null>(null);
  const [checkingOwnerEmail, setCheckingOwnerEmail] = useState(false);

  const [shopEmail, setShopEmail] = useState('');
  const [shopEmailConflict, setShopEmailConflict] = useState<string | null>(null);

  // Live validator for Owner Email
  const validateOwnerEmail = useCallback(async (emailVal: string) => {
    const trimmed = emailVal.trim();
    if (!trimmed || !trimmed.includes('@') || !trimmed.includes('.')) {
      setOwnerEmailConflict(null);
      return;
    }

    setCheckingOwnerEmail(true);
    try {
      const res = await checkShopEmailAvailabilityAction(trimmed);
      if (!res.available && res.error) {
        setOwnerEmailConflict(res.error);
      } else {
        setOwnerEmailConflict(null);
      }
    } catch {
      // Ignore network error on live check
    } finally {
      setCheckingOwnerEmail(false);
    }
  }, []);

  // Live validator for Shop Official Email
  const validateShopEmail = useCallback(async (shopEmailVal: string) => {
    const trimmed = shopEmailVal.trim();
    if (!trimmed || !trimmed.includes('@') || !trimmed.includes('.')) {
      setShopEmailConflict(null);
      return;
    }

    try {
      const res = await checkShopEmailAvailabilityAction('dummy-check@example.com', trimmed);
      if (!res.available && res.field === 'email' && res.error) {
        setShopEmailConflict(res.error);
      } else {
        setShopEmailConflict(null);
      }
    } catch {
      // Ignore
    }
  }, []);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (ownerEmailConflict) {
      toast.error('Please change the owner email to avoid credentials conflict.');
      return;
    }

    if (shopEmailConflict) {
      toast.error('Please change the official shop email to avoid credentials conflict.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const formData = new FormData(e.currentTarget);
      const result = await createShopAction(formData);

      if (result?.error) {
        setError(result.error);
        toast.error(result.error);
        if (result.error.toLowerCase().includes('email')) {
          setOwnerEmailConflict(result.error);
        }
        setLoading(false);
      } else if (result?.shopId) {
        toast.success(`Shop "${result.displayShopId || ''}" created`, {
          description: result.emailStatus === 'sent' ? 'Welcome email sent to the owner' : 'Share the login details with the owner',
        });
        setCreated({
          shopId: result.shopId,
          displayShopId: result.displayShopId || '',
          shopName: result.shopName || '',
          ownerName: result.ownerName || '',
          ownerEmail: result.ownerEmail || '',
          ownerPhone: (formData.get('owner_phone') as string) || '',
          password: (formData.get('owner_password') as string) || '',
          loginUrl: result.loginUrl || '',
          emailStatus: result.emailStatus || 'queued',
          emailError: result.emailError,
        });
        setLoading(false);
        router.refresh();
      } else {
        const fallbackMsg = 'Unexpected response while provisioning shop. Please check your shop list.';
        setError(fallbackMsg);
        toast.error(fallbackMsg);
        setLoading(false);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An unexpected error occurred while creating the shop.';
      setError(msg);
      toast.error(msg);
      setLoading(false);
    }
  }

  if (created) {
    return (
      <ShopCreatedPanel
        info={created}
        onCreateAnother={() => {
          setCreated(null);
          setOwnerPassword('');
          router.refresh();
        }}
      />
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      onChange={onFormChange}
      className="grid max-w-6xl gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start"
    >
      <div className="min-w-0 space-y-6">
      {/* Top action bar */}
      <div className="flex items-center justify-between">
        <Link
          href="/admin/shops"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Shops</span>
        </Link>
      </div>

      {error && (
        <div className="rounded-2xl border border-destructive/20 bg-destructive/10 p-4 text-sm text-destructive flex items-center gap-3">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {/* 1. Shop Information Card */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-6">
        <div className="flex items-center gap-3 border-b border-border pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">Step 1 of 3</p>
            <h2 className="text-base font-semibold text-foreground">Shop Details</h2>
            <p className="text-xs text-muted-foreground">Name and location as it will appear on bills</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Shop Name <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              name="name"
              required
              placeholder="e.g. Khan Mobile Zone"
              className="field"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Shop ID (Internal Display)
            </label>
            <input
              type="text"
              name="display_shop_id"
              defaultValue={suggestedDisplayId}
              placeholder={suggestedDisplayId}
              className="field uppercase font-mono"
            />
            <p className="text-[11px] text-muted-foreground">
              Auto-generated sequential ID. Can be customized if following standard format (e.g. SHOP-005).
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              City <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              name="city"
              required
              placeholder="e.g. Peshawar, Mardan"
              className="field"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Shop Phone</label>
            <input
              type="tel"
              name="phone"
              placeholder="e.g. 03001234567"
              className="field"
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label className="text-xs font-semibold text-foreground">Shop Address</label>
            <input
              type="text"
              name="address"
              placeholder="e.g. Shop 14, Hashtnagri Mobile Market"
              className="field"
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label className="text-xs font-semibold text-foreground">Shop Official Email</label>
            <input
              type="email"
              name="email"
              value={shopEmail}
              onChange={(e) => {
                setShopEmail(e.target.value);
                validateShopEmail(e.target.value);
              }}
              onBlur={() => validateShopEmail(shopEmail)}
              placeholder="e.g. khanmobile@gmail.com"
              className={`w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 ${
                shopEmailConflict
                  ? 'border-destructive focus:ring-destructive/20 text-destructive'
                  : 'border-border focus:ring-primary/20'
              }`}
            />
            {shopEmailConflict && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive flex items-start gap-2 animate-in fade-in-0 duration-150">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <p>{shopEmailConflict}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2. Owner Account Provisioning Card */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-6">
        <div className="flex items-center gap-3 border-b border-border pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
            <User className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">Step 2 of 3</p>
            <h2 className="text-base font-semibold text-foreground">Shop Owner Account</h2>
            <p className="text-xs text-muted-foreground">
              Primary administrative credentials for the shopkeeper to log in at /login
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Owner Full Name <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              name="owner_name"
              required
              placeholder="e.g. Muhammad Usman"
              className="field"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-foreground">
                Owner Email Address <span className="text-destructive">*</span>
              </label>
              {checkingOwnerEmail && (
                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Checking credentials...
                </span>
              )}
            </div>
            <input
              type="email"
              name="owner_email"
              required
              value={ownerEmail}
              onChange={(e) => {
                setOwnerEmail(e.target.value);
                validateOwnerEmail(e.target.value);
              }}
              onBlur={() => validateOwnerEmail(ownerEmail)}
              placeholder="e.g. usman@example.com"
              className={`w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 ${
                ownerEmailConflict
                  ? 'border-destructive bg-destructive/5 focus:ring-destructive/20 text-destructive'
                  : 'border-border focus:ring-primary/20'
              }`}
            />
            {ownerEmailConflict ? (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive flex items-start gap-2.5 animate-in fade-in-0 duration-150">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-destructive" />
                <div className="space-y-1">
                  <p className="font-bold">Credentials Conflict Detected</p>
                  <p className="text-[11px] leading-relaxed">{ownerEmailConflict}</p>
                  <p className="text-[11px] font-semibold text-destructive/90">
                    👉 It is not possible to create a shop with an existing email. Please change this email address so it won&apos;t conflict later.
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                This email will be used for authentication and password recovery. Must be unique across all shops.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Temporary Password <span className="text-destructive">*</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                name="owner_password"
                required
                minLength={8}
                placeholder="At least 8 characters"
                className="field pr-28"
                value={ownerPassword}
                onChange={(e) => setOwnerPassword(e.target.value)}
              />
              <button
                type="button"
                onClick={() => {
                  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
                  const buf = new Uint32Array(10);
                  crypto.getRandomValues(buf);
                  setOwnerPassword(Array.from(buf, (n) => abc[n % abc.length]).join(''));
                  setShowPassword(true);
                }}
                className="absolute right-10 top-1/2 -translate-y-1/2 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950 dark:text-indigo-300"
              >
                Generate
              </button>
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Provide this password to the owner. They can change it at any time.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Owner Mobile Phone</label>
            <input
              type="tel"
              name="owner_phone"
              placeholder="e.g. 03001234567"
              className="field"
            />
          </div>
        </div>
      </div>

      {/* 3. Subscription & Initial Status Card */}
      <div className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-6">
        <div className="flex items-center gap-3 border-b border-border pb-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">Step 3 of 3</p>
            <h2 className="text-base font-semibold text-foreground">Fee & Access</h2>
            <p className="text-xs text-muted-foreground">One fixed fee for every shop</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Monthly Fee</label>
            {plans[0] && <input type="hidden" name="plan_id" value={plans[0].id} />}
            <div className="flex h-11 items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 dark:border-emerald-900 dark:bg-emerald-950/40">
              <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300">{formatPKR(SUBSCRIPTION_PRICE_PAISAS)} / month</span>
              <span className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">Same for every shop</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Initial Status</label>
            <select
              name="status"
              defaultValue="active"
              className="field"
            >
              <option value="active">Active (Operational immediately)</option>
              <option value="suspended">Suspended (Blocked until activated)</option>
            </select>
          </div>
        </div>
      </div>

      </div>

      {/* Summary + submit (sticky on desktop) */}
      <aside className="space-y-4 lg:sticky lg:top-4">
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="bg-gradient-to-br from-indigo-600 to-violet-700 p-5 text-white">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-100">New shop preview</p>
            <div className="mt-3 flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
                <Store className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-base font-bold">{preview.name || 'Shop name'}</p>
                <p className="flex items-center gap-1 truncate text-xs text-indigo-100">
                  <MapPin className="h-3 w-3" /> {preview.city || 'City'}
                </p>
              </div>
            </div>
          </div>
          <dl className="divide-y divide-border text-sm">
            <div className="flex justify-between gap-3 px-5 py-3">
              <dt className="text-muted-foreground">Shop ID</dt>
              <dd className="font-mono font-semibold">{suggestedDisplayId}</dd>
            </div>
            <div className="flex justify-between gap-3 px-5 py-3">
              <dt className="text-muted-foreground">Owner</dt>
              <dd className="truncate font-semibold">{preview.owner || '—'}</dd>
            </div>
            <div className="flex justify-between gap-3 px-5 py-3">
              <dt className="text-muted-foreground">Monthly fee</dt>
              <dd className="font-bold text-emerald-600 dark:text-emerald-400">{formatPKR(SUBSCRIPTION_PRICE_PAISAS)}</dd>
            </div>
          </dl>
          <div className="space-y-2 border-t border-border bg-muted/30 px-5 py-4 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground">What happens next</p>
            <p className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> Shop and owner login are created</p>
            <p className="flex gap-2"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> First month&apos;s bill is added</p>
            <p className="flex gap-2"><KeyRound className="h-4 w-4 shrink-0 text-indigo-500" /> You get login details to share on WhatsApp</p>
          </div>
          <div className="flex flex-col gap-2 border-t border-border p-4">
            <button
              type="submit"
              disabled={loading || !!ownerEmailConflict || !!shopEmailConflict || checkingOwnerEmail}
              className="btn btn-primary h-11 w-full justify-center text-sm"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              <span>{loading ? 'Creating shop…' : 'Create Shop'}</span>
            </button>
            <Link href="/admin/shops" className="btn btn-outline h-10 w-full justify-center">
              Cancel
            </Link>
          </div>
        </div>
      </aside>
    </form>
  );
}
