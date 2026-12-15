/**
 * Turns a database / Supabase error into a message the shopkeeper can act on.
 * Never hide the reason behind "Failed, try again": if we cannot map it, the
 * real reason is shown after the fallback text.
 */
import { logAppError } from '@/lib/error-log';

type DbErr = { code?: string; message?: string; details?: string; hint?: string } | null | undefined;

const SUPPORT = 'WhatsApp 03143176526';

export function dbError(err: unknown, fallback: string): string {
  const text = mapDbError(err, fallback);
  const e = (err ?? null) as DbErr;
  // Problems caused by normal use (duplicate, shop locked, our own checks) are not logged
  const code = e?.code || '';
  const low = `${e?.message || ''}`.toLowerCase();
  const expected = code === '23505' || code === 'P0001' || /suspended|not active|lock|jwt|session/.test(low);
  if (e && !expected) {
    logAppError({ source: 'action', message: text, detail: [code, e.message, e.details, e.hint].filter(Boolean).join(' | ') });
  }
  return text;
}

function mapDbError(err: unknown, fallback: string): string {
  const e = (err ?? null) as DbErr;
  const code = e?.code || '';
  const msg = `${e?.message || ''} ${e?.details || ''}`.trim();
  const low = msg.toLowerCase();

  if (!e) return fallback;
  if (low.includes('not active') || low.includes('inactive shop')) return `Aap ki shop abhi active nahi hai, is liye save nahi hua. Admin se rabta karein: ${SUPPORT}.`;
  if (low.includes('not assigned to a shop')) return `Aap ka account kisi shop se juda nahi. Admin se rabta karein: ${SUPPORT}.`;
  if (low.includes('suspended')) return `Aap ki shop abhi band (suspended) hai, is liye save nahi hua. Admin se rabta karein: ${SUPPORT}.`;
  if (low.includes('fee') && low.includes('lock')) return `Fees baqi hone ki wajah se shop lock hai. Fees jama karwa kar dobara koshish karein.`;
  if (code === '23505' || low.includes('duplicate key')) return 'Ye pehle se mojood hai (same naam ya number). Naam/number badal kar dobara koshish karein.';
  if (code === '23503' || low.includes('foreign key')) return 'Ye cheez kisi aur record se judi hai (bill, Stock In waghera), is liye ye kaam nahi ho sakta.';
  if (code === '23514' || low.includes('check constraint')) return `Koi value sahi nahi hai (${shortConstraint(msg)}). Khane check karke dobara save karein.`;
  if (code === '23502' || low.includes('null value')) return 'Koi zaroori khana khali hai. Star (*) wale khane bharein.';
  if (code === '22P02' || code === '22003' || low.includes('invalid input')) return 'Koi number ya value ghalat format mein hai. Sirf number likhein.';
  if (code === '42501' || low.includes('row-level security') || low.includes('permission denied')) return 'Aap ko is kaam ki ijazat nahi. Shop owner se kahein.';
  if (low.includes('jwt') || low.includes('session') || code === 'PGRST301') return 'Login ka waqt khatam ho gaya. Page refresh karke dobara login karein.';
  if (code === 'PGRST204' || code === '42703' || low.includes('does not exist')) return `Database update baqi hai, is liye save nahi hua. Admin se rabta karein: ${SUPPORT}.`;
  if (low.includes('fetch failed') || low.includes('network') || low.includes('timeout')) return 'Internet ya server se rabta nahi hua. Internet check karke dobara koshish karein.';
  // Our own database checks (RAISE EXCEPTION) already explain the problem.
  if (code === 'P0001' && e?.message) return e.message;
  const reason = msg.replace(/\s+/g, ' ').slice(0, 140);
  return reason ? `${fallback} Wajah: ${reason}` : fallback;
}

function shortConstraint(msg: string) {
  const m = msg.match(/constraint "([^"]+)"/);
  return m ? m[1].replace(/_/g, ' ') : 'check';
}
