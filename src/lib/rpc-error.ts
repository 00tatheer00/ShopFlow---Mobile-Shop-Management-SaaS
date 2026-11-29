/**
 * Turn a Supabase RPC error into a message that is safe to show a user.
 * Business-rule errors raised by our own PL/pgSQL functions (RAISE EXCEPTION
 * → SQLSTATE P0001, or 42501 for permission checks) carry user-facing text;
 * anything else is logged and replaced with the fallback.
 */
export function rpcErrorMessage(
  error: { code?: string; message?: string } | null | undefined,
  fallback: string
): string {
  if (!error) return fallback;
  if ((error.code === 'P0001' || error.code === '42501') && error.message) {
    if (error.message.startsWith('permission denied for')) {
      return 'You do not have permission to perform this action.';
    }
    return error.message.endsWith('.') ? error.message : `${error.message}.`;
  }
  console.error(fallback, error);
  return fallback;
}
