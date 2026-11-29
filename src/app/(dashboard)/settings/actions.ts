'use server';

import { createClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/auth';
import { shopProfileSchema, shopSettingsSchema } from '@/lib/validations';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { rpcErrorMessage } from '@/lib/rpc-error';

export async function updateShopProfile(formData: FormData) {
  // Matches the database policy: only the owner may edit shop details.
  const user = await requireRole(['shop_owner']);

  const raw = {
    name: formData.get('name') as string,
    city: formData.get('city') as string,
    address: (formData.get('address') as string) || undefined,
    phone: (formData.get('phone') as string) || undefined,
    email: (formData.get('email') as string) || undefined,
  };

  const result = shopProfileSchema.safeParse(raw);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const supabase = await createClient();

  const { data: updated, error } = await supabase
    .from('shops')
    .update({
      name: result.data.name,
      city: result.data.city,
      address: result.data.address || null,
      phone: result.data.phone || null,
      email: result.data.email || null,
    })
    .eq('id', user.shop_id!)
    .select('id');

  if (error || !updated || updated.length === 0) {
    return { error: 'Failed to update shop details.' };
  }

  revalidatePath('/settings');
  revalidatePath('/dashboard');
  return { success: true };
}

export async function updateShopPreferences(formData: FormData) {
  const user = await requireRole(['shop_owner']);

  const raw = {
    receipt_header: (formData.get('receipt_header') as string) || undefined,
    receipt_footer: (formData.get('receipt_footer') as string) || undefined,
    low_stock_threshold: Number(formData.get('low_stock_threshold')) || 5,
    default_payment_method: (formData.get('default_payment_method') as string) || 'cash',
    invoice_prefix: (formData.get('invoice_prefix') as string) || 'INV',
  };

  const result = shopSettingsSchema.safeParse(raw);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const supabase = await createClient();

  const { error } = await supabase
    .from('shop_settings')
    .upsert({
      shop_id: user.shop_id!,
      receipt_header: result.data.receipt_header || null,
      receipt_footer: result.data.receipt_footer || null,
      low_stock_threshold: result.data.low_stock_threshold,
      default_payment_method: result.data.default_payment_method,
      invoice_prefix: result.data.invoice_prefix,
    }, { onConflict: 'shop_id' });

  if (error) {
    return { error: 'Failed to save shop preferences.' };
  }

  revalidatePath('/settings/preferences');
  return { success: true };
}

const addStaffSchema = z.object({
  email: z.string().email('Invalid email address'),
  full_name: z.string().min(2, 'Name is required'),
  role: z.enum(['manager', 'cashier']),
  phone: z.string().optional(),
});

export async function addStaffMember(formData: FormData) {
  const user = await requireRole(['shop_owner']);

  const raw = {
    email: formData.get('email') as string,
    full_name: formData.get('full_name') as string,
    role: (formData.get('role') as string) || 'cashier',
    phone: (formData.get('phone') as string) || undefined,
  };

  const result = addStaffSchema.safeParse(raw);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const supabase = await createClient();

  // profiles RLS hides non-members, so look the account up through a
  // SECURITY DEFINER function restricted to shop owners (migration 011).
  const { data: profileId, error: lookupError } = await supabase.rpc('find_profile_id_by_email', {
    p_email: result.data.email,
  });

  if (lookupError) {
    return { error: rpcErrorMessage(lookupError, 'Could not look up this email address.') };
  }

  if (!profileId) {
    return {
      error:
        'User with this email has not signed up yet. Ask them to register first, or provide their existing ShopFlow account email.',
    };
  }
  const profile = { id: profileId as string };

  // Check if user already belongs to shop
  const { data: existingShopUser } = await supabase
    .from('shop_users')
    .select('id')
    .eq('shop_id', user.shop_id!)
    .eq('user_id', profile.id)
    .maybeSingle();

  if (existingShopUser) {
    return { error: 'This user is already a member of your shop.' };
  }

  const { error } = await supabase.from('shop_users').insert({
    shop_id: user.shop_id,
    user_id: profile.id,
    role: result.data.role,
    is_active: true,
  });

  if (error) {
    if (error.code === '23505') {
      return { error: 'This user already belongs to another shop.' };
    }
    return { error: 'Failed to assign user to shop.' };
  }

  revalidatePath('/settings/users');
  return { success: true };
}

const staffRoleSchema = z.enum(['manager', 'cashier']);
const shopUserIdSchema = z.string().uuid();

export async function updateStaffRole(shopUserId: string, role: 'manager' | 'cashier') {
  const user = await requireRole(['shop_owner']);

  // Server actions are callable with arbitrary arguments, so the TypeScript
  // type above is not a runtime guarantee.
  const parsedRole = staffRoleSchema.safeParse(role);
  if (!parsedRole.success || !shopUserIdSchema.safeParse(shopUserId).success) {
    return { error: 'Invalid role.' };
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from('shop_users')
    .update({ role: parsedRole.data })
    .eq('id', shopUserId)
    .eq('shop_id', user.shop_id!)
    .in('role', ['manager', 'cashier'])
    .neq('user_id', user.id)
    .select('id');

  if (error || !data || data.length === 0) {
    return { error: 'Failed to update role.' };
  }

  revalidatePath('/settings/users');
  return { success: true };
}

export async function toggleStaffStatus(shopUserId: string, isActive: boolean) {
  const user = await requireRole(['shop_owner']);

  if (!shopUserIdSchema.safeParse(shopUserId).success || typeof isActive !== 'boolean') {
    return { error: 'Invalid request.' };
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from('shop_users')
    .update({ is_active: isActive })
    .eq('id', shopUserId)
    .eq('shop_id', user.shop_id!)
    .in('role', ['manager', 'cashier'])
    .neq('user_id', user.id)
    .select('id');

  if (error || !data || data.length === 0) {
    if (error?.code === '23505') {
      return { error: 'This user already belongs to another shop.' };
    }
    return { error: 'Failed to update user status.' };
  }

  revalidatePath('/settings/users');
  return { success: true };
}
