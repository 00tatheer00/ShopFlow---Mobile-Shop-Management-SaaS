'use client';

import { useEffect } from 'react';
import { AlertOctagon } from 'lucide-react';
import { reportClientError } from '@/app/actions/report-error';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
    // An old open tab after a new release: reload once with the fresh code.
    const msg = `${error?.name || ''} ${error?.message || ''}`;
    const stale = /ChunkLoadError|Loading chunk|Loading CSS chunk|dynamically imported module|Failed to find Server Action|older or newer deployment/i.test(msg);
    if (!stale) {
      try {
        const key = `sf_err_${(error?.digest || msg).slice(0, 80)}`;
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, '1');
          reportClientError(msg.trim(), error?.digest ?? null, window.location.pathname).catch(() => {});
        }
      } catch {
        // storage blocked: skip the report
      }
    }
    if (/ChunkLoadError|Loading chunk|Loading CSS chunk|dynamically imported module|Failed to find Server Action|older or newer deployment/i.test(msg)) {
      try {
        const last = Number(sessionStorage.getItem('shopflow_stale_reload') || 0);
        if (Date.now() - last > 60000) {
          sessionStorage.setItem('shopflow_stale_reload', String(Date.now()));
          window.location.reload();
        }
      } catch {
        // storage blocked: let the shopkeeper press the button
      }
    }
  }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="text-center max-w-sm">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10">
          <AlertOctagon className="h-7 w-7 text-destructive" />
        </div>
        <h1 className="text-xl font-bold text-foreground">Kuch ghalat ho gaya</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Aap ka data mehfooz hai. &quot;Dobara koshish&quot; dabayein. Masla rahe to WhatsApp 03143176526 par batayein.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            onClick={() => {
              reset();
              window.location.reload();
            }}
            className="inline-flex items-center justify-center rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors"
          >
            Dobara koshish
          </button>
          <a
            href="/dashboard"
            className="inline-flex items-center justify-center rounded-xl border border-border px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-accent transition-colors"
          >
            Go Home
          </a>
        </div>
      </div>
    </div>
  );
}
