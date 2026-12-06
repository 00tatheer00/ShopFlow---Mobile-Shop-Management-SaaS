'use client';

import { usePathname, useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';

/** Goes to the previous screen; if there is none (opened from a link), goes one level up. */
export function BackButton({ home, className = '' }: { home: string; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  if (pathname === home) return null;

  const goBack = () => {
    const cameFromApp = typeof document !== 'undefined' && document.referrer.startsWith(window.location.origin);
    if (cameFromApp && window.history.length > 1) {
      router.back();
      return;
    }
    // Section page, e.g. /products/123/edit -> /products, /admin/shops/1 -> /admin/shops
    const parts = pathname.split('/').filter(Boolean);
    const section = `/${parts.slice(0, parts[0] === 'admin' ? 2 : 1).join('/')}`;
    router.push(section !== pathname ? section : home);
  };

  return (
    <button
      type="button"
      onClick={goBack}
      aria-label="Back"
      className={`inline-flex h-10 shrink-0 items-center gap-0.5 rounded-lg border border-border bg-card pl-1.5 pr-3 text-[15px] font-semibold text-primary shadow-sm transition hover:bg-muted active:scale-95 print:hidden ${className}`}
    >
      <ChevronLeft className="h-5 w-5" />
      <span className="hidden sm:inline">Back</span>
    </button>
  );
}
