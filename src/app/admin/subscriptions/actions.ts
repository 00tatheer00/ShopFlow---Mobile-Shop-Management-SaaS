'use server';

import { dbError } from '@/lib/db-error';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { requireSuperAdmin } from '@/lib/auth';
import { revalidatePath } from 'next/cache';
import { notifyShop } from '@/lib/shop-notify';
import { toRupees } from '@/lib/types';
import { SUBSCRIPTION_PRICE_PAISAS } from '@/lib/constants';

export interface ApprovePaymentPayload {
  subscriptionId: string;
  amountRupees?: number; // Defaults to 5000
  paymentMethod: string; // 'bank_transfer', 'easypaisa', 'jazzcash', 'cash'
  referenceId?: string;  // e.g. TR-8921829
  notes?: string;
  sendEmail?: boolean;
}

/**
 * Super Admin Action: Approve Monthly Payment for a Shop
 */
export async function approveSubscriptionPayment(payload: ApprovePaymentPayload) {
  const user = await requireSuperAdmin();
  const supabase = await createClient();
  const db = getAdminClient() || supabase;

  // 1. Fetch Subscription and Shop
  const { data: sub, error: subError } = await db
    .from('shop_subscriptions')
    .select('*, shop:shops(*)')
    .eq('id', payload.subscriptionId)
    .single();

  if (subError || !sub) {
    return { error: 'Subscription record not found.' };
  }

  const amountPaisas =
    payload.amountRupees && payload.amountRupees > 0
      ? Math.round(payload.amountRupees * 100)
      : sub.amount || SUBSCRIPTION_PRICE_PAISAS;
  const now = new Date().toISOString();

  // 2. Mark subscription as PAID
  const { error: updateError } = await db
    .from('shop_subscriptions')
    .update({
      status: 'paid',
      amount: amountPaisas,
      paid_at: now,
      payment_method: payload.paymentMethod,
      reference_id: payload.referenceId?.trim() || null,
      notes: payload.notes?.trim() || null,
      approved_by: user.id,
      approved_at: now,
      updated_at: now,
    })
    .eq('id', sub.id);

  if (updateError) {
    console.error('Update subscription error:', updateError);
    return { error: dbError(updateError, 'Failed to approve subscription payment.') };
  }

  // 3. Update Shop's active subscription status & expiry date (end of that billing month + 7 days grace)
  const [yearStr, monthStr] = sub.billing_month.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  // Last day of that month + 7 days grace
  const expiryDate = new Date(year, month, 7, 23, 59, 59).toISOString();

  await db
    .from('shops')
    .update({
      subscription_status: 'active',
      subscription_expires_at: expiryDate,
      updated_at: now,
    })
    .eq('id', sub.shop_id);

  // 4. Tell the shop inside the app (no email)
  if (payload.sendEmail !== false) {
    await notifyShop(db, {
      shopId: sub.shop_id,
      type: 'fee',
      title: 'Fees mil gayi, shukriya!',
      message: `${sub.month_name} ki ShopFlow fees Rs ${toRupees(amountPaisas).toLocaleString('en-PK')} mil gayi.${payload.referenceId ? ` Ref: ${payload.referenceId}` : ''}`,
      href: '/dashboard',
      ownerOnly: true,
      key: `fee_paid:${sub.id}:${now}`,
    });
  }

  // 6. Record Audit Log
  await supabase.from('audit_logs').insert({
    shop_id: sub.shop_id,
    user_id: user.id,
    action: 'settings_changed',
    entity_type: 'shop_subscriptions',
    entity_id: sub.id,
    metadata: {
      action: 'subscription_approved',
      month: sub.billing_month,
      amount_paisas: amountPaisas,
      method: payload.paymentMethod,
      reference_id: payload.referenceId,
    },
  });

  revalidatePath('/admin/subscriptions');
  revalidatePath(`/admin/shops/${sub.shop_id}`);
  revalidatePath('/admin/dashboard');

  return { success: true };
}

/**
 * Super Admin Action: Revoke / Mark Unpaid (if marked by mistake)
 */
export async function revokeSubscriptionPayment(subscriptionId: string) {
  const user = await requireSuperAdmin();
  const supabase = await createClient();
  const db = getAdminClient() || supabase;

  const { data: sub } = await db
    .from('shop_subscriptions')
    .select('id, shop_id, billing_month')
    .eq('id', subscriptionId)
    .single();

  if (!sub) return { error: 'Subscription not found.' };

  const { error } = await db
    .from('shop_subscriptions')
    .update({
      status: 'unpaid',
      paid_at: null,
      approved_by: null,
      approved_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', subscriptionId);

  if (error) return { error: dbError(error, 'Failed to revoke payment.') };

  await supabase.from('audit_logs').insert({
    shop_id: sub.shop_id,
    user_id: user.id,
    action: 'settings_changed',
    entity_type: 'shop_subscriptions',
    entity_id: sub.id,
    metadata: { action: 'subscription_revoked', month: sub.billing_month },
  });

  revalidatePath('/admin/subscriptions');
  revalidatePath(`/admin/shops/${sub.shop_id}`);
  return { success: true };
}

/**
 * Super Admin Action: Send Subscription Reminder Email to Shop Owner
 */
export async function sendSubscriptionReminder(subscriptionId: string, customNote?: string) {
  await requireSuperAdmin();
  const supabase = await createClient();
  const db = getAdminClient() || supabase;

  const { data: sub, error } = await db
    .from('shop_subscriptions')
    .select('*, shop:shops(*)')
    .eq('id', subscriptionId)
    .single();

  if (error || !sub) return { error: 'Subscription not found.' };

  const ok = await notifyShop(db, {
    shopId: sub.shop_id,
    type: 'fee',
    title: 'ShopFlow fees yaad-dihani',
    message: `${sub.month_name} ki fees Rs ${toRupees(sub.amount).toLocaleString('en-PK')} baqi hai. Jaldi jama karwa dein.${customNote ? ` ${customNote}` : ''}`,
    href: '/dashboard',
    ownerOnly: true,
    key: `fee_manual:${sub.id}:${new Date().toISOString()}`,
  });
  if (!ok) return { error: 'Could not add the reminder. Please try again.' };
  revalidatePath('/admin/subscriptions');
  return { success: true, recipient: 'the shop app' };
}

/**
 * Super Admin Action: Generate Invoices for Chosen Month
 */
export async function generateMonthlyBillsAction(month: string, monthName: string, dueDate: string) {
  await requireSuperAdmin();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    return { error: 'Please choose a valid month and due date.' };
  }
  const supabase = await createClient();
  const admin = getAdminClient();

  let count: number;
  if (admin) {
    // Bill every active shop at the fixed platform fee; existing bills are left as they are.
    const { data: shops, error: shopsError } = await admin
      .from('shops')
      .select('id')
      .eq('status', 'active')
      .is('deleted_at', null);
    if (shopsError) return { error: 'Could not load shops: ' + shopsError.message };
    const rows = (shops ?? []).map((s) => ({
      shop_id: s.id,
      billing_month: month,
      month_name: monthName,
      amount: SUBSCRIPTION_PRICE_PAISAS,
      due_date: dueDate,
      status: 'unpaid',
    }));
    const { data, error } = rows.length
      ? await admin
          .from('shop_subscriptions')
          .upsert(rows, { onConflict: 'shop_id,billing_month', ignoreDuplicates: true })
          .select('id')
      : { data: [], error: null };
    if (error) return { error: 'Failed to generate monthly bills: ' + error.message };
    count = data?.length ?? 0;
  } else {
    const { data, error } = await supabase.rpc('generate_monthly_shop_subscriptions', {
      p_month: month,
      p_month_name: monthName,
      p_due_date: dueDate,
    });
    if (error) return { error: 'Failed to generate monthly bills: ' + error.message };
    count = data ?? 0;
  }

  revalidatePath('/admin/subscriptions');
  revalidatePath('/admin/dashboard');
  return { success: true, count };
}
