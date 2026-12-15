import {
  ShoppingCart,
  Smartphone,
  PackagePlus,
  Users,
  Truck,
  Receipt,
  BarChart3,
  Settings,
  PlusCircle,
  History,
  List,
  Tags,
  BadgeCheck,
  UserCog,
  Printer,
  Store,
  UserPlus,
  ScanLine,
  Upload,
  Lock,
  HandCoins,
  type LucideIcon,
} from 'lucide-react';
import { hasPermission } from '@/lib/permissions';
import { UR } from '@/lib/i18n';
import type { UserRole } from '@/lib/types';

/**
 * The shop app's navigation in one place: the home-screen tiles, the button
 * bar at the top of every screen and the F-key shortcuts all read from here.
 */

export interface SubAction {
  label: string;
  ur: string;
  href: string;
  icon: LucideIcon;
  permission?: string;
  /** Highlight only on an exact path match (list pages that have child routes). */
  exact?: boolean;
}

export interface AppModule {
  key: string;
  label: string;
  ur: string;
  href: string;
  icon: LucideIcon;
  /** Tailwind gradient for tiles and the active button. */
  gradient: string;
  /** Keyboard key, e.g. "F2". */
  shortcut?: string;
  permission?: string;
  /** Owner/manager only (mirrors the page guards). */
  manageOnly?: boolean;
  /** Path prefixes that belong to this module. */
  match: string[];
  actions: SubAction[];
}

export const APP_MODULES: AppModule[] = [
  {
    key: 'sale',
    label: 'Sales',
    ur: 'سیل',
    href: '/sales/new',
    icon: ShoppingCart,
    gradient: 'from-emerald-500 via-emerald-600 to-teal-700',
    shortcut: 'F2',
    permission: 'sales:create',
    match: ['/sales', '/day-end'],
    actions: [
      { label: 'New Sale', ur: UR.newSale, href: '/sales/new', icon: PlusCircle, permission: 'sales:create' },
      { label: 'Sales Record', ur: UR.sales, href: '/sales', icon: History, exact: true },
      { label: 'Day Closing', ur: 'دن بند', href: '/day-end', icon: Lock },
    ],
  },
  {
    key: 'products',
    label: 'Stock / Products',
    ur: UR.products,
    href: '/products',
    icon: Smartphone,
    gradient: 'from-sky-500 via-blue-600 to-indigo-700',
    shortcut: 'F3',
    permission: 'products:view',
    match: ['/products'],
    actions: [
      { label: 'All Products', ur: 'تمام مال', href: '/products', icon: List, exact: true },
      { label: 'Add Product', ur: 'نیا مال', href: '/products/new', icon: PlusCircle, permission: 'products:create' },
      { label: 'IMEI Check', ur: 'آئی ایم ای آئی', href: '/products/imei', icon: ScanLine },
      { label: 'Import', ur: 'ایکسل سے', href: '/products/import', icon: Upload, permission: 'products:create' },
      { label: 'Categories', ur: 'کیٹیگری', href: '/products/categories', icon: Tags, permission: 'categories:manage' },
      { label: 'Brands', ur: 'برانڈ', href: '/products/brands', icon: BadgeCheck, permission: 'brands:manage' },
    ],
  },
  {
    // Most used phones come from walk-in customers, not suppliers
    key: 'buy',
    label: 'Buy from Customer',
    ur: 'گاہک سے خریدیں',
    href: '/purchases/customer/new',
    icon: HandCoins,
    gradient: 'from-amber-500 via-orange-500 to-orange-700',
    shortcut: 'F4',
    permission: 'purchases:create',
    manageOnly: true,
    match: ['/purchases/customer'],
    actions: [
      { label: 'Buy Phone', ur: 'فون خریدیں', href: '/purchases/customer/new', icon: PlusCircle, permission: 'purchases:create' },
      { label: 'Buying Register', ur: 'خریداری رجسٹر', href: '/purchases/customer', icon: History, exact: true },
    ],
  },
  {
    key: 'customers',
    label: 'Customers',
    ur: UR.customers,
    href: '/customers',
    icon: Users,
    gradient: 'from-pink-500 via-rose-500 to-rose-700',
    shortcut: 'F6',
    permission: 'customers:view',
    match: ['/customers'],
    actions: [
      { label: 'All Customers', ur: 'تمام گاہک', href: '/customers', icon: Users, exact: true },
      { label: 'Add Customer', ur: 'نیا گاہک', href: '/customers?action=add', icon: UserPlus, permission: 'customers:create' },
    ],
  },
  {
    key: 'purchases',
    label: 'Stock In / Purchases',
    ur: UR.purchases,
    href: '/purchases',
    icon: PackagePlus,
    gradient: 'from-cyan-500 via-cyan-600 to-sky-800',
    shortcut: 'F7',
    permission: 'purchases:view',
    manageOnly: true,
    match: ['/purchases'],
    actions: [
      { label: 'New Purchase', ur: UR.stockIn, href: '/purchases/new', icon: PlusCircle, permission: 'purchases:create' },
      { label: 'Purchase History', ur: 'خریداری ریکارڈ', href: '/purchases', icon: History, exact: true },
    ],
  },
  {
    key: 'suppliers',
    label: 'Suppliers',
    ur: UR.suppliers,
    href: '/suppliers',
    icon: Truck,
    gradient: 'from-teal-500 via-teal-600 to-emerald-800',
    shortcut: 'F8',
    permission: 'suppliers:view',
    manageOnly: true,
    match: ['/suppliers'],
    actions: [
      { label: 'All Suppliers', ur: 'تمام سپلائر', href: '/suppliers', icon: Truck, exact: true },
      { label: 'Add Supplier', ur: 'نیا سپلائر', href: '/suppliers?action=add', icon: PlusCircle, permission: 'suppliers:create' },
    ],
  },
  {
    key: 'expenses',
    label: 'Expenses',
    ur: UR.expenses,
    href: '/expenses',
    icon: Receipt,
    gradient: 'from-rose-500 via-red-600 to-red-800',
    shortcut: 'F9',
    permission: 'expenses:view',
    manageOnly: true,
    match: ['/expenses'],
    actions: [
      { label: 'All Expenses', ur: 'تمام خرچے', href: '/expenses', icon: Receipt, exact: true },
      { label: 'Add Expense', ur: UR.addExpense, href: '/expenses?action=add', icon: PlusCircle, permission: 'expenses:create' },
    ],
  },
  {
    key: 'reports',
    label: 'Reports / Hisaab',
    ur: UR.reports,
    href: '/reports',
    icon: BarChart3,
    gradient: 'from-violet-500 via-purple-600 to-purple-800',
    permission: 'reports:view',
    manageOnly: true,
    match: ['/reports'],
    actions: [
      { label: 'Reports', ur: UR.reports, href: '/reports', icon: BarChart3, exact: true },
      { label: 'Product Report', ur: 'مال کی رپورٹ', href: '/reports/products', icon: Tags },
    ],
  },
  {
    key: 'settings',
    label: 'Settings',
    ur: UR.settings,
    href: '/settings',
    icon: Settings,
    gradient: 'from-slate-500 via-slate-700 to-slate-900',
    manageOnly: true,
    match: ['/settings'],
    actions: [
      { label: 'Shop Profile', ur: 'دکان کی معلومات', href: '/settings', icon: Store, exact: true },
      { label: 'Bill & Printing', ur: 'بل اور پرنٹ', href: '/settings/preferences', icon: Printer },
      { label: 'Staff & Passwords', ur: 'اسٹاف', href: '/settings/users', icon: UserCog, permission: 'users:manage' },
    ],
  },
];

export function modulesForRole(role: UserRole): AppModule[] {
  const canManage = role === 'shop_owner' || role === 'manager';
  return APP_MODULES.filter((m) => {
    if (m.manageOnly && !canManage) return false;
    return !m.permission || hasPermission(role, m.permission);
  }).map((m) => ({
    ...m,
    actions: m.actions.filter((a) => !a.permission || hasPermission(role, a.permission)),
  }));
}

export function findModule(pathname: string, modules: AppModule[] = APP_MODULES): AppModule | undefined {
  return modules.find((m) => m.match.some((p) => pathname === p || pathname.startsWith(`${p}/`)));
}

/** @param currentAction the current `?action=` value ('' when absent) */
export function isActionActive(action: SubAction, pathname: string, currentAction = ''): boolean {
  const [path, query] = action.href.split('?');
  const wanted = new URLSearchParams(query ?? '').get('action') ?? '';
  if (wanted || currentAction) return pathname === path && wanted === currentAction;
  if (action.exact) return pathname === path;
  return pathname === path || pathname.startsWith(`${path}/`);
}
