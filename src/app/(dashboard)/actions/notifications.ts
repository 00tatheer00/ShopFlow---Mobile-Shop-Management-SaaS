'use server';

import { createClient } from '@/lib/supabase/server';
import { requireShopAccess } from '@/lib/auth';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { notifyShop } from '@/lib/shop-notify';
import { pktHour, pktTodayDateStr } from '@/lib/time';

export interface AppNotification {
  id: string;
  shop_id: string;
  type: 'low_stock' | 'system' | 'day_summary' | 'day_close' | 'fee' | 'backup';
  title: string;
  message: string;
  entity_type?: string | null;
  entity_id?: string | null;
  is_read: boolean;
  metadata?: Record<string, unknown> | null;
  created_at: string;
}

const READ_COOKIE_NAME = 'shopflow_read_notifications';

async function getFallbackReadIds(): Promise<Set<string>> {
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(READ_COOKIE_NAME)?.value;
    if (!raw) return new Set();
    return new Set(JSON.parse(decodeURIComponent(raw)));
  } catch {
    return new Set();
  }
}

async function markFallbackReadId(id: string): Promise<void> {
  try {
    const cookieStore = await cookies();
    const set = await getFallbackReadIds();
    set.add(id);
    cookieStore.set(READ_COOKIE_NAME, encodeURIComponent(JSON.stringify(Array.from(set))), {
      path: '/',
      maxAge: 60 * 60 * 24 * 30, // 30 days
      httpOnly: true,
      sameSite: 'lax',
    });
  } catch {
    // Non-critical cookie failure
  }
}

async function markAllFallbackRead(ids: string[]): Promise<void> {
  try {
    const cookieStore = await cookies();
    const set = await getFallbackReadIds();
    ids.forEach((id) => set.add(id));
    cookieStore.set(READ_COOKIE_NAME, encodeURIComponent(JSON.stringify(Array.from(set))), {
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
      httpOnly: true,
      sameSite: 'lax',
    });
  } catch {
    // Non-critical cookie failure
  }
}

/**
 * Bell data. To keep database traffic low the bell polls with
 * `knownLatestId`: if the newest notice is still the same, only one tiny
 * row is read and `unchanged` comes back. The low-stock scan (reads every
 * product) and the Day Closing reminder run only when `scanStock` is true
 * (first load and about every 10 minutes).
 */
export async function getNotifications(opts: { scanStock?: boolean; knownLatestId?: string | null } = {}): Promise<{
  notifications: AppNotification[];
  unreadCount: number;
  latestId?: string | null;
  unchanged?: boolean;
}> {
  const user = await requireShopAccess();
  if (!user.shop_id) {
    return { notifications: [], unreadCount: 0 };
  }

  const supabase = await createClient();
  const scanStock = opts.scanStock !== false;

  if (!scanStock && opts.knownLatestId) {
    const { data: head, error: headErr } = await supabase
      .from('notifications')
      .select('id')
      .eq('shop_id', user.shop_id)
      .order('created_at', { ascending: false })
      .limit(1);
    if (!headErr && head?.[0]?.id === opts.knownLatestId) {
      return { notifications: [], unreadCount: 0, latestId: opts.knownLatestId, unchanged: true };
    }
  }

  // 1. Products at or below their low stock threshold (only on a stock scan)
  let lowStockProducts: { id: string; name: string; model: string | null; stock_quantity: number; low_stock_threshold: number | null }[] = [];
  if (scanStock) {
    const { data: products } = await supabase
      .from('products')
      .select('id, name, model, stock_quantity, low_stock_threshold')
      .eq('shop_id', user.shop_id)
      .eq('is_active', true)
      .order('stock_quantity', { ascending: true });
    lowStockProducts = (products || []).filter((p) => p.stock_quantity <= (p.low_stock_threshold ?? 5));
  }
  let latestId: string | null = null;

  // 2. Try to sync with database notifications table
  let dbNotifications: AppNotification[] = [];
  let tableAvailable = true;

  try {
    const { data: existingRows, error: fetchErr } = await supabase
      .from('notifications')
      .select('*')
      .eq('shop_id', user.shop_id)
      .order('created_at', { ascending: false })
      .limit(30);

    if (fetchErr) {
      tableAvailable = false;
    } else {
      dbNotifications = (existingRows || []) as AppNotification[];
      latestId = dbNotifications[0]?.id ?? null;

      // Evening reminder (8 pm onward) when today's Day Closing is not done yet
      const today = pktTodayDateStr();
      if (scanStock && pktHour() >= 20) {
        const { data: closed, error: closeErr } = await supabase
          .from('day_closings')
          .select('id')
          .eq('shop_id', user.shop_id)
          .eq('business_date', today)
          .limit(1);
        if (!closeErr && !(closed && closed.length)) {
          const added = await notifyShop(supabase, {
            shopId: user.shop_id,
            type: 'day_close',
            title: 'Day Closing baqi hai',
            message: 'Dukaan band karne se pehle galla gin kar Day Closing kar lein.',
            href: '/day-end',
            key: `day_close:${today}`,
          });
          if (added) {
            const { data: fresh } = await supabase.from('notifications').select('*').eq('shop_id', user.shop_id).eq('metadata->>key', `day_close:${today}`).limit(1);
            if (fresh?.[0]) {
              dbNotifications.unshift(fresh[0] as AppNotification);
              latestId = (fresh[0] as AppNotification).id;
            }
          }
        }
      }

      // Owner-only notices (profit, fees, backup) are hidden from cashiers
      if (user.role === 'cashier') {
        dbNotifications = dbNotifications.filter((n) => !(n.metadata as { owner_only?: boolean } | null)?.owner_only);
      }

      // Create new low-stock notification entries in the database if not already existing.
      // Checked against ALL unread product notices, not just the 30 shown.
      const { data: openLow } = !lowStockProducts.length ? { data: [] } : await supabase
        .from('notifications')
        .select('entity_id')
        .eq('shop_id', user.shop_id)
        .eq('entity_type', 'product')
        .eq('is_read', false)
        .limit(2000);
      const notifiedIds = new Set((openLow || []).map((r: { entity_id: string | null }) => r.entity_id));
      for (const prod of lowStockProducts) {
        const alreadyNotified = notifiedIds.has(prod.id);

        if (!alreadyNotified) {
          const isOut = prod.stock_quantity === 0;
          const newNotif = {
            shop_id: user.shop_id,
            user_id: user.id,
            type: 'low_stock',
            title: `${prod.name}${prod.model ? ` (${prod.model})` : ''}`,
            message: isOut
              ? stockMessage(0)
              : stockMessage(prod.stock_quantity),
            entity_type: 'product',
            entity_id: prod.id,
            is_read: false,
            metadata: {
              stock_quantity: prod.stock_quantity,
              low_stock_threshold: prod.low_stock_threshold,
            },
          };

          const { data: inserted } = await supabase
            .from('notifications')
            .insert(newNotif)
            .select('*')
            .single();

          if (inserted) {
            dbNotifications.unshift(inserted as AppNotification);
            latestId = (inserted as AppNotification).id;
          }
        }
      }
    }
  } catch {
    tableAvailable = false;
  }

  // 3. If table is available, return sorted DB notifications
  if (tableAvailable && dbNotifications.length > 0) {
    const unreadCount = dbNotifications.filter((n) => !n.is_read).length;
    return { notifications: dbNotifications, unreadCount, latestId };
  }
  if (tableAvailable) return { notifications: [], unreadCount: 0, latestId };

  // 4. Fallback: Synthesize live low stock notifications directly from products table
  const fallbackReadIds = await getFallbackReadIds();
  const synthesized: AppNotification[] = lowStockProducts.map((prod) => {
    const notifId = `notif_low_${prod.id}`;
    const isOut = prod.stock_quantity === 0;
    const isRead = fallbackReadIds.has(notifId);

    return {
      id: notifId,
      shop_id: user.shop_id!,
      type: 'low_stock',
      title: `${prod.name}${prod.model ? ` (${prod.model})` : ''}`,
      message: isOut
        ? stockMessage(0)
        : stockMessage(prod.stock_quantity),
      entity_type: 'product',
      entity_id: prod.id,
      is_read: isRead,
      metadata: {
        stock_quantity: prod.stock_quantity,
        low_stock_threshold: prod.low_stock_threshold,
      },
      created_at: new Date().toISOString(),
    };
  });

  const unreadCount = synthesized.filter((n) => !n.is_read).length;
  return { notifications: synthesized, unreadCount };
}

export async function markNotificationAsRead(id: string) {
  const user = await requireShopAccess();
  if (!user.shop_id) return { success: false };

  // Always mark fallback
  await markFallbackReadId(id);

  // If DB table available, update it
  try {
    const supabase = await createClient();
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)
      .eq('shop_id', user.shop_id);
  } catch {
    // Fallback handled
  }

  revalidatePath('/', 'layout');
  return { success: true };
}

export async function markAllNotificationsAsRead(ids?: string[]) {
  const user = await requireShopAccess();
  if (!user.shop_id) return { success: false };

  if (ids && ids.length > 0) {
    await markAllFallbackRead(ids);
  }

  try {
    const supabase = await createClient();
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('shop_id', user.shop_id)
      .eq('is_read', false);
  } catch {
    // Fallback handled
  }

  revalidatePath('/', 'layout');
  return { success: true };
}

function stockMessage(qty: number) {
  return qty <= 0 ? 'Stock khatam. Naya maal mangwayein.' : `Sirf ${qty} bacha hai. Naya maal mangwayein.`;
}
