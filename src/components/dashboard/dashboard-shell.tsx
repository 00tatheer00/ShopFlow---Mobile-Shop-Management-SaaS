'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  LayoutDashboard,
  ShoppingCart,
  Smartphone,
  Users,
  X,
  LogOut,
  Store,
  LayoutGrid,
  ChevronDown,
  KeyRound,
  Home,
  CalendarDays,
  Clock,
} from 'lucide-react';
import type { AuthUser, UserRole } from '@/lib/types';
import { UR } from '@/lib/i18n';
import { logoutAction } from '@/app/(auth)/actions';
import { NavigationProgress } from '@/components/ui/navigation-progress';
import { AppUpdateNotifier } from '@/components/ui/app-update-notifier';
import { PwaInstallButton } from '@/components/pwa/pwa-install-button';
import { Ur } from '@/components/ui/urdu';
import { NotificationBell } from './notification-bell';
import { CURRENT_APP_VERSION } from '@/lib/app-version';
import { modulesForRole, findModule, isActionActive, type AppModule } from '@/lib/modules';

interface DashboardShellProps {
  user: AuthUser;
  children: React.ReactNode;
}

const ROLE_LABEL: Record<UserRole, { en: string; ur: string }> = {
  super_admin: { en: 'Super Admin', ur: 'ایڈمن' },
  shop_owner: { en: 'Shop Owner', ur: 'دکان کا مالک' },
  manager: { en: 'Manager', ur: 'منیجر' },
  cashier: { en: 'Cashier', ur: 'کیشیئر' },
};

export function DashboardShell({ user, children }: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const pageParam = useSearchParams()?.get('page') ?? '';

  const isPos = pathname === '/sales/new';
  const isHome = pathname === '/dashboard';
  const role = ROLE_LABEL[user.role];
  const modules = useMemo(() => modulesForRole(user.role), [user.role]);
  const activeModule = findModule(pathname, modules);

  // Warm every module's main screens so big-button taps open instantly.
  // (?action= links are the same page with a form open, so they are skipped.)
  useEffect(() => {
    const routes = new Set(['/dashboard', ...modules.flatMap((m) => [m.href, ...m.actions.map((a) => a.href.split('?')[0])])]);
    const timer = setTimeout(() => {
      routes.forEach((r) => {
        try {
          router.prefetch(r);
        } catch {
          // ignore
        }
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [router, modules]);

  // Desktop-software function keys: F2 New Sale, F3 Stock, F6 Customers, ...
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      const target = modules.find((m) => m.shortcut === e.key);
      if (target) {
        e.preventDefault();
        router.push(target.href);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modules, router]);

  // Pages scroll inside <main>, not the window, so Next.js's own
  // scroll-to-top does not reach them: start every new screen (and every
  // new table page) at the top.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname, pageParam]);

  // POS menu button (phone) opens the "More" sheet
  useEffect(() => {
    const handler = () => setMoreOpen((prev) => !prev);
    window.addEventListener('shopflow:toggle-sidebar', handler);
    return () => window.removeEventListener('shopflow:toggle-sidebar', handler);
  }, []);

  // Close profile menu / sheet on outside click / Escape
  useEffect(() => {
    if (!menuOpen && !moreOpen) return;
    const onClick = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen, moreOpen]);

  const isActive = (href: string) =>
    href === '/dashboard'
      ? pathname === '/dashboard'
      : href === '/sales'
        ? pathname === '/sales'
        : pathname === href || pathname.startsWith(`${href}/`);

  const initials =
    user.full_name
      .split(' ')
      .filter(Boolean)
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || 'SF';

  return (
    <div className="sf-app flex h-[100dvh] flex-col overflow-hidden bg-background">
      <NavigationProgress />
      <AppUpdateNotifier />

      {/* ================= Title bar ================= */}
      <header className="pt-safe relative z-20 shrink-0 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-950 text-white shadow-md print:hidden">
        <div className={`mx-auto flex max-w-[1920px] items-center gap-2 px-2 sm:px-4 ${isPos ? 'h-12' : 'h-14 lg:h-16'}`}>
          <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5" aria-label="Home">
            {user.shop?.logo_url ? (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white ring-1 ring-white/20">
                {/* eslint-disable-next-line @next/next/no-img-element -- shop logo from Supabase Storage */}
                <img src={user.shop.logo_url} alt="" className="h-full w-full object-contain" />
              </span>
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-400 to-indigo-700 ring-1 ring-white/20">
                <Store className="h-5 w-5" />
              </span>
            )}
            <span className="min-w-0 leading-tight">
              <span className="block max-w-[42vw] truncate text-[15px] font-extrabold sm:max-w-[280px]">{user.shop?.name || 'ShopFlow'}</span>
              <span className="block text-[11px] font-semibold text-indigo-200 md:hidden">
                <LiveClock compact />
              </span>
              <span className="hidden text-[11px] font-semibold text-indigo-200 md:block">ShopFlow POS</span>
            </span>
          </Link>

          {!isHome && (
            <Link
              href="/dashboard"
              className="ml-1 inline-flex h-10 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-sm font-bold ring-1 ring-white/20 transition hover:bg-white/20 active:scale-95 sm:ml-3"
            >
              <Home className="h-[18px] w-[18px]" />
              <span className="hidden sm:inline">Home</span>
              <Ur className="hidden text-sm font-normal text-white/80 md:inline">{UR.home}</Ur>
            </Link>
          )}

          <div className="ml-auto flex items-center gap-1.5 lg:gap-2">
            <LiveClock />
            <PwaInstallButton className="hidden xl:inline-flex" />
            {!isPos && (
              <Link href="/sales/new" className="hidden h-10 items-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-bold shadow transition hover:bg-emerald-400 active:scale-95 lg:inline-flex">
                <ShoppingCart className="h-4 w-4" /> New Sale <kbd className="rounded bg-black/20 px-1.5 font-mono text-[11px]">F2</kbd>
              </Link>
            )}
            <span className="rounded-xl bg-white text-slate-700">
              <NotificationBell />
            </span>

            {/* Profile menu */}
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className="flex h-11 items-center gap-2 rounded-xl pl-1 pr-1 transition hover:bg-white/10 lg:pr-2"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="Account"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-500 text-sm font-bold">{initials}</span>
                <span className="hidden text-left leading-tight lg:block">
                  <span className="block max-w-[140px] truncate text-sm font-bold">{user.full_name}</span>
                  <span className="block text-xs text-indigo-200">{role.en}</span>
                </span>
                <ChevronDown className="hidden h-4 w-4 text-indigo-200 lg:block" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-[calc(100%+8px)] w-64 overflow-hidden rounded-2xl border border-border bg-popover text-foreground shadow-2xl animate-in fade-in-0 zoom-in-95 duration-150"
                >
                  <div className="border-b border-border px-4 py-3">
                    <p className="truncate font-bold text-foreground">{user.full_name}</p>
                    <p className="truncate text-sm text-muted-foreground">{user.email}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {role.en} · <Ur>{role.ur}</Ur>
                    </p>
                  </div>
                  <div className="p-1.5">
                    {user.role === 'shop_owner' && (
                      <Link
                        href="/settings/users"
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                        className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-foreground hover:bg-muted"
                      >
                        <KeyRound className="h-4 w-4 text-muted-foreground" /> Staff & passwords
                      </Link>
                    )}
                    <form action={logoutAction}>
                      <button
                        type="submit"
                        role="menuitem"
                        className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-destructive hover:bg-destructive/10"
                      >
                        <LogOut className="h-4 w-4" /> Sign out
                        <Ur className="ml-auto text-sm">{UR.logout}</Ur>
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ================= Module button bar ================= */}
      {!isHome && !isPos && activeModule && <ModuleBar module={activeModule} pathname={pathname} />}

      <main ref={mainRef} className={isPos ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'flex flex-1 flex-col overflow-y-auto overscroll-contain pb-32 lg:pb-0'}>
        <div className={isPos ? 'flex h-full min-h-0 w-full flex-col' : 'mx-auto flex w-full max-w-[1600px] flex-1 flex-col px-3 py-4 sm:px-4 lg:px-6 lg:py-6'}>
          {children}
        </div>
        {!isPos && !isHome && (
          <footer className="hidden py-4 text-center text-xs font-semibold text-muted-foreground lg:block print:hidden">
            ShopFlow v{CURRENT_APP_VERSION.version} · Keyboard:{' '}
            {modules
              .filter((m) => m.shortcut)
              .map((m) => `${m.shortcut} ${m.label}`)
              .join(' · ')}
          </footer>
        )}
      </main>

      {/* ================= Phone tab bar ================= */}
      {!isPos && (
        <nav
          className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card shadow-[0_-6px_20px_rgb(0_0_0/0.06)] lg:hidden"
          aria-label="Main tabs"
        >
          <div className="mx-auto grid h-[66px] max-w-lg grid-cols-5 items-stretch px-1">
            <TabLink href="/dashboard" ur={UR.home} label="Home" icon={LayoutDashboard} active={isActive('/dashboard')} />
            <TabLink href="/customers" ur="گاہک" label="Customers" icon={Users} active={isActive('/customers')} />
            <Link href="/sales/new" aria-label="New Sale" className="flex flex-col items-center justify-end pb-1.5">
              <span className="-mt-7 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow-lg ring-4 ring-card transition active:scale-95">
                <ShoppingCart className="h-6 w-6" />
              </span>
              <Ur className="mt-0.5 text-[13px] font-bold leading-[1.5] text-emerald-700 dark:text-emerald-400">نئی سیل</Ur>
            </Link>
            <TabLink href="/products" ur="مال" label="Stock" icon={Smartphone} active={isActive('/products')} />
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              className="flex flex-col items-center justify-center gap-0.5"
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              aria-label="More"
            >
              <span className={`flex h-8 w-12 items-center justify-center rounded-full transition ${moreOpen ? 'bg-primary/10 text-primary' : 'text-slate-500 dark:text-slate-400'}`}>
                <LayoutGrid className="h-[22px] w-[22px]" strokeWidth={moreOpen ? 2.4 : 2} />
              </span>
              <Ur className={`text-[13px] leading-[1.5] ${moreOpen ? 'font-bold text-primary' : 'font-semibold text-slate-500 dark:text-slate-400'}`}>{UR.more}</Ur>
            </button>
          </div>
        </nav>
      )}

      {/* ================= "More" sheet (phone) ================= */}
      {moreOpen && (
        <div className="sheet-backdrop lg:hidden" role="dialog" aria-modal="true" aria-label="All sections" onClick={(e) => e.target === e.currentTarget && setMoreOpen(false)}>
          <div className="sheet px-4 pt-2">
            <div className="mb-4 flex items-center gap-3 rounded-2xl bg-muted/60 p-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground">{initials}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-foreground">{user.full_name}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {user.shop?.name} · {role.en}
                </p>
              </div>
              <button onClick={() => setMoreOpen(false)} className="icon-btn" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {modules.map((m) => {
                const Icon = m.icon;
                return (
                  <Link
                    key={m.key}
                    href={m.href}
                    onClick={() => setMoreOpen(false)}
                    className={`flex min-h-[100px] flex-col items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-br ${m.gradient} p-2 text-center text-white shadow-md transition active:scale-95`}
                  >
                    <Icon className="h-7 w-7" />
                    <span className="text-[13px] font-bold leading-tight">{m.label}</span>
                    <Ur className="text-xs leading-none text-white/85">{m.ur}</Ur>
                  </Link>
                );
              })}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 pb-4">
              <PwaInstallButton className="w-full" />
              <form action={logoutAction} className="contents">
                <button type="submit" className="btn btn-outline w-full text-destructive">
                  <LogOut className="h-4 w-4" /> Sign out
                </button>
              </form>
            </div>
            <p className="pb-3 text-center text-xs text-muted-foreground">ShopFlow v{CURRENT_APP_VERSION.version}</p>
          </div>
        </div>
      )}
    </div>
  );
}

function ModuleBar({ module, pathname }: { module: AppModule; pathname: string }) {
  const Icon = module.icon;
  const currentAction = useSearchParams()?.get('action') ?? '';
  return (
    <nav className="relative z-10 shrink-0 border-b-2 border-border bg-card shadow-sm print:hidden" aria-label={`${module.label} menu`}>
      <div className="no-scrollbar mx-auto flex max-w-[1600px] items-stretch gap-1.5 overflow-x-auto px-3 py-1.5 lg:px-6">
        <div className={`flex shrink-0 items-center gap-2 rounded-xl bg-gradient-to-br ${module.gradient} px-3 py-1 text-white shadow-sm`}>
          <Icon className="h-5 w-5" />
          <div className="leading-tight">
            <div className="text-sm font-extrabold">{module.label}</div>
            <Ur className="block text-xs text-white/90">{module.ur}</Ur>
          </div>
        </div>

        {module.actions.length > 1 && <div className="mx-1 w-px shrink-0 bg-border" />}

        {module.actions.length > 1 &&
          module.actions.map((action) => {
            const ActionIcon = action.icon;
            const active = isActionActive(action, pathname, currentAction);
            return (
              <Link
                key={action.href}
                href={action.href}
                aria-current={active ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-1 transition active:scale-95 ${
                  active
                    ? `border-transparent bg-gradient-to-br ${module.gradient} text-white shadow-sm`
                    : 'border-border bg-background text-foreground hover:border-primary/50 hover:bg-muted'
                }`}
              >
                <ActionIcon className={`h-4 w-4 shrink-0 ${active ? '' : 'text-primary'}`} />
                <span className="leading-tight">
                  <span className="block text-sm font-bold">{action.label}</span>
                  <Ur className={`block text-xs ${active ? 'text-white/90' : 'text-muted-foreground'}`}>{action.ur}</Ur>
                </span>
              </Link>
            );
          })}
      </div>
    </nav>
  );
}

// ---- Live clock: Pakistan date and time, ticking every second ------------
// Its own component so only the clock re-renders each second. Empty on the
// server, so hydration matches; always shown in Pakistan time (PKT).
function subscribeClock(onChange: () => void) {
  const id = setInterval(onChange, 1000);
  return () => clearInterval(id);
}
function readClock() {
  const now = new Date();
  const date = now.toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const time = now.toLocaleTimeString('en-PK', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true });
  return `${date}|${time}`;
}

function LiveClock({ compact = false }: { compact?: boolean }) {
  const value = useSyncExternalStore(subscribeClock, readClock, () => '');
  if (!value) return null;
  const [date, time] = value.split('|');
  if (compact) {
    return (
      <span className="font-mono tabular-nums" suppressHydrationWarning>
        {time} · {date.replace(/,? \d{4}$/, '')}
      </span>
    );
  }
  return (
    <span
      className="hidden items-center gap-2 rounded-xl bg-white/10 px-3 py-1.5 ring-1 ring-white/15 md:inline-flex"
      aria-label={`Pakistan time ${time}, ${date}`}
      suppressHydrationWarning
    >
      <CalendarDays className="h-4 w-4 text-indigo-200" />
      <span className="text-xs font-semibold text-indigo-100">{date}</span>
      <span className="h-4 w-px bg-white/20" />
      <Clock className="h-4 w-4 text-emerald-300" />
      <span className="min-w-[88px] font-mono text-sm font-bold tabular-nums text-white">{time}</span>
    </span>
  );
}

function TabLink({
  href,
  label,
  ur,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  ur: string;
  icon: React.ElementType;
  active: boolean;
}) {
  return (
    <Link href={href} aria-current={active ? 'page' : undefined} aria-label={label} className="flex flex-col items-center justify-center gap-0.5">
      <span className={`flex h-8 w-12 items-center justify-center rounded-full transition ${active ? 'bg-primary/10 text-primary' : 'text-slate-500 dark:text-slate-400'}`}>
        <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.4 : 2} />
      </span>
      <Ur className={`text-[13px] leading-[1.5] ${active ? 'font-bold text-primary' : 'font-semibold text-slate-500 dark:text-slate-400'}`}>{ur}</Ur>
    </Link>
  );
}
