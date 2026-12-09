import 'server-only';

export type ShopNoticeType = 'day_summary' | 'day_close' | 'fee' | 'backup' | 'system';

/**
 * Puts a notice in the shop's bell (and a toast when the app is open).
 * `key` stops the same notice being added twice. `ownerOnly` hides it from cashiers.
 * Never throws: a notice must not break the job that sends it.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function notifyShop(db: any, n: {
  shopId: string;
  type: ShopNoticeType;
  title: string;
  message: string;
  href?: string;
  ownerOnly?: boolean;
  key?: string;
}): Promise<boolean> {
  try {
    if (n.key) {
      const { data: existing, error } = await db
        .from('notifications')
        .select('id')
        .eq('shop_id', n.shopId)
        .eq('metadata->>key', n.key)
        .limit(1);
      if (error) return false;
      if (existing && existing.length) return false;
    }
    const { error } = await db.from('notifications').insert({
      shop_id: n.shopId,
      type: n.type,
      title: n.title.slice(0, 200),
      message: n.message.slice(0, 1000),
      entity_type: 'link',
      is_read: false,
      metadata: { href: n.href || '/dashboard', owner_only: !!n.ownerOnly, key: n.key || null },
    });
    return !error;
  } catch {
    return false;
  }
}
