'use server';

import { dbError } from '@/lib/db-error';
import { revalidatePath } from 'next/cache';
import { requireShopAccess } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { computeDaySummary } from '@/lib/day-summary';
import { isValidDateStr, pktTodayDateStr } from '@/lib/time';

const MISSING_TABLE = 'Day closing is not set up yet. Ask the admin to run SQL 022 (day_closings).';

function rupeesToPaisas(v: FormDataEntryValue | null): number | null {
  const n = Number(String(v ?? '').replace(/,/g, '').trim() || '0');
  if (!Number.isFinite(n) || n < 0 || n > 100_000_000) return null;
  return Math.round(n * 100);
}

export async function closeDay(formData: FormData) {
  const user = await requireShopAccess();
  const canManage = user.role === 'shop_owner' || user.role === 'manager';
  const today = pktTodayDateStr();
  const asked = String(formData.get('date') || today);
  // Staff close today only; owner/manager may also close or correct an earlier day.
  if (!isValidDateStr(asked) || asked > today || (!canManage && asked !== today)) {
    return { error: 'You can only close today.' };
  }
  const opening = rupeesToPaisas(formData.get('opening_cash'));
  const counted = rupeesToPaisas(formData.get('counted_cash'));
  if (opening === null || counted === null) return { error: 'Please enter valid cash amounts.' };
  if (String(formData.get('counted_cash') ?? '').trim() === '') return { error: 'Please count the cash in the drawer and enter it.' };
  const notes = String(formData.get('notes') || '').trim().slice(0, 500) || null;

  const supabase = await createClient();
  const shopId = user.shop_id!;
  const s = await computeDaySummary(supabase, shopId, asked);
  const expected = opening + s.cashReceived - s.cashExpenses - s.cashPhoneBuys;
  const row = {
    shop_id: shopId,
    business_date: asked,
    bills: s.bills,
    total_sales: s.totalSales,
    cash_received: s.cashReceived,
    online_received: s.onlineReceived,
    cash_expenses: s.cashExpenses,
    opening_cash: opening,
    expected_cash: expected,
    counted_cash: counted,
    difference: counted - expected,
    notes,
    // Column added by SQL 029; only sent when there is something to store
    ...(s.cashPhoneBuys ? { cash_phone_buys: s.cashPhoneBuys } : {}),
  };

  const { data: existing, error: readError } = await supabase
    .from('day_closings').select('id').eq('shop_id', shopId).eq('business_date', asked).maybeSingle();
  if (readError) return { error: /day_closings|schema cache|does not exist/i.test(readError.message) ? MISSING_TABLE : 'Could not save. Please try again.' };

  if (existing) {
    if (!canManage) return { error: 'Today is already closed. Only the owner or manager can change it.' };
    const { error } = await supabase
      .from('day_closings').update({ ...row, updated_at: new Date().toISOString() }).eq('id', existing.id);
    if (error) return { error: dbError(error, 'Could not update the closing. Please try again.') };
  } else {
    const { error } = await supabase.from('day_closings').insert({ ...row, closed_by: user.id });
    if (error) {
      if (error.code === '23505') return { error: 'This day was just closed by someone else. Refresh the page.' };
      return { error: /day_closings|schema cache|does not exist/i.test(error.message) ? MISSING_TABLE : 'Could not close the day. Please try again.' };
    }
  }
  revalidatePath('/day-end');
  return { success: true, difference: counted - expected };
}
