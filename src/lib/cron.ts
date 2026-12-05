import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';

/** Vercel Cron sends CRON_SECRET as a Bearer token; anything else is refused. */
export function cronAuthError(request: Request): NextResponse | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: 'CRON_SECRET is not set' }, { status: 503 });
  const got = Buffer.from(request.headers.get('authorization') || '');
  const want = Buffer.from(`Bearer ${secret}`);
  if (got.length !== want.length || !timingSafeEqual(got, want)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}

/** Active, non-deleted shops (optionally one, for previews). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function activeShops(admin: any, onlyId?: string | null): Promise<{ id: string; name: string }[]> {
  let q = admin.from('shops').select('id, name').eq('status', 'active').is('deleted_at', null).order('created_at');
  if (onlyId) q = q.eq('id', onlyId);
  const { data } = await q;
  return (data || []) as { id: string; name: string }[];
}

/** Email addresses of a shop's active owners. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function ownerEmails(admin: any, shopId: string): Promise<string[]> {
  const { data: owners } = await admin.from('shop_users').select('user_id').eq('shop_id', shopId).eq('role', 'shop_owner').eq('is_active', true);
  const ids = (owners || []).map((o: { user_id: string }) => o.user_id);
  if (!ids.length) return [];
  const { data: profiles } = await admin.from('profiles').select('email').in('id', ids);
  return [...new Set(((profiles || []) as { email: string | null }[]).map((p) => p.email).filter((e): e is string => Boolean(e)))];
}

export const prettyPktDate = (date: string) =>
  new Date(`${date}T12:00:00+05:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' });
