'use server';

import { createClient } from '@/lib/supabase/server';
import { requireShopAccess, hasPermission } from '@/lib/auth';
import { createSaleSchema } from '@/lib/validations';
import { toPaisas, PaymentMethod } from '@/lib/types';
import { rpcErrorMessage } from '@/lib/rpc-error';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';

interface CreateSalePayload {
  customer_id?: string;
  items: {
    product_id: string;
    imei_record_id?: string;
    quantity: number;
    unit_price: number; // in rupees
  }[];
  discount?: number; // in rupees
  payment_method: PaymentMethod;
  amount_paid: number; // in rupees
  notes?: string;
  idempotency_key?: string;
}

export async function createSale(payload: CreateSalePayload) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'sales:create')) {
    return { error: 'You do not have permission to create sales.' };
  }

  const result = createSaleSchema.safeParse(payload);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const supabase = await createClient();

  // Checkout runs as one database transaction (see migration 011
  // process_sale): stock, IMEIs, payment, udhaar ledger, invoice numbering
  // and the audit log either all commit or all roll back. The shop and
  // cashier are derived from the session inside the database.
  const { data, error } = await supabase.rpc('process_sale', {
    p_customer_id: result.data.customer_id || null,
    p_items: result.data.items.map((item) => ({
      product_id: item.product_id,
      imei_record_id: item.imei_record_id || null,
      quantity: item.quantity,
      unit_price: toPaisas(item.unit_price),
    })),
    p_discount: toPaisas(result.data.discount || 0),
    p_payment_method: result.data.payment_method,
    p_amount_paid: toPaisas(result.data.amount_paid),
    p_notes: result.data.notes || null,
    p_idempotency_key: result.data.idempotency_key || null,
  });

  if (error || !data) {
    return { error: rpcErrorMessage(error, 'Failed to record sale transaction.') };
  }

  const sale = data as { sale_id: string; invoice_number: string; is_duplicate?: boolean };

  revalidatePath('/sales');
  revalidatePath('/products');
  revalidatePath('/udhaar');
  revalidatePath('/dashboard');

  return {
    success: true,
    saleId: sale.sale_id,
    invoiceNumber: sale.invoice_number,
    isDuplicate: Boolean(sale.is_duplicate),
  };
}

export async function cancelSale(saleId: string) {
  const user = await requireShopAccess();
  if (user.role !== 'shop_owner' && user.role !== 'manager') {
    return { error: 'You do not have permission to cancel sales.' };
  }

  if (!z.string().uuid().safeParse(saleId).success) {
    return { error: 'Sale record not found.' };
  }

  const supabase = await createClient();

  // Atomic, row-locked reversal (migration 011 cancel_sale): a second cancel
  // is rejected, so stock and udhaar can never be reversed twice.
  const { error } = await supabase.rpc('cancel_sale', { p_sale_id: saleId });

  if (error) {
    return { error: rpcErrorMessage(error, 'Failed to cancel sale.') };
  }

  revalidatePath('/sales');
  revalidatePath('/products');
  revalidatePath('/udhaar');
  revalidatePath('/dashboard');

  return { success: true };
}
