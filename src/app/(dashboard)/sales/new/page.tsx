import type { Metadata } from 'next';
import { requireShopAccess } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { PosTerminal } from './pos-terminal';
import type { PaymentMethod } from '@/lib/types';

export const metadata: Metadata = { title: 'New Sale (POS)' };

export default async function NewSalePage() {
  const user = await requireShopAccess();
  const supabase = await createClient();

  // Parallelize all 5 POS queries concurrently in a single round-trip
  const [
    { data: products },
    { data: customers },
    { data: categories },
    { data: brands },
    { data: shop },
    { data: settings },
  ] = await Promise.all([
    supabase
      .from('products')
      .select(`
        *,
        imei_records(id, imei_number, status)
      `)
      .eq('shop_id', user.shop_id!)
      .eq('is_active', true)
      // Only phones still in stock (sold IMEIs used to be downloaded and thrown away)
      .eq('imei_records.status', 'in_stock')
      .order('name'),
    supabase
      .from('customers')
      .select('*')
      .eq('shop_id', user.shop_id!)
      .eq('is_active', true)
      .order('name'),
    supabase
      .from('product_categories')
      .select('*')
      .eq('shop_id', user.shop_id!)
      .order('name'),
    supabase
      .from('brands')
      .select('*')
      .eq('shop_id', user.shop_id!)
      .order('name'),
    supabase
      .from('shops')
      .select('name, phone, address, city, logo_url')
      .eq('id', user.shop_id!)
      .maybeSingle(),
    supabase
      .from('shop_settings')
      .select('*')
      .eq('shop_id', user.shop_id!)
      .maybeSingle(),
  ]);

  const activeProducts = (products || []).map((p) => ({
    ...p,
    imei_records: (p.imei_records as Array<{ id: string; imei_number: string; status: string }>) || [],
  }));

  return (
    <PosTerminal
      products={activeProducts}
      customers={customers || []}
      categories={categories || []}
      brands={brands || []}
      shopName={shop?.name || 'Mobile Shop'}
      shopPhone={shop?.phone || null}
      shopLogoUrl={shop?.logo_url || null}
      shopCity={shop?.city || null}
      headerNote={settings?.receipt_header || null}
      footerNote={settings?.receipt_footer || null}
      shopPhones={(settings as { receipt_phones?: string | null } | null)?.receipt_phones || null}
      billStyle={((settings as { receipt_style?: string } | null)?.receipt_style === 'tax' ? 'tax' : 'shop')}
      taxNtn={(settings as { tax_ntn?: string | null } | null)?.tax_ntn || null}
      taxStrn={(settings as { tax_strn?: string | null } | null)?.tax_strn || null}
      shopAddress={shop?.address || null}
      defaultPaymentMethod={(settings?.default_payment_method as PaymentMethod) || 'cash'}
    />
  );
}
