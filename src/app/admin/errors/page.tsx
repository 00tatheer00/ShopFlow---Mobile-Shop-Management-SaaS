import type { Metadata } from 'next';
import Link from 'next/link';
import { Bug } from 'lucide-react';
import { requireSuperAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { PageHeader } from '@/components/ui/kit';
import { nowMs } from '@/lib/time';

export const metadata: Metadata = { title: 'Errors' };
export const dynamic = 'force-dynamic';

type ErrRow = {
  id: number;
  shop_id: string | null;
  user_email: string | null;
  source: string;
  message: string;
  detail: string | null;
  path: string | null;
  created_at: string;
  shops?: { name: string; display_shop_id: string | null } | { name: string; display_shop_id: string | null }[] | null;
};

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });

export default async function AdminErrorsPage(props: { searchParams: Promise<{ shop?: string }> }) {
  await requireSuperAdmin();
  const db = getAdminClient() ?? (await createClient());
  const shopFilter = (await props.searchParams).shop;

  let q = db
    .from('app_errors')
    .select('id, shop_id, user_email, source, message, detail, path, created_at, shops(name, display_shop_id)')
    .order('created_at', { ascending: false })
    .limit(200);
  if (shopFilter) q = q.eq('shop_id', shopFilter);
  const { data, error } = await q;
  const rows = (data || []) as ErrRow[];
  const missing = error && /app_errors|schema cache|does not exist/i.test(error.message);

  const dayAgo = nowMs() - 86400000;
  const last24 = rows.filter((r) => new Date(r.created_at).getTime() > dayAgo).length;
  const byShop = new Map<string, { name: string; count: number }>();
  for (const r of rows) {
    const s = Array.isArray(r.shops) ? r.shops[0] : r.shops;
    if (!r.shop_id) continue;
    const e = byShop.get(r.shop_id) || { name: s?.name || 'Shop', count: 0 };
    e.count++;
    byShop.set(r.shop_id, e);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Errors"
        icon={Bug}
        tone="rose"
        description="Problems shops ran into, newest first. Kept for 60 days."
      />

      {missing ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          Run <b>supabase/migrations/029_cost_buys_errors_cleanup.sql</b> in the Supabase SQL Editor to start recording errors.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Last 24 hours</p>
              <p className={`mt-1 text-2xl font-extrabold ${last24 ? 'text-rose-600' : 'text-emerald-600'}`}>{last24}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Shown</p>
              <p className="mt-1 text-2xl font-extrabold text-foreground">{rows.length}</p>
            </div>
            <div className="col-span-2 rounded-xl border border-border bg-card p-4 sm:col-span-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Shops affected</p>
              <p className="mt-1 text-2xl font-extrabold text-foreground">{byShop.size}</p>
            </div>
          </div>

          {byShop.size > 0 && (
            <div className="flex flex-wrap gap-2">
              <Link href="/admin/errors" className={`btn ${shopFilter ? 'btn-outline' : 'btn-primary'}`}>All shops</Link>
              {[...byShop.entries()].sort((a, b) => b[1].count - a[1].count).map(([id, s]) => (
                <Link key={id} href={`/admin/errors?shop=${id}`} className={`btn ${shopFilter === id ? 'btn-primary' : 'btn-outline'}`}>
                  {s.name} · {s.count}
                </Link>
              ))}
            </div>
          )}

          {rows.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">No errors recorded. Everything is running fine.</div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">When</th>
                    <th className="px-4 py-3">Shop / user</th>
                    <th className="px-4 py-3">Page</th>
                    <th className="px-4 py-3">What the shop saw</th>
                    <th className="px-4 py-3">Technical detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((r) => {
                    const s = Array.isArray(r.shops) ? r.shops[0] : r.shops;
                    return (
                      <tr key={r.id} className="align-top">
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{when(r.created_at)}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-foreground">{s?.name || '—'}{s?.display_shop_id ? ` (${s.display_shop_id})` : ''}</p>
                          <p className="text-xs text-muted-foreground">{r.user_email || ''}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{r.path || '—'}<br /><span className="font-sans">{r.source === 'screen' ? 'Screen crash' : 'Save / action'}</span></td>
                        <td className="max-w-xs px-4 py-3 text-foreground">{r.message}</td>
                        <td className="max-w-sm break-words px-4 py-3 font-mono text-xs text-muted-foreground">{r.detail || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
