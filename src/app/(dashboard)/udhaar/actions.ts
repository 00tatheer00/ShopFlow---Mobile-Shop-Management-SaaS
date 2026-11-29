'use server';

import { createClient } from '@/lib/supabase/server';
import { requireShopAccess, hasPermission } from '@/lib/auth';
import { recordPaymentSchema } from '@/lib/validations';
import { toPaisas, PaymentMethod } from '@/lib/types';
import { rpcErrorMessage } from '@/lib/rpc-error';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

export async function recordUdhaarPayment(formData: FormData) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'udhaar:payment')) {
    return { error: 'You do not have permission to record payments.' };
  }

  const raw = {
    customer_id: formData.get('customer_id') as string,
    amount: Number(formData.get('amount')) || 0,
    payment_method: (formData.get('payment_method') as PaymentMethod) || 'cash',
    reference: (formData.get('reference') as string) || undefined,
    notes: (formData.get('notes') as string) || undefined,
  };

  const result = recordPaymentSchema.safeParse(raw);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const amountPaisas = toPaisas(result.data.amount);
  if (amountPaisas <= 0) {
    return { error: 'Payment amount must be greater than zero.' };
  }

  const supabase = await createClient();

  // Atomic and customer-row-locked (migration 011): balance checks, the
  // payment row, ledger entry and audit log commit together.
  const { error } = await supabase.rpc('record_udhaar_payment', {
    p_customer_id: result.data.customer_id,
    p_amount: amountPaisas,
    p_payment_method: result.data.payment_method,
    p_reference: result.data.reference || null,
    p_notes: result.data.notes || null,
  });

  if (error) {
    return { error: rpcErrorMessage(error, 'Failed to record payment transaction.') };
  }

  revalidatePath('/udhaar');
  revalidatePath('/customers');
  revalidatePath('/dashboard');
  return { success: true };
}

const manualCreditSchema = z.object({
  customer_id: z.string().uuid('Customer is required'),
  amount: z.number().min(1, 'Amount must be greater than 0'),
  description: z.string().min(1, 'Description is required').max(500),
});

export async function addManualUdhaarCredit(formData: FormData) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'udhaar:payment')) {
    return { error: 'You do not have permission to add credit.' };
  }

  const raw = {
    customer_id: formData.get('customer_id') as string,
    amount: Number(formData.get('amount')) || 0,
    description: formData.get('description') as string,
  };

  const result = manualCreditSchema.safeParse(raw);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const supabase = await createClient();

  const { error } = await supabase.rpc('add_udhaar_credit', {
    p_customer_id: result.data.customer_id,
    p_amount: toPaisas(result.data.amount),
    p_description: result.data.description,
  });

  if (error) {
    return { error: rpcErrorMessage(error, 'Failed to add udhaar credit.') };
  }

  revalidatePath('/udhaar');
  revalidatePath('/customers');
  revalidatePath('/dashboard');
  return { success: true };
}
