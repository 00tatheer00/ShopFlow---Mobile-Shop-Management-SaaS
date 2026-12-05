'use server';

import { revalidatePath } from 'next/cache';
import { getAuthUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

/** Switch the active branch. The database checks membership (set_active_shop). */
export async function switchShop(shopId: string) {
  const user = await getAuthUser();
  if (!user.shops?.some((s) => s.id === shopId)) return { error: 'You are not a member of this shop.' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('set_active_shop', { p_shop_id: shopId });
  if (error) return { error: /function|schema cache/i.test(error.message) ? 'Branches need the latest database update (SQL 026).' : 'Could not switch shop.' };
  revalidatePath('/', 'layout');
  return { success: true };
}
