'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { dbError } from '@/lib/db-error';

const MISSING = 'Ye feature chalane ke liye database update baqi hai. Admin se kahein: SQL 029 chalayein.';

function rupees(v: FormDataEntryValue | null): number | null {
  const s = String(v ?? '').replace(/[,\s]/g, '').trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > 100_000_000) return NaN;
  return Math.round(n * 100);
}
const text = (v: FormDataEntryValue | null, max: number) => String(v ?? '').trim().slice(0, max);

/** Owner/manager buys a phone from a customer: stock +1, money paid out recorded. */
export async function buyPhoneFromCustomer(formData: FormData): Promise<{ error?: string; buyId?: string; boughtBefore?: boolean }> {
  const user = await requireRole(['shop_owner', 'manager']);
  const phoneName = text(formData.get('phone_name'), 120);
  const imei = String(formData.get('imei') ?? '').replace(/\D/g, '');
  const sellerName = text(formData.get('seller_name'), 120);
  const cnic = String(formData.get('seller_cnic') ?? '').replace(/\D/g, '');
  const sellerPhone = String(formData.get('seller_phone') ?? '').replace(/[^\d+]/g, '').slice(0, 20);
  const paid = rupees(formData.get('price_paid'));
  const sale = rupees(formData.get('sale_price'));
  const method = String(formData.get('payment_method') || 'cash');
  const pta = String(formData.get('pta_status') || '');

  if (!phoneName) return { error: 'Phone ka naam likhein (maslan Samsung A15 ya iPhone 13).' };
  if (!/^\d{15}$/.test(imei)) return { error: `IMEI poore 15 digit ka likhein. Abhi ${imei.length} digit hain. (*#06# dabayein, IMEI screen par aa jayega)` };
  if (!sellerName) return { error: 'Bechne wale ka naam likhein.' };
  if (cnic && cnic.length !== 13) return { error: `CNIC 13 digit ka hota hai. Abhi ${cnic.length} digit hain.` };
  if (sellerPhone && sellerPhone.replace(/\D/g, '').length < 10) return { error: 'Bechne wale ka mobile number poora likhein (11 digit).' };
  if (paid === null || Number.isNaN(paid) || paid <= 0) return { error: 'Customer ko kitne paise diye? Raqam likhein.' };
  if (sale !== null && Number.isNaN(sale)) return { error: 'Sale price sirf number mein likhein.' };
  if (!['cash', 'easypaisa', 'jazzcash', 'bank_transfer', 'other'].includes(method)) return { error: 'Paise kaise diye? Cash ya online chunein.' };
  if (pta && !['pta', 'non_pta', 'jv'].includes(pta)) return { error: 'PTA ki value sahi nahi.' };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('buy_phone_from_customer', {
    p_shop_id: user.shop_id,
    p_phone_name: phoneName,
    p_imei: imei,
    p_price_paid: paid,
    p_sale_price: sale ?? 0,
    p_seller_name: sellerName,
    p_seller_cnic: cnic || null,
    p_seller_phone: sellerPhone || null,
    p_seller_address: text(formData.get('seller_address'), 200) || null,
    p_payment_method: method,
    p_brand_id: String(formData.get('brand_id') || '') || null,
    p_storage: text(formData.get('storage'), 20) || null,
    p_ram: text(formData.get('ram'), 20) || null,
    p_color: text(formData.get('color'), 40) || null,
    p_pta_status: pta || null,
    p_notes: text(formData.get('notes'), 500) || null,
  });
  if (error) {
    if (/buy_phone_from_customer|schema cache|does not exist/i.test(error.message)) return { error: MISSING };
    return { error: dbError(error, 'Phone save nahi hua.') };
  }
  const res = (data || {}) as { buy_id?: string; bought_before?: boolean };
  revalidatePath('/purchases/customer');
  revalidatePath('/products');
  revalidatePath('/day-end');
  revalidatePath('/dashboard');
  return { buyId: res.buy_id, boughtBefore: !!res.bought_before };
}
