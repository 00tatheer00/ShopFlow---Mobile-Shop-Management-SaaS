'use server';

import { dbError } from '@/lib/db-error';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { createStaffSchema, shopProfileSchema, shopSettingsSchema } from '@/lib/validations';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

const SERVICE_KEY_MISSING =
  'Server is missing SUPABASE_SERVICE_ROLE_KEY. Please contact ShopFlow support.';

export async function updateShopProfile(formData: FormData) {
  const user = await requireRole(['shop_owner', 'manager']);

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

  // Shop rows are only writable by the platform (RLS), so that shop users can
  // never change their own status/subscription. After the role check above we
  // update ONLY the profile columns with the server admin client.
  // (Before this fix the update silently changed 0 rows and still said "saved".)
  const admin = getAdminClient();
  if (!admin) return { error: SERVICE_KEY_MISSING };

  const { data: updated, error } = await admin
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
    return { error: dbError(error, 'Failed to update shop details.') };
  }

  revalidatePath('/settings');
  revalidatePath('/', 'layout');
  return { success: true };
}

export async function updateShopPreferences(formData: FormData) {
  const user = await requireRole(['shop_owner', 'manager']);

  const thresholdRaw = formData.get('low_stock_threshold');
  const raw = {
    receipt_header: (formData.get('receipt_header') as string) || undefined,
    receipt_footer: (formData.get('receipt_footer') as string) || undefined,
    receipt_phones: ((formData.get('receipt_phones') as string) || '').trim() || undefined,
    low_stock_threshold:
      thresholdRaw === null || String(thresholdRaw).trim() === '' ? 5 : Number(thresholdRaw),
    default_payment_method: (formData.get('default_payment_method') as string) || 'cash',
    invoice_prefix: ((formData.get('invoice_prefix') as string) || 'INV').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'INV',
  };

  const result = shopSettingsSchema.safeParse(raw);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  // RLS only lets the owner write shop_settings; managers are allowed by the
  // page, so write through the admin client after the role check.
  const client = getAdminClient() ?? (await createClient());

  const row = {
    shop_id: user.shop_id!,
    receipt_header: result.data.receipt_header || null,
    receipt_footer: result.data.receipt_footer || null,
    low_stock_threshold: result.data.low_stock_threshold,
    default_payment_method: result.data.default_payment_method,
    invoice_prefix: result.data.invoice_prefix,
  };
  const taxId = (k: string) => String(formData.get(k) || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20) || null;
  const extras = {
    receipt_phones: result.data.receipt_phones || null,
    receipt_style: formData.get('receipt_style') === 'tax' ? 'tax' : 'shop',
    tax_ntn: taxId('tax_ntn'),
    tax_strn: taxId('tax_strn'),
  };
  const maxPct = Number(formData.get('max_discount_percent'));
  const wa = String(formData.get('owner_whatsapp') || '').replace(/[^\d+]/g, '').slice(0, 20);
  const extras026 = {
    max_discount_percent: Number.isFinite(maxPct) ? Math.min(100, Math.max(0, Math.round(maxPct))) : 10,
    owner_whatsapp: wa || null,
  };
  let { error } = await client.from('shop_settings').upsert({ ...row, ...extras, ...extras026 }, { onConflict: 'shop_id' });
  // Older database without SQL 026: save without the new fields
  if (error && /max_discount_percent|owner_whatsapp/.test(error.message)) {
    ({ error } = await client.from('shop_settings').upsert({ ...row, ...extras }, { onConflict: 'shop_id' }));
  }
  // Older database without the newer columns (SQL 023/024): save what it has.
  if (error && /receipt_style|tax_ntn|tax_strn/.test(error.message)) {
    ({ error } = await client
      .from('shop_settings')
      .upsert({ ...row, receipt_phones: extras.receipt_phones }, { onConflict: 'shop_id' }));
  }
  if (error && /receipt_phones/.test(error.message)) {
    ({ error } = await client.from('shop_settings').upsert(row, { onConflict: 'shop_id' }));
  }

  if (error) {
    return { error: dbError(error, 'Failed to save shop preferences.') };
  }

  revalidatePath('/settings/preferences');
  revalidatePath('/sales/new');
  revalidatePath('/sales');
  return { success: true };
}

/**
 * Add a staff member. Creates the login (email + password) directly, because
 * asking shop staff to "sign up first" never worked: there is no sign-up page
 * and RLS hides other users' profiles from the owner.
 */
export async function addStaffMember(formData: FormData) {
  const user = await requireRole(['shop_owner']);

  const raw = {
    full_name: ((formData.get('full_name') as string) || '').trim(),
    email: ((formData.get('email') as string) || '').trim().toLowerCase(),
    password: (formData.get('password') as string) || '',
    phone: (formData.get('phone') as string) || undefined,
    role: (formData.get('role') as string) || 'cashier',
  };

  const result = createStaffSchema.safeParse(raw);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const admin = getAdminClient();
  if (!admin) return { error: SERVICE_KEY_MISSING };

  // Existing account?
  const { data: profile } = await admin
    .from('profiles')
    .select('id')
    .eq('email', result.data.email)
    .maybeSingle();

  let userId = profile?.id as string | undefined;

  if (userId) {
    const { data: memberships } = await admin
      .from('shop_users')
      .select('shop_id, is_active')
      .eq('user_id', userId);
    if (memberships?.some((m) => m.shop_id === user.shop_id)) {
      return { error: 'This person is already in your staff list.' };
    }
    if (memberships?.some((m) => m.is_active)) {
      return { error: 'This email is already used by another shop. Please use a different email.' };
    }
  } else {
    const { data: created, error: authError } = await admin.auth.admin.createUser({
      email: result.data.email,
      password: result.data.password,
      email_confirm: true,
      user_metadata: { full_name: result.data.full_name, phone: result.data.phone || null },
    });
    if (authError || !created.user) {
      return { error: authError?.message || 'Could not create the staff login.' };
    }
    userId = created.user.id;
    await admin.from('profiles').upsert({
      id: userId,
      email: result.data.email,
      full_name: result.data.full_name,
      phone: result.data.phone || null,
    });
  }

  const { error } = await admin.from('shop_users').insert({
    shop_id: user.shop_id,
    user_id: userId,
    role: result.data.role,
    is_active: true,
  });

  if (error) {
    return { error: dbError(error, 'Failed to add staff member to your shop.') };
  }

  await admin.from('audit_logs').insert({
    shop_id: user.shop_id,
    user_id: user.id,
    action: 'user_created',
    entity_type: 'user',
    entity_id: userId,
    metadata: { email: result.data.email, role: result.data.role },
  });

  revalidatePath('/settings/users');
  return { success: true };
}

const staffRoleSchema = z.enum(['manager', 'cashier']);

/** Load a staff row of the caller's shop that the owner is allowed to change. */
async function getEditableStaff(shopUserId: string, ownerId: string, shopId: string) {
  const supabase = await createClient();
  const { data: member } = await supabase
    .from('shop_users')
    .select('id, user_id, role')
    .eq('id', shopUserId)
    .eq('shop_id', shopId)
    .maybeSingle();

  if (!member) return { error: 'Staff member not found.' } as const;
  if (member.user_id === ownerId) return { error: 'You cannot change your own account here.' } as const;
  if (member.role === 'shop_owner' || member.role === 'super_admin') {
    return { error: 'The shop owner account cannot be changed here.' } as const;
  }
  return { member, supabase } as const;
}

export async function updateStaffRole(shopUserId: string, role: 'manager' | 'cashier') {
  const user = await requireRole(['shop_owner']);

  // Server actions can be called with ANY argument from the browser —
  // never trust `role` without validating it.
  const parsedRole = staffRoleSchema.safeParse(role);
  if (!parsedRole.success) return { error: 'Invalid role.' };

  const found = await getEditableStaff(shopUserId, user.id, user.shop_id!);
  if ('error' in found) return { error: found.error };

  const { error } = await found.supabase
    .from('shop_users')
    .update({ role: parsedRole.data })
    .eq('id', shopUserId)
    .eq('shop_id', user.shop_id!);

  if (error) {
    return { error: dbError(error, 'Failed to update role.') };
  }

  revalidatePath('/settings/users');
  return { success: true };
}

export async function toggleStaffStatus(shopUserId: string, isActive: boolean) {
  const user = await requireRole(['shop_owner']);

  const found = await getEditableStaff(shopUserId, user.id, user.shop_id!);
  if ('error' in found) return { error: found.error };

  const { error } = await found.supabase
    .from('shop_users')
    .update({ is_active: Boolean(isActive) })
    .eq('id', shopUserId)
    .eq('shop_id', user.shop_id!);

  if (error) {
    return { error: dbError(error, 'Failed to update user status.') };
  }

  revalidatePath('/settings/users');
  return { success: true };
}

/** Owner sets a new password for a staff member (e.g. cashier forgot it). */
export async function resetStaffPassword(shopUserId: string, newPassword: string) {
  const user = await requireRole(['shop_owner']);

  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    return { error: 'Password must be at least 8 characters.' };
  }

  const found = await getEditableStaff(shopUserId, user.id, user.shop_id!);
  if ('error' in found) return { error: found.error };

  const admin = getAdminClient();
  if (!admin) return { error: SERVICE_KEY_MISSING };

  const { error } = await admin.auth.admin.updateUserById(found.member.user_id, { password: newPassword });
  if (error) return { error: dbError(error, 'Could not change password. Please try again.') };

  return { success: true };
}

// ---------------------------------------------------------------------------
// Shop logo
// ---------------------------------------------------------------------------

const LOGO_BUCKET = 'shop-logos';
const MAX_LOGO_BYTES = 600 * 1024; // the browser shrinks photos to ~512px first

/** Detect the real image type from the file's first bytes (never trust the name or browser type). */
function sniffImageType(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'RIFF' &&
    String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

type AdminClient = NonNullable<ReturnType<typeof getAdminClient>>;

/** Public bucket for logos (read by receipts and the app bar); created on first use. */
async function ensureLogoBucket(admin: AdminClient) {
  const { data } = await admin.storage.getBucket(LOGO_BUCKET);
  if (data) return;
  await admin.storage.createBucket(LOGO_BUCKET, {
    public: true,
    fileSizeLimit: MAX_LOGO_BYTES,
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
  });
}

async function removeOldLogos(admin: AdminClient, shopId: string, keep?: string) {
  const { data: files } = await admin.storage.from(LOGO_BUCKET).list(shopId, { limit: 100 });
  const stale = (files || []).map((f) => `${shopId}/${f.name}`).filter((p) => p !== keep);
  if (stale.length) await admin.storage.from(LOGO_BUCKET).remove(stale);
}

export async function uploadShopLogo(formData: FormData) {
  const user = await requireRole(['shop_owner', 'manager']);
  const admin = getAdminClient();
  if (!admin) return { error: SERVICE_KEY_MISSING };

  const file = formData.get('logo');
  if (!(file instanceof File) || file.size === 0) {
    return { error: 'Please choose a picture.' };
  }
  if (file.size > MAX_LOGO_BYTES) {
    return { error: 'This picture is too large. Please choose a smaller one.' };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) {
    return { error: 'Only PNG, JPG or WebP pictures can be used as a logo.' };
  }

  await ensureLogoBucket(admin);

  // A new file name each time, so phones and receipts never show an old cached logo
  const shopId = user.shop_id!;
  const path = `${shopId}/logo-${Date.now()}.${type.ext}`;
  const { error: uploadError } = await admin.storage.from(LOGO_BUCKET).upload(path, bytes, {
    contentType: type.mime,
    cacheControl: '31536000',
    upsert: false,
  });
  if (uploadError) {
    console.error('Logo upload failed:', uploadError);
    return { error: dbError(uploadError, 'Could not upload the logo. Please try again.') };
  }

  const { data: pub } = admin.storage.from(LOGO_BUCKET).getPublicUrl(path);
  const { error: saveError } = await admin.from('shops').update({ logo_url: pub.publicUrl }).eq('id', shopId);
  if (saveError) {
    await admin.storage.from(LOGO_BUCKET).remove([path]);
    return { error: dbError(saveError, 'Could not save the logo. Please try again.') };
  }

  await removeOldLogos(admin, shopId, path);
  revalidatePath('/settings');
  revalidatePath('/', 'layout');
  return { success: true, logoUrl: pub.publicUrl };
}

export async function removeShopLogo() {
  const user = await requireRole(['shop_owner', 'manager']);
  const admin = getAdminClient();
  if (!admin) return { error: SERVICE_KEY_MISSING };

  const shopId = user.shop_id!;
  const { error } = await admin.from('shops').update({ logo_url: null }).eq('id', shopId);
  if (error) return { error: dbError(error, 'Could not remove the logo.') };

  await ensureLogoBucket(admin);
  await removeOldLogos(admin, shopId);
  revalidatePath('/settings');
  revalidatePath('/', 'layout');
  return { success: true };
}

/** First-login setup guide: save bill basics and mark the guide as done. */
export async function completeOnboarding(formData: FormData) {
  const user = await requireRole(['shop_owner', 'manager']);
  const client = getAdminClient() ?? (await createClient());
  const v = (k: string, max: number) => String(formData.get(k) || '').trim().slice(0, max) || null;
  const row: Record<string, unknown> = { shop_id: user.shop_id!, onboarding_done: true };
  if (formData.get('skip') !== '1') {
    Object.assign(row, {
      receipt_header: v('receipt_header', 200),
      receipt_phones: v('receipt_phones', 150),
      receipt_footer: v('receipt_footer', 500),
      receipt_style: formData.get('receipt_style') === 'tax' ? 'tax' : 'shop',
      owner_whatsapp: String(formData.get('owner_whatsapp') || '').replace(/[^\d+]/g, '').slice(0, 20) || null,
    });
  }
  const { error } = await client.from('shop_settings').upsert(row, { onConflict: 'shop_id' });
  if (error) return { error: /onboarding_done|owner_whatsapp|receipt_/.test(error.message) ? 'Run the latest database update (SQL 026).' : 'Could not save. Please try again.' };
  revalidatePath('/dashboard');
  revalidatePath('/settings/preferences');
  return { success: true };
}
