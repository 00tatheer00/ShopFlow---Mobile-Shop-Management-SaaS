import type { Metadata } from 'next';
import { requireRole } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { isShopLocked } from '@/lib/shop-lock';
import { LockedNotice } from '@/components/dashboard/locked-notice';
import { BuyForm } from './buy-form';

export const metadata: Metadata = { title: 'Buy Phone from Customer' };

export default async function BuyFromCustomerPage() {
  const user = await requireRole(['shop_owner', 'manager']);
  const supabase = await createClient();
  const shopId = user.shop_id!;
  if (await isShopLocked(supabase, shopId)) return <LockedNotice />;
  const { data: brands } = await supabase.from('brands').select('id, name').eq('shop_id', shopId).order('name');
  return <BuyForm brands={(brands || []) as { id: string; name: string }[]} />;
}
