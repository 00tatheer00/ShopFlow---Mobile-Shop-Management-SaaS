'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import type { AppVersionInfo } from '@/lib/app-version';
import { CURRENT_APP_VERSION } from '@/lib/app-version';

const CLIENT_VERSION_KEY = 'shopflow_client_version';
const JUST_UPDATED_KEY = 'shopflow_just_updated_v';

export function AppUpdateNotifier() {
  const [availableUpdate, setAvailableUpdate] = useState<AppVersionInfo | null>(null);
  const [showPopup, setShowPopup] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const isMountedRef = useRef(true);

  // Initialize client version in local/session state on first mount
  useEffect(() => {
    isMountedRef.current = true;

    // Check if we just completed an update
    try {
      const justUpdatedVersion = sessionStorage.getItem(JUST_UPDATED_KEY);
      if (justUpdatedVersion) {
        sessionStorage.removeItem(JUST_UPDATED_KEY);
        toast.success(`🎉 ShopFlow successfully updated to v${justUpdatedVersion}!`, {
          description: 'All new features are active. Your data, session, and settings are 100% safe.',
          duration: 6000,
        });
      }

      // Record what version this client instance was initialized with
      const storedVersion = localStorage.getItem(CLIENT_VERSION_KEY);
      if (!storedVersion) {
        localStorage.setItem(CLIENT_VERSION_KEY, CURRENT_APP_VERSION.version);
      }
    } catch {
      // Ignore storage access errors
    }

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Check for updates against /api/version
  const checkForUpdate = useCallback(async (manual = false) => {
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache',
        },
      });

      if (!res.ok) return;

      const serverVersion: AppVersionInfo = await res.json();
      if (!isMountedRef.current) return;

      // Determine local version
      const localVersion = CURRENT_APP_VERSION.version;

      // Check if server version is different from the running client
      if (serverVersion.version !== localVersion) {
        setAvailableUpdate(serverVersion);

        // No "Later": the update card always shows until the shop updates.
        setShowPopup(true);
      } else if (manual) {
        toast.info('ShopFlow is Up to Date', {
          description: `You are running the latest version (v${localVersion}).`,
        });
      }
    } catch {
      if (manual) {
        toast.error('Could not check for updates', {
          description: 'Please check your internet connection.',
        });
      }
    }
  }, []);

  // An old open tab after a new release can fail to load code or reach an
  // old server action. Reload once with fresh code instead of misbehaving.
  useEffect(() => {
    const STALE_KEY = 'shopflow_stale_reload';
    const isStale = (msg: string) =>
      /ChunkLoadError|Loading chunk [\w-]+ failed|Loading CSS chunk|Failed to fetch dynamically imported module|Failed to find Server Action|older or newer deployment/i.test(msg);
    const recover = (msg: string) => {
      if (!isStale(msg)) return;
      try {
        const last = Number(sessionStorage.getItem(STALE_KEY) || 0);
        if (Date.now() - last < 60000) return; // never loop
        sessionStorage.setItem(STALE_KEY, String(Date.now()));
      } catch {
        return;
      }
      toast.info('ShopFlow update ho raha hai…', { description: 'Naya version load ho raha hai.' });
      setTimeout(() => window.location.reload(), 800);
    };
    const onError = (e: ErrorEvent) => recover(String(e.message || e.error?.message || ''));
    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason as { message?: string; name?: string } | undefined;
      recover(`${r?.name || ''} ${r?.message || String(e.reason || '')}`);
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  // Periodic polling & visibility listener
  useEffect(() => {
    // Initial check after short delay (to allow page to render smoothly)
    const initialTimer = setTimeout(() => {
      checkForUpdate(false);
    }, 4000);

    // Poll every 5 minutes (300,000ms) to preserve bandwidth & CPU
    const interval = setInterval(() => {
      checkForUpdate(false);
    }, 300000);

    // Also check when tab becomes active again
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [checkForUpdate]);

  // Safe update action — zero data loss guaranteed
  const handleApplyUpdate = async () => {
    if (!availableUpdate) return;
    setIsUpdating(true);

    try {
      // 1. Mark that we are updating to this version
      sessionStorage.setItem(JUST_UPDATED_KEY, availableUpdate.version);
      localStorage.setItem(CLIENT_VERSION_KEY, availableUpdate.version);

      // 2. Clear stale cache storage (Service Worker/HTTP chunk caches) so new code loads cleanly
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const cacheKeys = await window.caches.keys();
          await Promise.all(cacheKeys.map((key) => window.caches.delete(key)));
        } catch {
          // Ignore cache deletion failure
        }
      }

      // 3. Briefly display updating state before reload
      setTimeout(() => {
        // Safe hard reload with cache busting
        window.location.reload();
      }, 800);
    } catch {
      // Fallback reload
      window.location.reload();
    }
  };


  return (
    <>
      {/* Quiet reminder after "Later" */}
      {availableUpdate && !showPopup && (
        <div className="fixed bottom-24 right-4 z-40 animate-in fade-in duration-300 lg:bottom-6">
          <button
            onClick={() => setShowPopup(true)}
            className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-white/90 px-3.5 py-2 text-xs font-medium text-neutral-800 shadow-lg backdrop-blur-xl transition hover:bg-white dark:border-white/10 dark:bg-neutral-800/90 dark:text-neutral-100"
          >
            <span className="h-2 w-2 rounded-full bg-[#007aff]" />
            Software Update
          </button>
        </div>
      )}

      {/* iOS-style update card */}
      {showPopup && availableUpdate && (
        <div
          role="dialog"
          aria-live="polite"
          aria-labelledby="sf-update-title"
          className="fixed right-4 top-4 z-50 w-[calc(100vw-2rem)] overflow-hidden rounded-[22px] border border-black/5 bg-white/95 text-neutral-900 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.35)] backdrop-blur-2xl animate-in fade-in slide-in-from-top-2 duration-300 dark:border-white/10 dark:bg-neutral-900/95 dark:text-neutral-100 sm:w-[340px]"
        >
          <div className="px-5 pb-4 pt-5">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[13px] bg-neutral-900 text-white shadow-sm dark:bg-white dark:text-neutral-900">
                <RefreshCw className="h-6 w-6" strokeWidth={2.25} />
              </span>
              <div className="min-w-0">
                <h3 id="sf-update-title" className="text-[15px] font-semibold leading-tight">
                  Software Update
                </h3>
                <p className="mt-0.5 text-[13px] text-neutral-500 dark:text-neutral-400">ShopFlow {availableUpdate.version}</p>
              </div>
            </div>

            <p className="mt-3.5 text-[13px] font-medium leading-snug">{availableUpdate.title || 'A new version is available.'}</p>

            {availableUpdate.highlights && availableUpdate.highlights.length > 0 && (
              <>
                <ul className="mt-2 space-y-1 text-[13px] leading-snug text-neutral-600 dark:text-neutral-300">
                  {(showDetails ? availableUpdate.highlights : availableUpdate.highlights.slice(0, 2)).map((item, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-neutral-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                {availableUpdate.highlights.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setShowDetails(!showDetails)}
                    className="mt-1.5 text-[13px] text-[#007aff] hover:underline"
                  >
                    {showDetails ? 'Less' : 'More…'}
                  </button>
                )}
              </>
            )}

            <p className="mt-3 text-[12px] leading-snug text-neutral-500 dark:text-neutral-400">
              Your data and login stay safe. The page will reload.
            </p>
          </div>

          <div className="border-t border-black/10 dark:border-white/10">
            <button
              type="button"
              onClick={handleApplyUpdate}
              disabled={isUpdating}
              className="inline-flex h-12 w-full items-center justify-center gap-2 text-[15px] font-semibold text-[#007aff] transition hover:bg-black/[0.03] active:bg-black/[0.06] disabled:opacity-60 dark:hover:bg-white/5"
            >
              {isUpdating ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" /> Updating…
                </>
              ) : (
                'Update Now'
              )}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function CheckForUpdatesButton({ className = '' }: { className?: string }) {
  const [checking, setChecking] = useState(false);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const data: AppVersionInfo = await res.json();
        const localVersion = CURRENT_APP_VERSION.version;
        if (data.version !== localVersion) {
          toast.success(`🚀 New Update Available (v${data.version})!`, {
            description: data.title || 'Click Update to load the latest release.',
            action: {
              label: 'Update Now',
              onClick: () => {
                sessionStorage.setItem(JUST_UPDATED_KEY, data.version);
                localStorage.setItem(CLIENT_VERSION_KEY, data.version);
                window.location.reload();
              },
            },
          });
        } else {
          toast.info('ShopFlow is Up to Date', {
            description: `You are running the latest release (v${localVersion}). All features are up-to-date.`,
          });
        }
      }
    } catch {
      toast.error('Could not check for updates');
    } finally {
      setChecking(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCheck}
      disabled={checking}
      className={`inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted transition-all active:scale-95 disabled:opacity-50 cursor-pointer ${className}`}
    >
      <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin text-emerald-500' : 'text-muted-foreground'}`} />
      <span>{checking ? 'Checking for updates...' : 'Check for Updates'}</span>
    </button>
  );
}

