'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Home, LogOut, Store, ArrowLeft } from 'lucide-react';
import type { AuthUser } from '@/lib/types';
import { logoutAction } from '@/app/(auth)/actions';
import { clearClientCaches } from '@/lib/clear-client-caches';
import { NavigationProgress } from '@/components/ui/navigation-progress';
import { AppUpdateNotifier } from '@/components/ui/app-update-notifier';
import { PwaInstallButton } from '@/components/pwa/pwa-install-button';
import { CURRENT_APP_VERSION } from '@/lib/app-version';
import { modulesForRole, findModule, isActionActive, type AppModule } from '@/lib/modules';

interface DashboardShellProps {
  user: AuthUser;
  children: React.ReactNode;
}

const ROLE_LABEL: Record<string, string> = {
  shop_owner: 'Owner',
  manager: 'Manager',
  cashier: 'Cashier',
  super_admin: 'Admin',
};

// ---- Live clock (minute precision, no hydration mismatch) -----------------
function subscribeClock(onChange: () => void) {
  const id = setInterval(onChange, 15_000);
  return () => clearInterval(id);
}
function readClock() {
  const now = new Date();
  return `${now.toLocaleDateString('en-PK', { weekday: 'short', day: 'numeric', month: 'short' })} · ${now.toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}`;
}
function useClock() {
  return useSyncExternalStore(subscribeClock, readClock, () => '');
}

export function DashboardShell({ user, children }: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const clock = useClock();
  const modules = useMemo(() => modulesForRole(user.role), [user.role]);
  const activeModule = findModule(pathname, modules);
  const isHome = pathname === '/dashboard';
  const isPos = pathname === '/sales/new';

  // Warm every module route so big-button clicks open instantly.
  useEffect(() => {
    // Main pages only: each prefetch renders the page on the server, and the
    // ?action= variants are the same page with a form open.
    const routes = ['/dashboard', ...modules.flatMap((m) => [m.href, ...m.actions.map((a) => a.href.split('?')[0])])];
    const timer = setTimeout(() => {
      for (const route of new Set(routes)) {
        try {
          router.prefetch(route);
        } catch {
          // ignore prefetch errors
        }
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [router, modules]);

  // Desktop-software style function keys: F2 Sale, F3 Products, ...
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

  return (
    <div className="sf-app flex h-dvh flex-col overflow-hidden bg-background">
      <NavigationProgress />
      <AppUpdateNotifier />

      {/* ===== Title bar ===== */}
      <header className="shrink-0 bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-950 text-white shadow-md print:hidden">
        <div className={`mx-auto flex max-w-[1920px] items-center gap-2 px-2 sm:px-4 ${isPos ? 'h-11' : 'h-14'}`}>
          <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5" title="Home">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-400 to-indigo-700 shadow-inner ring-1 ring-white/20">
              <Store className="h-5 w-5" />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block text-[15px] font-black tracking-tight">ShopFlow</span>
              {user.shop?.name && (
                <span className="block max-w-[38vw] truncate text-[11px] font-semibold text-indigo-200 sm:max-w-[260px]">
                  {user.shop.name}
                </span>
              )}
            </span>
          </Link>

          {!isHome && (
            <Link
              href="/dashboard"
              className="ml-1 inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-sm font-bold ring-1 ring-white/20 transition hover:bg-white/20 active:scale-95 sm:ml-3"
            >
              <Home className="h-4 w-4" />
              <span className="hidden sm:inline">Home</span>
            </Link>
          )}

          <div className="ml-auto flex items-center gap-2">
            {clock && (
              <span className="hidden rounded-lg bg-white/10 px-3 py-1.5 font-mono text-xs font-bold tabular-nums ring-1 ring-white/10 md:inline">
                {clock}
              </span>
            )}
            <span className="hidden lg:inline">
              <PwaInstallButton />
            </span>
            <span className="hidden items-center gap-2 rounded-xl bg-white/10 py-1 pl-1 pr-3 ring-1 ring-white/10 sm:flex">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500 text-[11px] font-black">
                {initials(user.full_name)}
              </span>
              <span className="leading-tight">
                <span className="block max-w-[140px] truncate text-xs font-bold">{user.full_name}</span>
                <span className="block text-[10px] font-semibold text-indigo-200">{ROLE_LABEL[user.role] ?? user.role}</span>
              </span>
            </span>
            <form action={logoutAction} onSubmit={clearClientCaches}>
              <button
                type="submit"
                title="Sign out"
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/90 px-3 py-2 text-xs font-bold shadow transition hover:bg-rose-500 active:scale-95"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      {/* ===== Module button bar ===== */}
      {!isHome && !isPos && activeModule && <ModuleBar module={activeModule} pathname={pathname} />}

      {/* ===== Page content ===== */}
      <main className={`flex-1 ${isPos ? 'flex flex-col overflow-hidden' : 'overflow-y-auto'}`}>
        <div
          className={
            isPos
              ? 'mx-auto flex h-full min-h-0 w-full max-w-[1920px] flex-col p-1.5 sm:p-2'
              : 'mx-auto max-w-[1600px] px-3 py-4 sm:px-5 lg:py-6'
          }
        >
          {children}
        </div>
        {!isPos && (
          <footer className="py-4 text-center text-[11px] font-semibold text-muted-foreground print:hidden">
            ShopFlow v{CURRENT_APP_VERSION.version} · Keyboard: {modules.filter((m) => m.shortcut).map((m) => `${m.shortcut} ${m.label}`).join(' · ')}
          </footer>
        )}
      </main>
    </div>
  );
}

function ModuleBar({ module, pathname }: { module: AppModule; pathname: string }) {
  const Icon = module.icon;
  const currentAction = useSearchParams()?.get('action') ?? '';
  return (
    <nav className="shrink-0 border-b-2 border-border bg-card shadow-sm print:hidden" aria-label={`${module.label} menu`}>
      <div className="mx-auto flex max-w-[1600px] items-stretch gap-2 overflow-x-auto px-3 py-2 sm:px-5">
        <Link
          href="/dashboard"
          className="flex shrink-0 items-center gap-1.5 rounded-xl border-2 border-border px-3 text-sm font-bold text-foreground transition hover:bg-muted active:scale-95"
          title="Back to Home"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Back</span>
        </Link>

        <div className={`flex shrink-0 items-center gap-2.5 rounded-xl bg-gradient-to-br ${module.gradient} px-3 py-1.5 text-white shadow-md`}>
          <Icon className="h-6 w-6" />
          <div className="leading-tight">
            <div className="text-sm font-black sm:text-base">{module.label}</div>
            <div className="font-urdu text-[11px] leading-[1.9] text-white/90">{module.urdu}</div>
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
                className={`flex min-w-[120px] shrink-0 items-center gap-2.5 rounded-xl border-2 px-3 py-1.5 transition active:scale-95 ${
                  active
                    ? `border-transparent bg-gradient-to-br ${module.gradient} text-white shadow-md`
                    : 'border-border bg-background text-foreground hover:border-primary/50 hover:bg-muted'
                }`}
              >
                <ActionIcon className={`h-5 w-5 shrink-0 ${active ? '' : 'text-primary'}`} />
                <span className="leading-tight">
                  <span className="block text-sm font-bold">{action.label}</span>
                  <span className={`block font-urdu text-[11px] leading-[1.9] ${active ? 'text-white/90' : 'text-muted-foreground'}`}>
                    {action.urdu}
                  </span>
                </span>
              </Link>
            );
          })}
      </div>
    </nav>
  );
}

function initials(name: string) {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}
