import type { Metadata } from 'next';
import { requireRole } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { PurchaseForm } from './purchase-form';
import type { Product } from '@/lib/types';

export const metadata: Metadata = { title: 'New Purchase' };

export default async function NewPurchasePage() {
  const user = await requireRole(['shop_owner', 'manager']);
  const supabase = await createClient();

  // Fetch suppliers and products concurrently in a single round-trip
  const [{ data: suppliers }, { data: products }] = await Promise.all([
    supabase
      .from('suppliers')
      .select('*')
      .eq('shop_id', user.shop_id!)
      .eq('is_active', true)
      .order('name'),
    supabase
      .from('products')
      .select('id, name, model, is_imei_tracked, purchase_price, sale_price, stock_quantity')
      .eq('shop_id', user.shop_id!)
      .eq('is_active', true)
      // Phones bought from customers are one-off items, not restocked from suppliers
      .or('notes.is.null,notes.neq.Customer se khareeda')
      .order('name'),
  ]);

  return (
    <PurchaseForm
      suppliers={suppliers || []}
      products={(products || []) as unknown as Product[]}
    />
  );
}
