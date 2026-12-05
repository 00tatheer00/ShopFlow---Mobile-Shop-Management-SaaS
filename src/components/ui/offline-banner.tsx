'use client';

import { useSyncExternalStore } from 'react';
import { WifiOff } from 'lucide-react';

function subscribe(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

/** Thin red bar while the device has no internet, so nobody thinks a sale was saved. */
export function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  if (online) return null;
  return (
    <div role="alert" className="flex shrink-0 items-center justify-center gap-2 bg-rose-600 px-3 py-1.5 text-center text-sm font-semibold text-white print:hidden">
      <WifiOff className="h-4 w-4" />
      No internet — sales will not save until it comes back. Your form is kept. <span className="font-urdu font-normal">انٹرنیٹ نہیں</span>
    </div>
  );
}
