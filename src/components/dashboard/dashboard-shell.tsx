'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Smartphone,
  Users,
  Truck,
  CreditCard,
  BarChart3,
  Settings,
  Menu,
  X,
  LogOut,
  ChevronDown,
  Store,
  Wallet,
} from 'lucide-react';
import type { AuthUser } from '@/lib/types';
import { logoutAction } from '@/app/(auth)/actions';
import { clearClientCaches } from '@/lib/clear-client-caches';
import { NavigationProgress } from '@/components/ui/navigation-progress';
import { AppUpdateNotifier } from '@/components/ui/app-update-notifier';
import { PwaInstallButton } from '@/components/pwa/pwa-install-button';
import { CURRENT_APP_VERSION } from '@/lib/app-version';

interface DashboardShellProps {
  user: AuthUser;
  children: React.ReactNode;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ElementType;
  permission?: string;
  children?: { label: string; href: string }[];
}

const navItems: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  {
    label: 'Sales',
    href: '/sales',
    icon: ShoppingCart,
    children: [
      { label: 'New Sale', href: '/sales/new' },
      { label: 'Sales History', href: '/sales' },
    ],
  },
  {
    label: 'Purchases',
    href: '/purchases',
    icon: Package,
    children: [
      { label: 'New Purchase', href: '/purchases/new' },
      { label: 'Purchase History', href: '/purchases' },
    ],
  },
  {
    label: 'Products',
    href: '/products',
    icon: Smartphone,
    children: [
      { label: 'All Products', href: '/products' },
      { label: 'Categories', href: '/products/categories' },
      { label: 'Brands', href: '/products/brands' },
    ],
  },
  { label: 'Customers', href: '/customers', icon: Users },
  { label: 'Suppliers', href: '/suppliers', icon: Truck },
  { label: 'Udhaar', href: '/udhaar', icon: Wallet },
  { label: 'Expenses', href: '/expenses', icon: CreditCard },
  { label: 'Reports', href: '/reports', icon: BarChart3 },
  {
    label: 'Settings',
    href: '/settings',
    icon: Settings,
    children: [
      { label: 'Shop Profile', href: '/settings' },
      { label: 'Users & Roles', href: '/settings/users' },
      { label: 'Preferences', href: '/settings/preferences' },
    ],
  },
];

export function DashboardShell({ user, children }: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [expandedItems, setExpandedItems] = useState<string[]>([]);

  // Proactively warm frequent routes in background during browser idle time for 0ms transitions
  useEffect(() => {
    // ⚡ Warm critical POS routes IMMEDIATELY on app load for 0ms POS opening
    try {
      router.prefetch('/sales/new');
      router.prefetch('/sales');
    } catch {
      // Ignore prefetch error
    }

    const routesToWarm = [
      '/dashboard',
      '/products',
      '/purchases',
      '/purchases/new',
      '/expenses',
      '/udhaar',
      '/customers',
      '/suppliers',
      '/reports',
      '/settings',
    ];
    const timer = setTimeout(() => {
      routesToWarm.forEach((route) => {
        try {
          router.prefetch(route);
        } catch {
          // Ignore prefetch error
        }
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [router]);

  useEffect(() => {
    const handler = () => setSidebarOpen((prev) => !prev);
    window.addEventListener('shopflow:toggle-sidebar', handler);
    return () => window.removeEventListener('shopflow:toggle-sidebar', handler);
  }, []);

  const toggleExpand = (label: string) => {
    setExpandedItems((prev) =>
      prev.includes(label)
        ? prev.filter((item) => item !== label)
        : [...prev, label]
    );
  };

  const isActive = (href: string) => {
    if (href === '/dashboard') return pathname === '/dashboard';
    return pathname.startsWith(href);
  };

  const initials = user.full_name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <NavigationProgress />
      <AppUpdateNotifier />
      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden animate-in fade-in-0 duration-200"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col border-r border-sidebar-border bg-sidebar transition-transform duration-300 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Sidebar Header */}
        <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-4">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sidebar-primary">
              <Store className="h-4 w-4 text-sidebar-primary-foreground" />
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-bold text-sidebar-foreground leading-none">
                ShopFlow
              </span>
              {user.shop?.name && (
                <span className="text-[10px] text-sidebar-foreground/60 leading-tight mt-0.5 max-w-[150px] truncate">
                  {user.shop.name}
                </span>
              )}
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground lg:hidden transition-colors"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            const expanded = expandedItems.includes(item.label);
            const hasChildren = item.children && item.children.length > 0;

            if (hasChildren) {
              return (
                <div key={item.label}>
                  <button
                    onClick={() => toggleExpand(item.label)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-all duration-150 cursor-pointer ${
                      active
                        ? 'bg-primary/15 text-primary font-bold border-l-4 border-primary'
                        : 'text-slate-800 dark:text-slate-200 hover:bg-sidebar-accent hover:text-primary'
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5 flex-shrink-0" />
                    <span className="flex-1 text-left">{item.label}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-200 ${
                        expanded ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {expanded && (
                    <div className="mt-0.5 ml-4 space-y-0.5 border-l-2 border-sidebar-border pl-4 animate-in slide-in-from-top-1 duration-150">
                      {item.children!.map((child) => (
                        <Link
                          key={child.href}
                          href={child.href}
                          prefetch={true}
                          onMouseEnter={() => router.prefetch(child.href)}
                          onTouchStart={() => router.prefetch(child.href)}
                          onClick={() => setSidebarOpen(false)}
                          className={`block rounded-md px-3 py-2 text-[13px] transition-colors duration-150 ${
                            pathname === child.href
                              ? 'bg-primary/15 text-primary font-bold border-l-2 border-primary'
                              : 'text-slate-700 dark:text-slate-300 font-medium hover:text-primary hover:bg-sidebar-accent/50'
                          }`}
                        >
                          {child.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onMouseEnter={() => router.prefetch(item.href)}
                onTouchStart={() => router.prefetch(item.href)}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-all duration-150 ${
                  active
                    ? 'bg-primary/15 text-primary font-bold border-l-4 border-primary'
                    : 'text-slate-800 dark:text-slate-200 hover:bg-sidebar-accent hover:text-primary'
                }`}
              >
                <Icon className="h-4.5 w-4.5 flex-shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer — User Info */}
        <div className="border-t-2 border-sidebar-border p-3">
          <div className="flex items-center gap-3 rounded-lg px-3 py-2 bg-sidebar-accent/30 border border-sidebar-border/60">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-white text-xs font-black shadow-2xs">
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-sidebar-foreground truncate">
                {user.full_name}
              </p>
              <p className="text-[11px] font-semibold text-sidebar-foreground/75 capitalize">
                {user.role.replace('_', ' ')}
              </p>
            </div>
          </div>
          <form action={logoutAction} onSubmit={clearClientCaches}>
            <button
              type="submit"
              className="mt-1.5 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-rose-100 hover:text-rose-700 dark:hover:bg-rose-950/50 dark:hover:text-rose-300 transition-colors duration-150 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign out</span>
            </button>
          </form>

          {/* Version Indicator */}
          <div className="mt-2 pt-2 border-t border-sidebar-border/60 px-3 flex items-center justify-between text-[11px] font-semibold text-sidebar-foreground/70">
            <span className="font-mono">ShopFlow v{CURRENT_APP_VERSION.version}</span>
            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Top Header — Hidden on POS (/sales/new) to allow full-screen cashier workflow */}
        {pathname !== '/sales/new' && (
          <header className="flex h-16 items-center gap-4 border-b border-border bg-card px-4 lg:px-6">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground lg:hidden transition-colors"
              aria-label="Open sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Header Right — User Quick Info & PWA Install */}
            <div className="flex items-center gap-2 ml-auto">
              <PwaInstallButton />
              {user.shop?.name && (
                <span className="hidden sm:inline-block text-xs text-muted-foreground bg-muted px-2.5 py-1 rounded-md">
                  {user.shop.name}
                </span>
              )}
            </div>
          </header>
        )}

        {/* Page Content */}
        <main
          className={`flex-1 ${
            pathname === '/sales/new'
              ? 'overflow-hidden flex flex-col p-1.5 sm:p-2 lg:p-2.5 max-w-[1920px] w-full mx-auto'
              : 'overflow-y-auto'
          }`}
        >
          <div
            className={
              pathname === '/sales/new'
                ? 'h-full w-full flex flex-col min-h-0'
                : 'mx-auto max-w-7xl px-4 py-6 lg:px-6 lg:py-8'
            }
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
