import 'server-only';
import { after } from 'next/server';
import { headers } from 'next/headers';
import { getAdminClient } from '@/lib/supabase/admin';
import { getAuthUser } from '@/lib/auth';

/**
 * Saves an error the shop hit into app_errors (SQL 029) so the super admin
 * sees it in Admin → Errors. Runs after the response, never slows the shop
 * down and never throws.
 */
export function logAppError(e: { source: string; message: string; detail?: string | null; path?: string | null }) {
  try {
    after(async () => {
      try {
        const admin = getAdminClient();
        if (!admin) return;
        let path = e.path ?? null;
        if (!path) {
          try {
            const ref = (await headers()).get('referer');
            path = ref ? new URL(ref).pathname : null;
          } catch {
            path = null;
          }
        }
        let user: { id: string; email: string; shop_id: string | null } | null = null;
        try {
          user = await getAuthUser();
        } catch {
          user = null;
        }
        await admin.from('app_errors').insert({
          shop_id: user?.shop_id ?? null,
          user_id: user?.id ?? null,
          user_email: user?.email ?? null,
          source: e.source.slice(0, 40),
          message: e.message.slice(0, 500),
          detail: e.detail ? e.detail.slice(0, 2000) : null,
          path: path ? path.slice(0, 200) : null,
        });
      } catch {
        // logging must never break anything
      }
    });
  } catch {
    // called outside a request (build, script): skip
  }
}
