'use server';

import { logAppError } from '@/lib/error-log';

/** A screen crashed in the browser: keep a record for Admin → Errors. */
export async function reportClientError(message: string, digest?: string | null, path?: string | null) {
  const text = String(message || 'Screen error').slice(0, 500);
  logAppError({ source: 'screen', message: text, detail: digest ? `digest ${String(digest).slice(0, 60)}` : null, path: path ? String(path).slice(0, 200) : null });
}
