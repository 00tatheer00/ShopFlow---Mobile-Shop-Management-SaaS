'use client';

import { useState, useEffect, useRef, useCallback, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Check,
  CheckCheck,
  AlertTriangle,
  PackageX,
  ExternalLink,
  BarChart3,
  Wallet,
  CreditCard,
  Archive,
  Info,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  type AppNotification,
} from '@/app/(dashboard)/actions/notifications';

const TOASTED_KEY = 'sf_toasted_notices';

function noticeText(n: AppNotification): string {
  const q = (n.metadata as { stock_quantity?: unknown } | null)?.stock_quantity;
  if (n.type === 'low_stock' && typeof q === 'number') {
    return q <= 0 ? 'Stock khatam. Naya maal mangwayein.' : `Sirf ${q} bacha hai. Naya maal mangwayein.`;
  }
  return n.message;
}

function noticeHref(n: AppNotification): string {
  const href = (n.metadata as { href?: string } | null)?.href;
  if (href && href.startsWith('/')) return href;
  if (n.entity_type === 'product' && n.entity_id) return `/products?adjustStock=${n.entity_id}`;
  return '/products';
}

function noticeLook(n: AppNotification): { Icon: typeof Bell; tone: string; action: string } {
  const out = typeof n.metadata?.stock_quantity === 'number' && n.metadata.stock_quantity === 0;
  switch (n.type) {
    case 'day_summary':
      return { Icon: BarChart3, tone: 'bg-blue-100 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400', action: 'See the day' };
    case 'day_close':
      return { Icon: Wallet, tone: 'bg-amber-100 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400', action: 'Close the day' };
    case 'fee':
      return { Icon: CreditCard, tone: 'bg-rose-100 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400', action: 'Open' };
    case 'backup':
      return { Icon: Archive, tone: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400', action: 'Open' };
    case 'low_stock':
      return {
        Icon: out ? PackageX : AlertTriangle,
        tone: out ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400' : 'bg-amber-100 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400',
        action: 'Open stock',
      };
    default:
      return { Icon: Info, tone: 'bg-muted text-muted-foreground', action: 'Open' };
  }
}

const POLL_MS = 90_000;
const STOCK_SCAN_MS = 10 * 60_000;

function readToasted(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(TOASTED_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

function saveToasted(ids: Set<string>) {
  try {
    localStorage.setItem(TOASTED_KEY, JSON.stringify(Array.from(ids).slice(-200)));
  } catch {
    // private window: toasts may repeat, harmless
  }
}

interface NotificationBellProps {
  className?: string;
}

export function NotificationBell({ className = '' }: NotificationBellProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isPending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement>(null);

  const latestIdRef = useRef<string | null>(null);
  const lastScanRef = useRef(0);
  const lastFetchRef = useRef(0);

  const fetchLatestNotifications = useCallback(async () => {
    try {
      lastFetchRef.current = Date.now();
      const scanStock = Date.now() - lastScanRef.current > STOCK_SCAN_MS;
      const res = await getNotifications({ scanStock, knownLatestId: latestIdRef.current });
      if (scanStock) lastScanRef.current = Date.now();
      if (res.unchanged) return;
      latestIdRef.current = res.latestId ?? null;
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);

      // Pop-up alert once for each new unread notice (last 3 days)
      const seen = readToasted();
      const fresh = res.notifications.filter(
        (n) => !n.is_read && !seen.has(n.id) && Date.now() - new Date(n.created_at).getTime() < 3 * 86400000
      );
      if (fresh.length) {
        const important = fresh.filter((n) => n.type !== 'low_stock').slice(0, 3);
        for (const n of important) {
          const show = n.type === 'fee' || n.type === 'day_close' ? toast.warning : toast.info;
          show(n.title, {
            description: noticeText(n),
            duration: 10000,
            action: { label: 'Open', onClick: () => router.push(noticeHref(n)) },
          });
        }
        const stock = fresh.filter((n) => n.type === 'low_stock');
        // Low stock pops up at most once a day; the bell keeps the full list.
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
        let stockShownToday = false;
        try {
          stockShownToday = localStorage.getItem('sf_stock_toast_day') === today;
          if (stock.length && !stockShownToday) localStorage.setItem('sf_stock_toast_day', today);
        } catch {
          // storage blocked: show it
        }
        if (stock.length && !stockShownToday) {
          toast.warning(stock.length === 1 ? `Stock kam: ${stock[0].title}` : `${stock.length} cheezon ka stock kam hai`, {
            description: stock.length === 1 ? stock[0].message : 'Bell icon par click karke dekhein.',
            duration: 8000,
            action: { label: 'Open', onClick: () => router.push(stock.length === 1 ? noticeHref(stock[0]) : '/products?stock=low') },
          });
        }
        fresh.forEach((n) => seen.add(n.id));
        saveToasted(seen);
      }
    } catch {
      // Quiet fail if offline
    }
  }, [router]);

  // First fetch, then a light check every 90s while the tab is on screen.
  // A hidden tab (another window, minimised, phone locked) does not poll.
  useEffect(() => {
    const first = setTimeout(fetchLatestNotifications, 0);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') fetchLatestNotifications();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetchRef.current > POLL_MS) fetchLatestNotifications();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [fetchLatestNotifications]);

  // Close dropdown on click outside or Esc
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleToggle = () => {
    if (!isOpen) {
      // Opening the bell always checks stock again
      lastScanRef.current = 0;
      fetchLatestNotifications();
    }
    setIsOpen((prev) => !prev);
  };

  const handleNotificationClick = (notif: AppNotification) => {
    // 1. Mark as read immediately in optimistic state
    if (!notif.is_read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      startTransition(async () => {
        await markNotificationAsRead(notif.id);
      });
    }

    setIsOpen(false);

    // 2. Go to the page this notice is about
    router.push(noticeHref(notif));
  };

  const handleMarkAllRead = () => {
    const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.id);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);

    startTransition(async () => {
      await markAllNotificationsAsRead(unreadIds);
    });
  };

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {/* Bell Button */}
      <button
        type="button"
        onClick={handleToggle}
        className="relative rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors cursor-pointer"
        aria-label="Open notifications"
        title="Notifications"
      >
        <Bell className="h-4.5 w-4.5" />

        {/* Unread Badge Count */}
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow-2xs animate-pulse">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-2xl border border-border bg-card shadow-2xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-3">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold text-foreground tracking-tight">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="rounded-full bg-rose-100 dark:bg-rose-950/60 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                  {unreadCount} new
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={isPending}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:text-primary/80 transition cursor-pointer"
              >
                <CheckCheck className="h-3 w-3" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {/* Notifications List */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-border/60">
            {notifications.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
                  <Check className="h-5 w-5" />
                </div>
                <p className="text-xs font-semibold text-foreground">
                  All caught up!
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Koi nayi baat nahi. Stock aur hisaab theek hai.
                </p>
              </div>
            ) : (
              notifications.map((notif) => {
                const look = noticeLook(notif);

                return (
                  <div
                    key={notif.id}
                    onClick={() => handleNotificationClick(notif)}
                    className={`flex items-start gap-3 p-3 transition-colors cursor-pointer group ${
                      !notif.is_read
                        ? 'bg-primary/5 hover:bg-primary/10'
                        : 'hover:bg-muted/50 opacity-80 hover:opacity-100'
                    }`}
                  >
                    {/* Icon */}
                    <div className={`shrink-0 mt-0.5 rounded-lg p-2 flex items-center justify-center ${look.tone}`}>
                      <look.Icon className="h-4 w-4" />
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-xs text-foreground truncate">
                          {notif.title}
                        </span>
                        {!notif.is_read && (
                          <span className="h-2 w-2 rounded-full bg-primary shrink-0" />
                        )}
                      </div>

                      <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                        {noticeText(notif)}
                      </p>

                      <div className="flex items-center gap-1 text-[10px] text-primary font-semibold mt-1 group-hover:underline">
                        <span>{look.action}</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

