'use server';

import { appBaseUrl } from '@/lib/app-url';

import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { forgotPasswordSchema, loginSchema } from '@/lib/validations';
import { redirect } from 'next/navigation';
import { clearLoginFailures, loginBlocked, recordLoginFailure } from '@/lib/login-guard';

export async function loginAction(formData: FormData) {
  const supabase = await createClient();

  const rawData = {
    email: formData.get('email') as string,
    password: formData.get('password') as string,
  };

  // Validate input
  const result = loginSchema.safeParse(rawData);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const email = result.data.email.trim().toLowerCase();
  const blocked = await loginBlocked(email);
  if (blocked) return { error: blocked };

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: result.data.password,
  });

  if (error) {
    console.error('[Supabase Auth Error]:', error.message);
    if (/invalid login credentials/i.test(error.message)) await recordLoginFailure(email);
    if (/email not confirmed/i.test(error.message)) {
      return { error: 'This account is not activated yet. Please contact ShopFlow support.' };
    }
    if (/fetch|network|timeout/i.test(error.message)) {
      return { error: 'Internet problem. Please check your connection and try again.' };
    }
    return { error: 'Wrong email or password. Please try again.' };
  }

  // Get user role to determine redirect
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { error: 'Something went wrong. Please try again.' };
  }
  await clearLoginFailures(email);

  // Fetch role and shop association
  let userRole: string | null = null;
  let userShopId: string | null = null;
  let shopStatus: string | null = null;

  const { data: shopUser } = await supabase
    .from('shop_users')
    .select('role, shop_id')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (shopUser) {
    userRole = shopUser.role;
    userShopId = shopUser.shop_id;
  } else {
    // Privileged fallback for super admin accounts
    const adminClient = getAdminClient();
    if (adminClient) {
      const { data: adminSu } = await adminClient
        .from('shop_users')
        .select('role, shop_id')
        .eq('user_id', user.id)
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (adminSu) {
        userRole = adminSu.role;
        userShopId = adminSu.shop_id;
      }
    }
  }

  if (!userRole) {
    await supabase.auth.signOut();
    return { error: 'Your account has not been assigned to any shop. Please contact support.' };
  }

  // Check if super admin (Never blocked by lack of shop)
  if (userRole === 'super_admin') {
    redirect('/admin');
  }

  // Check shop status for tenant users
  if (userShopId) {
    const adminClient = getAdminClient() || supabase;
    const { data: shop } = await adminClient
      .from('shops')
      .select('status, deleted_at')
      .eq('id', userShopId)
      .maybeSingle();

    shopStatus = shop?.deleted_at ? 'deactivated' : shop?.status || null;
  }

  if (shopStatus === 'suspended') {
    await supabase.auth.signOut();
    return { error: 'Your shop has been suspended. Please contact support.' };
  }

  if (shopStatus === 'deactivated') {
    await supabase.auth.signOut();
    return { error: 'Your shop account has been deactivated. Please contact support.' };
  }

  redirect('/dashboard');
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

export async function forgotPasswordAction(formData: FormData) {
  const supabase = await createClient();

  const parsed = forgotPasswordSchema.safeParse({ email: ((formData.get('email') as string) || '').trim() });
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }

  const appUrl = appBaseUrl();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${appUrl}/reset-password`,
  });

  if (error) {
    return { error: 'Could not send reset email. Please try again.' };
  }

  return { success: 'Password reset link has been sent to your email.' };
}
