import 'server-only';
import { headers } from 'next/headers';
import { getAdminClient } from '@/lib/supabase/admin';

// Stops password guessing: 5 wrong tries per email or 30 per network in 15 minutes.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_EMAIL = 5;
const MAX_PER_IP = 30;

async function clientIp(): Promise<string> {
  const h = await headers();
  const ip = h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',')[0] || '';
  return ip.trim().slice(0, 64);
}

/** Returns an error message when this email or network must wait. Fails open if the table is missing. */
export async function loginBlocked(email: string): Promise<string | null> {
  const db = getAdminClient();
  if (!db) return null;
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const ip = await clientIp();
  const [byEmail, byIp] = await Promise.all([
    db.from('login_attempts').select('id', { count: 'exact', head: true }).eq('email', email).gte('created_at', since),
    ip
      ? db.from('login_attempts').select('id', { count: 'exact', head: true }).eq('ip', ip).gte('created_at', since)
      : Promise.resolve({ count: 0, error: null }),
  ]);
  if (byEmail.error || byIp.error) return null;
  if ((byEmail.count ?? 0) >= MAX_PER_EMAIL || (byIp.count ?? 0) >= MAX_PER_IP) {
    return 'Too many wrong tries. Please wait 15 minutes and try again, or use "Forgot password".';
  }
  return null;
}

export async function recordLoginFailure(email: string): Promise<void> {
  const db = getAdminClient();
  if (!db) return;
  await db.from('login_attempts').insert({ email, ip: await clientIp() });
}

export async function clearLoginFailures(email: string): Promise<void> {
  const db = getAdminClient();
  if (!db) return;
  await db.from('login_attempts').delete().eq('email', email);
  // Old rows are not needed
  await db.from('login_attempts').delete().lt('created_at', new Date(Date.now() - 24 * 3600 * 1000).toISOString());
}
