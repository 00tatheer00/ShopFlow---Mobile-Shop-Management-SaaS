import 'server-only';

/** True when the shop is read-only because a monthly fee is 7+ days overdue (SQL 026). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function isShopLocked(supabase: any, shopId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('shop_billing_locked', { p_shop_id: shopId });
  if (error) return false; // older database without the lock: never block
  return data === true;
}
