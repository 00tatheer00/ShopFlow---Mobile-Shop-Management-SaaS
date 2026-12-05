import type { Metadata } from 'next';
import Link from 'next/link';
import { requireSuperAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { withShopRelations } from '@/lib/admin-shops';
import { getAdminClient } from '@/lib/supabase/admin';
import {
  Store,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  PlusCircle,
  ArrowRight,
  ShieldCheck,
  Calendar,
  CreditCard,
} from 'lucide-react';
import type { Shop } from '@/lib/types';
import { formatPKR } from '@/lib/types';
import { SUBSCRIPTION_PRICE_PAISAS } from '@/lib/constants';
import { isEmailConfigured } from '@/lib/email';

export const metadata: Metadata = {
  title: 'Platform Overview',
};

export default async function AdminDashboardPage() {
  await requireSuperAdmin();
  const supabase = await createClient();
  const adminClient = getAdminClient();
  const db = adminClient || supabase;

  // 1. Fetch platform metadata metrics (excluding trashed shops)
  const [
    { count: totalShops },
    { count: activeShops },
    { count: suspendedShops },
    { count: deactivatedShops },
  ] = await Promise.all([
    db.from('shops').select('id', { count: 'exact', head: true }).is('deleted_at', null),
    db.from('shops').select('id', { count: 'exact', head: true }).is('deleted_at', null).eq('status', 'active'),
    db.from('shops').select('id', { count: 'exact', head: true }).is('deleted_at', null).eq('status', 'suspended'),
    db.from('shops').select('id', { count: 'exact', head: true }).is('deleted_at', null).eq('status', 'deactivated'),
  ]);

  // Monthly Recurring Revenue calculated from SUBSCRIPTION_PRICE_PAISAS and only active shops
  const activeCount = activeShops || 0;
  const mrrPaisas = activeCount * SUBSCRIPTION_PRICE_PAISAS;

  // System check: is production set up correctly? (shown so problems are visible, not silent)
  const [{ data: planRows }, { error: summaryFnError }, { error: closingsError }] = await Promise.all([
    db.from('plans').select('price'),
    supabase.rpc('sales_period_summary', { p_start: null, p_end: null }),
    db.from('day_closings').select('id', { head: true, count: 'exact' }).limit(1),
  ]);
  const { error: invoiceError } = await db.from('sale_items').select('pta_status').limit(1);
  const { error: billStyleError } = await db.from('shop_settings').select('receipt_style').limit(1);
  const { error: productDetailsError } = await db.from('products').select('image_url').limit(1);
  const { error: returnsError } = await db.from('sale_returns').select('id', { head: true, count: 'exact' }).limit(1);
  const { error: securityError } = await db.from('login_attempts').select('id', { head: true, count: 'exact' }).limit(1);
  const planOk = (planRows ?? []).length > 0 && (planRows ?? []).every((r) => r.price === SUBSCRIPTION_PRICE_PAISAS);
  const checks = [
    { ok: Boolean(adminClient), label: 'Service role key', fix: 'Add SUPABASE_SERVICE_ROLE_KEY in Vercel → Settings → Environment Variables, then redeploy. Needed to create shops and reset passwords.' },
    { ok: isEmailConfigured(), label: 'Email sending', fix: 'Add SMTP_HOST, SMTP_USER and SMTP_PASS (or RESEND_API_KEY) in Vercel. Without it, use the WhatsApp buttons.' },
    { ok: planOk, label: 'Monthly fee Rs. 6,500 in database', fix: 'Run supabase/migrations/021_subscription_fee_6500.sql in the Supabase SQL Editor.' },
    { ok: !summaryFnError || !/function|schema cache/i.test(summaryFnError.message), label: 'Sales Record totals (SQL 020)', fix: 'Run supabase/migrations/020_sales_period_summary.sql in the Supabase SQL Editor.' },
    { ok: !closingsError, label: 'Day Closing (SQL 022)', fix: 'Run supabase/migrations/022_day_closings.sql in the Supabase SQL Editor.' },
    { ok: !invoiceError, label: 'Bill phone details & cash+online (SQL 023)', fix: 'Run supabase/migrations/023_invoice_phone_details.sql in the Supabase SQL Editor.' },
    { ok: !billStyleError, label: 'Bill styles & NTN/STRN (SQL 024)', fix: 'Run supabase/migrations/024_bill_styles.sql in the Supabase SQL Editor.' },
    { ok: !productDetailsError, label: 'Product photo & details (SQL 025)', fix: 'Run supabase/migrations/025_product_details_and_photo.sql in the Supabase SQL Editor.' },
    { ok: !returnsError, label: 'Returns, fee lock & branches (SQL 026)', fix: 'Run supabase/migrations/026_returns_lock_branches.sql in the Supabase SQL Editor.' },
    { ok: !securityError, label: 'Login protection & suspended-shop lock (SQL 027)', fix: 'Run supabase/migrations/027_security_hardening.sql in the Supabase SQL Editor.' },
    { ok: Boolean(process.env.CRON_SECRET), label: 'Automatic monthly bills (CRON_SECRET)', fix: 'Add CRON_SECRET (any long random text) in Vercel → Settings → Environment Variables, then redeploy.' },
  ];

  // 2. Fetch recent shops (limit 5, non-trashed)
  const { data: rawRecentShops } = await db
    .from('shops')
    .select('*')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(5);
  // shop_users -> profiles has no FK: attach owner profiles with a second query
  const recentShopsWithOwners = await withShopRelations(db, (rawRecentShops || []) as { id: string; plan_id: string | null }[]);

  // 3. Fetch recent platform audit logs
  const { data: recentLogs } = await db
    .from('audit_logs')
    .select(`
      id, action, entity_type, entity_id, metadata, created_at,
      shops(name, display_shop_id)
    `)
    .order('created_at', { ascending: false })
    .limit(6);

  // 4. Fetch dynamic current month subscription summary
  const now = new Date();
  const currentMonth = now.toISOString().slice(0, 7);
  const currentMonthName = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });

  const { data: monthSubs } = await supabase
    .from('shop_subscriptions')
    .select('amount, status')
    .eq('billing_month', currentMonth);

  const monthPaidList = monthSubs?.filter((s) => s.status === 'paid') || [];
  const monthUnpaidList = monthSubs?.filter((s) => s.status === 'unpaid' || s.status === 'overdue') || [];
  const monthCollected = monthPaidList.reduce((acc, curr) => acc + curr.amount, 0);
  const monthPending = monthUnpaidList.reduce((acc, curr) => acc + curr.amount, 0);

  type OwnerInfo = { full_name: string; email: string } | null;

  interface RawRecentShop {
    id: string;
    name: string;
    slug: string;
    display_shop_id: string | null;
    city: string;
    status: 'active' | 'suspended' | 'deactivated';
    created_at: string;
    plans?: { name: string } | null;
    shop_users?: {
      role: string;
      profiles?: OwnerInfo;
    }[];
  }

  interface RecentShopItem extends Shop {
    plan_name?: string;
    owner?: OwnerInfo;
  }

  const recentShops: RecentShopItem[] = (recentShopsWithOwners as unknown as RawRecentShop[]).map((s) => {
    const ownerMember = s.shop_users?.find((u) => u.role === 'shop_owner');
    return {
      id: s.id,
      name: s.name,
      slug: s.slug,
      display_shop_id: s.display_shop_id || 'N/A',
      city: s.city,
      address: null,
      phone: null,
      email: null,
      logo_url: null,
      status: s.status,
      plan_id: null,
      plan_name: s.plans?.name || 'Standard',
      owner: ownerMember?.profiles || null,
      created_at: s.created_at,
      updated_at: s.created_at,
    };
  });

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Platform Overview</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Real-time multi-tenant operations, shop health, and provisioning status.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/admin/shops/new"
            className="btn btn-primary"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Create Shop</span>
          </Link>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Shops */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">Total Shops</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Store className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3">
            <span className="text-3xl font-bold tracking-tight text-foreground">{totalShops || 0}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">All provisioned tenant shops</p>
        </div>

        {/* Active Shops */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">Active Shops</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3">
            <span className="text-3xl font-bold tracking-tight text-foreground text-emerald-600 dark:text-emerald-400">
              {activeShops || 0}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Operational with full access</p>
        </div>

        {/* Suspended Shops */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">Suspended</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3">
            <span className="text-3xl font-bold tracking-tight text-amber-600 dark:text-amber-400">
              {suspendedShops || 0}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Temporarily blocked from access</p>
        </div>

        {/* Deactivated Shops */}
        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">Deactivated</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
              <XCircle className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3">
            <span className="text-3xl font-bold tracking-tight text-foreground">{deactivatedShops || 0}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Archived accounts (data preserved)</p>
        </div>
      </div>

      {/* System check */}
      <div className="panel p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-indigo-500" />
          <h2 className="text-base font-bold text-foreground">System Check</h2>
          <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold ${checks.every((c) => c.ok) ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'}`}>
            {checks.every((c) => c.ok) ? 'All good' : `${checks.filter((c) => !c.ok).length} to fix`}
          </span>
        </div>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {checks.map((c) => (
            <li key={c.label} className={`rounded-xl border p-3 text-sm ${c.ok ? 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30' : 'border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30'}`}>
              <div className="flex items-center gap-2 font-semibold text-foreground">
                {c.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertTriangle className="h-4 w-4 text-amber-600" />}
                {c.label}
              </div>
              {!c.ok && <p className="mt-1 text-xs text-muted-foreground">{c.fix}</p>}
            </li>
          ))}
        </ul>
      </div>

      {/* Monthly Subscription & Billing Status Card */}
      <div className="panel p-6 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400">
              <CreditCard className="h-4 w-4" />
            </span>
            <h2 className="text-base font-bold text-foreground">Monthly Subscriptions ({currentMonthName})</h2>
            <span className="rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2.5 py-0.5 text-xs font-bold font-mono">
              {formatPKR(SUBSCRIPTION_PRICE_PAISAS)} / month
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Projected MRR: <strong className="text-foreground font-mono">{formatPKR(mrrPaisas)}</strong> ({activeCount} active tenant {activeCount === 1 ? 'shop' : 'shops'}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <div className="text-left md:text-right">
            <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Collected This Month</div>
            <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400 font-mono">
              {formatPKR(monthCollected)} <span className="text-xs font-normal text-muted-foreground">({monthPaidList.length} Paid)</span>
            </div>
          </div>

          <div className="text-left md:text-right">
            <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Pending / Unpaid</div>
            <div className="text-lg font-bold text-amber-600 dark:text-amber-400 font-mono">
              {formatPKR(monthPending)} <span className="text-xs font-normal text-muted-foreground">({monthUnpaidList.length} Pending)</span>
            </div>
          </div>

          <Link
            href="/admin/subscriptions"
            className="btn btn-primary"
          >
            <span>Manage Subscriptions</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Two Column Layout: Recent Shops & Audit Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Shops (2 cols) */}
        <div className="lg:col-span-2 rounded-2xl border border-border bg-card shadow-xs flex flex-col">
          <div className="flex items-center justify-between p-6 border-b border-border">
            <div>
              <h2 className="text-base font-semibold text-foreground">Recent Shops</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Recently provisioned mobile shops</p>
            </div>
            <Link
              href="/admin/shops"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              <span>View all</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="overflow-x-auto flex-1">
            {recentShops.length === 0 ? (
              <div className="p-8 text-center">
                <Store className="h-10 w-10 text-muted-foreground mx-auto mb-2 opacity-50" />
                <p className="text-sm font-medium text-foreground">No shops provisioned yet</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Create your first shop tenant to get started.
                </p>
                <Link
                  href="/admin/shops/new"
                  className="btn btn-primary mt-4"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  <span>Create Shop</span>
                </Link>
              </div>
            ) : (
              <table className="sf-table">
                <thead>
                  <tr className="border-b border-border bg-muted/30 text-xs font-medium text-muted-foreground">
                    <th className="py-3 px-5">Shop ID</th>
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Owner</th>
                    <th className="py-3 px-4">City</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentShops.map((shop) => (
                    <tr key={shop.id} className="hover:bg-muted/40 transition-colors">
                      <td className="py-3.5 px-5 font-mono text-xs font-semibold text-foreground">
                        {shop.display_shop_id}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-foreground">
                        {shop.name}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted-foreground">
                        <div className="font-medium text-foreground">{shop.owner?.full_name || 'Unassigned'}</div>
                        <div className="text-[11px] text-muted-foreground truncate max-w-[150px]">
                          {shop.owner?.email || ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-muted-foreground">
                        {shop.city}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            shop.status === 'active'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                              : shop.status === 'suspended'
                              ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                              : 'bg-muted text-muted-foreground border border-border'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              shop.status === 'active'
                                ? 'bg-emerald-500'
                                : shop.status === 'suspended'
                                ? 'bg-amber-500'
                                : 'bg-muted-foreground'
                            }`}
                          />
                          {shop.status.charAt(0).toUpperCase() + shop.status.slice(1)}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <Link
                          href={`/admin/shops/${shop.id}`}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/10 transition-colors"
                        >
                          <span>Manage</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Audit Activity Card (1 col) */}
        <div className="rounded-2xl border border-border bg-card shadow-xs flex flex-col">
          <div className="flex items-center justify-between p-6 border-b border-border">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <h2 className="text-base font-semibold text-foreground">Recent Activity</h2>
            </div>
            <Link
              href="/admin/settings"
              className="text-xs font-semibold text-primary hover:underline"
            >
              All logs
            </Link>
          </div>

          <div className="p-4 flex-1">
            {!recentLogs || recentLogs.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No administrative activity logged yet.
              </div>
            ) : (
              <div className="space-y-3">
                {((recentLogs || []) as unknown as {
                  id: string;
                  action: string;
                  created_at: string;
                  metadata?: { reason?: string } | null;
                  shops?: { name: string; display_shop_id: string | null } | null;
                }[]).map((log) => {
                  const actionLabel = log.action.replace(/_/g, ' ').toUpperCase();
                  const targetShop = log.shops?.display_shop_id || log.shops?.name || 'Platform';
                  return (
                    <div
                      key={log.id}
                      className="rounded-xl border border-border/60 bg-muted/20 p-3 text-xs space-y-1 hover:bg-muted/40 transition-colors"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-foreground">{actionLabel}</span>
                        <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {new Date(log.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <div className="text-muted-foreground flex items-center gap-1">
                        <span className="font-mono text-[11px] text-foreground">{targetShop}</span>
                        {log.metadata?.reason && (
                          <span className="italic truncate max-w-[140px] text-[11px]">
                            — &ldquo;{log.metadata.reason}&rdquo;
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
