'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Sparkles,
  RefreshCw,
  X,
  CheckCircle2,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  ArrowRight,
} from 'lucide-react';
import { toast } from 'sonner';
import type { AppVersionInfo } from '@/lib/app-version';
import { CURRENT_APP_VERSION } from '@/lib/app-version';

const CLIENT_VERSION_KEY = 'shopflow_client_version';
const DISMISSED_KEY = 'shopflow_update_dismissed_v';
const JUST_UPDATED_KEY = 'shopflow_just_updated_v';
const SNOOZE_TIMESTAMP_KEY = 'shopflow_snooze_until';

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
      const localVersion = localStorage.getItem(CLIENT_VERSION_KEY) || CURRENT_APP_VERSION.version;

      // Check if server version is different from the running client
      if (serverVersion.version !== localVersion) {
        setAvailableUpdate(serverVersion);

        // Check if snooze is active
        const snoozeUntil = localStorage.getItem(SNOOZE_TIMESTAMP_KEY);
        const isSnoozed = snoozeUntil && Date.now() < Number(snoozeUntil);

        const dismissedVersion = localStorage.getItem(DISMISSED_KEY);
        const isDismissed = dismissedVersion === serverVersion.version;

        if (manual || (!isSnoozed && (!isDismissed || serverVersion.urgent))) {
          setShowPopup(true);
        }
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

  const handleDismiss = () => {
    if (availableUpdate) {
      localStorage.setItem(DISMISSED_KEY, availableUpdate.version);
      // Snooze for 30 minutes
      localStorage.setItem(SNOOZE_TIMESTAMP_KEY, String(Date.now() + 30 * 60 * 1000));
    }
    setShowPopup(false);
  };

  return (
    <>
      {/* Small pill when the popup was closed */}
      {availableUpdate && !showPopup && (
        <div className="fixed bottom-24 right-4 z-40 animate-in fade-in duration-300 lg:bottom-6">
          <button
            onClick={() => setShowPopup(true)}
            className="inline-flex items-center gap-2 rounded-full bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-lg ring-1 ring-white/10 transition hover:bg-slate-800 active:scale-95"
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            Update v{availableUpdate.version} ready
          </button>
        </div>
      )}

      {/* Update card */}
      {showPopup && availableUpdate && (
        <div
          role="dialog"
          aria-live="polite"
          aria-labelledby="sf-update-title"
          className="fixed right-4 top-4 z-50 w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-2xl animate-in fade-in slide-in-from-top-4 duration-300 sm:w-[380px]"
        >
          {/* Header */}
          <div className="relative bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 px-5 pb-4 pt-4 text-white">
            <button
              onClick={handleDismiss}
              disabled={isUpdating}
              className="absolute right-3 top-3 rounded-lg p-1.5 text-white/60 transition hover:bg-white/10 hover:text-white"
              aria-label="Close"
              title="Baad mein yaad dilaayein"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-lg shadow-emerald-900/40">
                <Sparkles className="h-5 w-5 text-white" />
              </span>
              <div className="min-w-0 pr-6">
                <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  Update available
                  <span className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[10px] normal-case tracking-normal text-white/90">
                    v{availableUpdate.version}
                  </span>
                </p>
                <h3 id="sf-update-title" className="mt-0.5 text-base font-bold leading-snug">
                  {availableUpdate.title || 'Nayi update dastiyab hai'}
                </h3>
              </div>
            </div>
          </div>

          {/* What's new */}
          {availableUpdate.highlights && availableUpdate.highlights.length > 0 && (
            <div className="px-5 pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">What&apos;s new · نیا کیا ہے</p>
              <ul className="mt-2 space-y-2">
                {(showDetails ? availableUpdate.highlights : availableUpdate.highlights.slice(0, 3)).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-[13px] leading-snug text-foreground">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              {availableUpdate.highlights.length > 3 && (
                <button
                  type="button"
                  onClick={() => setShowDetails(!showDetails)}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  {showDetails ? 'Show less' : `+${availableUpdate.highlights.length - 3} more`}
                  {showDetails ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
              )}
            </div>
          )}

          <p className="mx-5 mt-4 flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            Aap ka data aur login mehfooz rahega. Sirf page reload hoga.
          </p>

          {/* Actions */}
          <div className="mt-4 flex gap-2 border-t border-border bg-muted/40 px-5 py-3.5">
            <button type="button" onClick={handleDismiss} disabled={isUpdating} className="btn btn-outline h-10 flex-1 justify-center">
              Baad mein
            </button>
            <button type="button" onClick={handleApplyUpdate} disabled={isUpdating} className="btn btn-primary h-10 flex-[1.4] justify-center">
              {isUpdating ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" /> Updating…
                </>
              ) : (
                <>
                  Abhi update karein <ArrowRight className="h-4 w-4" />
                </>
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
        const localVersion = localStorage.getItem(CLIENT_VERSION_KEY) || CURRENT_APP_VERSION.version;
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

