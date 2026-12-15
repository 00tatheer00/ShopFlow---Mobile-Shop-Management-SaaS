import type { Metadata } from 'next';
import { requireShopAccess } from '@/lib/auth';
import { hasPermission } from '@/lib/permissions';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { InvoiceForm, type FormProduct } from '../invoice/invoice-form';
import { isShopLocked } from '@/lib/shop-lock';
import { LockedNotice } from '@/components/dashboard/locked-notice';

export const metadata: Metadata = { title: 'New Sale' };

export default async function NewSalePage() {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'sales:create')) redirect('/dashboard');
  const supabase = await createClient();
  const shopId = user.shop_id!;
  if (await isShopLocked(supabase, shopId)) return <LockedNotice />;

  const [{ data: products }, { data: shop }, { data: settings }] = await Promise.all([
    supabase
      .from('products')
      // Only what the bill needs, and only items in stock (sold-out items cannot be billed)
      .select('id, name, model, sale_price, stock_quantity, is_imei_tracked, image_url, storage, color, pta_status, imei_records(id, imei_number, status)')
      .eq('shop_id', shopId)
      .eq('is_active', true)
      .gt('stock_quantity', 0)
      .eq('imei_records.status', 'in_stock')
      .order('name'),
    supabase.from('shops').select('name, phone, address, city, logo_url').eq('id', shopId).maybeSingle(),
    supabase.from('shop_settings').select('*').eq('shop_id', shopId).maybeSingle(),
  ]);

  const s = (settings || {}) as {
    receipt_header?: string | null;
    receipt_footer?: string | null;
    receipt_phones?: string | null;
    receipt_style?: string | null;
    tax_ntn?: string | null;
    tax_strn?: string | null;
    default_payment_method?: string | null;
  };

  return (
    <InvoiceForm
      products={(products || []) as unknown as FormProduct[]}
      shop={{
        name: shop?.name || user.shop?.name || 'Shop',
        phone: shop?.phone || null,
        address: shop?.address || null,
        city: shop?.city || null,
        logoUrl: shop?.logo_url || null,
        headerNote: s.receipt_header || null,
        footerNote: s.receipt_footer || null,
        phones: s.receipt_phones || null,
        billStyle: s.receipt_style === 'tax' ? 'tax' : 'shop',
        taxNtn: s.tax_ntn || null,
        taxStrn: s.tax_strn || null,
      }}
    />
  );
}
