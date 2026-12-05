import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import { redirect } from 'next/navigation';
import type { AuthUser, UserRole } from '@/lib/types';

/**
 * Get the currently authenticated user with their shop context.
 * Deduplicated per request with React cache().
 *
 * Speed: the login token is verified with getClaims() (local JWT check with the
 * project's signing keys; it only calls the Auth server for legacy keys), and
 * role + shop + profile are fetched in ONE parallel round trip instead of 3-4
 * sequential ones. Redirects to /login if not authenticated.
 */
export const getAuthUser = cache(async (): Promise<AuthUser> => {
  const supabase = await createClient();

  const { data: claimsData, error } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (error || !claims?.sub) {
    redirect('/login');
  }

  const userId = claims.sub as string;
  const claimEmail = typeof claims.email === 'string' ? claims.email : '';

  // Server-side read keyed by the VERIFIED user id. The service client avoids
  // RLS edge cases (super admins have no shop) and joins the shop in one query.
  const db = getAdminClient() ?? supabase;

  // All memberships + the chosen branch in one round trip. The active shop
  // follows profiles.active_shop_id, exactly like get_user_shop_id() in SQL.
  const [{ data: memberships }, { data: profile }] = await Promise.all([
    db
      .from('shop_users')
      .select('role, shop_id, created_at, shops:shop_id (id, name, slug, city, status, logo_url, deleted_at)')
      .eq('user_id', userId)
      .eq('is_active', true)
      .order('created_at', { ascending: true })
      .limit(50),
    db.from('profiles').select('*').eq('id', userId).maybeSingle(),
  ]);
  type Row = { role: string; shop_id: string | null; shops: unknown };
  const shopOf = (m: Row) =>
    (Array.isArray(m.shops) ? m.shops[0] : m.shops) as
      | { id: string; name: string; slug: string; city: string; status: string; logo_url?: string | null; deleted_at?: string | null }
      | null
      | undefined;
  const usable = ((memberships || []) as Row[]).filter((m) => !m.shop_id || !shopOf(m)?.deleted_at);
  const activeId = (profile as { active_shop_id?: string | null } | null)?.active_shop_id || null;
  const membership = usable.find((m) => m.shop_id && m.shop_id === activeId) || usable[0] || null;
  const branchList = usable
    .map((m) => shopOf(m))
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .map((x) => ({ id: x.id, name: x.name, city: x.city }));

  const rawShop = membership ? shopOf(membership) : undefined;

  let shop: AuthUser['shop'] = undefined;
  if (rawShop) {
    const { deleted_at, ...shopFields } = rawShop;
    // A shop in the Trash behaves like a deactivated shop (no access)
    shop = { ...shopFields, status: deleted_at ? 'deactivated' : shopFields.status } as AuthUser['shop'];
  }

  return {
    id: userId,
    email: profile?.email || claimEmail,
    full_name: profile?.full_name || claimEmail,
    role: ((membership?.role as UserRole) || 'cashier'),
    shop_id: membership?.shop_id || null,
    shop,
    shops: branchList.length > 1 ? branchList : undefined,
  };
});

/**
 * Require a specific role. Redirects to /unauthorized if role doesn't match.
 */
export async function requireRole(allowedRoles: UserRole[]): Promise<AuthUser> {
  const user = await getAuthUser();

  if (!allowedRoles.includes(user.role)) {
    redirect('/unauthorized');
  }

  // Check if shop is active and not soft-deleted (for non-super-admin users)
  if (user.role !== 'super_admin') {
    const shopWithDeleted = user.shop as { status?: string; deleted_at?: string | null } | undefined;
    if (!shopWithDeleted || shopWithDeleted.deleted_at || shopWithDeleted.status !== 'active') {
      redirect('/shop-suspended');
    }
  }

  return user;
}

/**
 * Require super admin access.
 */
export async function requireSuperAdmin(): Promise<AuthUser> {
  return requireRole(['super_admin']);
}

/**
 * Require shop-level access (any shop role).
 * Automatically redirects super_admin to /admin instead of showing Access Denied.
 */
export async function requireShopAccess(): Promise<AuthUser> {
  const user = await getAuthUser();
  if (user.role === 'super_admin') {
    redirect('/admin');
  }
  return requireRole(['shop_owner', 'manager', 'cashier']);
}

/**
 * Require shop owner access.
 * Automatically redirects super_admin to /admin instead of showing Access Denied.
 */
export async function requireShopOwner(): Promise<AuthUser> {
  const user = await getAuthUser();
  if (user.role === 'super_admin') {
    redirect('/admin');
  }
  return requireRole(['shop_owner']);
}

export { hasPermission } from './permissions';
