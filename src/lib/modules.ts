import {
  ShoppingCart,
  Smartphone,
  PackagePlus,
  Wallet,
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
  SlidersHorizontal,
  Store,
  HandCoins,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { hasPermission } from '@/lib/permissions';
import type { UserRole } from '@/lib/types';

/**
 * The app's navigation in one place: the home-screen tiles, the module
 * button bar on every page and the keyboard shortcuts all read from here.
 */

export interface SubAction {
  label: string;
  urdu: string;
  href: string;
  icon: LucideIcon;
  permission?: string;
  /** Highlight only on an exact path match (e.g. list pages with child routes). */
  exact?: boolean;
}

export interface AppModule {
  key: string;
  label: string;
  urdu: string;
  href: string;
  icon: LucideIcon;
  /** Tailwind gradient classes for tiles and headers. */
  gradient: string;
  /** Solid accent (text/border) for active states. */
  accent: string;
  /** Keyboard key, e.g. "F2". */
  shortcut?: string;
  permission?: string;
  /** Path prefixes that belong to this module. */
  match: string[];
  actions: SubAction[];
}

export const APP_MODULES: AppModule[] = [
  {
    key: 'sale',
    label: 'New Sale',
    urdu: 'نئی سیل',
    href: '/sales/new',
    icon: ShoppingCart,
    gradient: 'from-emerald-500 via-emerald-600 to-teal-700',
    accent: 'emerald',
    shortcut: 'F2',
    permission: 'sales:create',
    match: ['/sales'],
    actions: [
      { label: 'New Sale', urdu: 'نئی سیل', href: '/sales/new', icon: PlusCircle, permission: 'sales:create' },
      { label: 'Sales History', urdu: 'سیل ریکارڈ', href: '/sales', icon: History, exact: true },
    ],
  },
  {
    key: 'products',
    label: 'Products & Stock',
    urdu: 'موبائل اور اسٹاک',
    href: '/products',
    icon: Smartphone,
    gradient: 'from-blue-500 via-indigo-600 to-indigo-800',
    accent: 'indigo',
    shortcut: 'F3',
    permission: 'products:view',
    match: ['/products'],
    actions: [
      { label: 'All Products', urdu: 'تمام پروڈکٹس', href: '/products', icon: List, exact: true },
      { label: 'Add Product', urdu: 'نیا پروڈکٹ', href: '/products/new', icon: PlusCircle, permission: 'products:create' },
      { label: 'Categories', urdu: 'کیٹیگری', href: '/products/categories', icon: Tags, permission: 'categories:manage' },
      { label: 'Brands', urdu: 'برانڈ', href: '/products/brands', icon: BadgeCheck, permission: 'brands:manage' },
    ],
  },
  {
    key: 'udhaar',
    label: 'Udhaar / Khata',
    urdu: 'ادھار کھاتہ',
    href: '/udhaar',
    icon: Wallet,
    gradient: 'from-rose-500 via-rose-600 to-red-700',
    accent: 'rose',
    shortcut: 'F4',
    permission: 'udhaar:view',
    match: ['/udhaar'],
    actions: [
      { label: 'Balances', urdu: 'بقایا جات', href: '/udhaar', icon: Wallet, exact: true },
      { label: 'Receive Payment', urdu: 'وصولی', href: '/udhaar?action=receive', icon: HandCoins, permission: 'udhaar:payment' },
      { label: 'Add Udhaar', urdu: 'ادھار درج کریں', href: '/udhaar?action=add', icon: PlusCircle, permission: 'udhaar:payment' },
      { label: 'Ledger History', urdu: 'کھاتہ ریکارڈ', href: '/udhaar?action=history', icon: History },
    ],
  },
  {
    key: 'purchases',
    label: 'Purchases',
    urdu: 'خریداری',
    href: '/purchases',
    icon: PackagePlus,
    gradient: 'from-orange-400 via-orange-500 to-amber-700',
    accent: 'orange',
    shortcut: 'F6',
    permission: 'purchases:view',
    match: ['/purchases'],
    actions: [
      { label: 'New Purchase', urdu: 'نئی خریداری', href: '/purchases/new', icon: PlusCircle, permission: 'purchases:create' },
      { label: 'Purchase History', urdu: 'خریداری ریکارڈ', href: '/purchases', icon: History, exact: true },
    ],
  },
  {
    key: 'customers',
    label: 'Customers',
    urdu: 'گاہک',
    href: '/customers',
    icon: Users,
    gradient: 'from-sky-400 via-sky-600 to-cyan-800',
    accent: 'sky',
    shortcut: 'F7',
    permission: 'customers:view',
    match: ['/customers'],
    actions: [
      { label: 'All Customers', urdu: 'تمام گاہک', href: '/customers', icon: Users, exact: true },
      { label: 'Add Customer', urdu: 'نیا گاہک', href: '/customers?action=add', icon: UserPlus, permission: 'customers:create' },
    ],
  },
  {
    key: 'suppliers',
    label: 'Suppliers',
    urdu: 'سپلائر',
    href: '/suppliers',
    icon: Truck,
    gradient: 'from-amber-400 via-yellow-600 to-yellow-800',
    accent: 'amber',
    shortcut: 'F8',
    permission: 'suppliers:view',
    match: ['/suppliers'],
    actions: [
      { label: 'All Suppliers', urdu: 'تمام سپلائر', href: '/suppliers', icon: Truck, exact: true },
      { label: 'Add Supplier', urdu: 'نیا سپلائر', href: '/suppliers?action=add', icon: PlusCircle, permission: 'suppliers:create' },
    ],
  },
  {
    key: 'expenses',
    label: 'Expenses',
    urdu: 'اخراجات',
    href: '/expenses',
    icon: Receipt,
    gradient: 'from-fuchsia-500 via-purple-600 to-violet-800',
    accent: 'purple',
    shortcut: 'F9',
    permission: 'expenses:view',
    match: ['/expenses'],
    actions: [
      { label: 'All Expenses', urdu: 'تمام اخراجات', href: '/expenses', icon: Receipt, exact: true },
      { label: 'Add Expense', urdu: 'نیا خرچہ', href: '/expenses?action=add', icon: PlusCircle, permission: 'expenses:create' },
    ],
  },
  {
    key: 'reports',
    label: 'Reports',
    urdu: 'رپورٹس',
    href: '/reports',
    icon: BarChart3,
    gradient: 'from-teal-400 via-teal-600 to-emerald-800',
    accent: 'teal',
    permission: 'reports:view',
    match: ['/reports'],
    actions: [{ label: 'Business Reports', urdu: 'کاروباری رپورٹ', href: '/reports', icon: BarChart3, exact: true }],
  },
  {
    key: 'settings',
    label: 'Settings',
    urdu: 'سیٹنگز',
    href: '/settings',
    icon: Settings,
    gradient: 'from-slate-500 via-slate-700 to-slate-900',
    accent: 'slate',
    match: ['/settings'],
    actions: [
      { label: 'Shop Profile', urdu: 'دکان کی معلومات', href: '/settings', icon: Store, exact: true },
      { label: 'Users & Roles', urdu: 'اسٹاف', href: '/settings/users', icon: UserCog, permission: 'users:manage' },
      { label: 'Preferences', urdu: 'ترجیحات', href: '/settings/preferences', icon: SlidersHorizontal },
    ],
  },
];

/** Roles that may open Settings at all (matches the page guards). */
const SETTINGS_ROLES: UserRole[] = ['shop_owner', 'manager'];

export function modulesForRole(role: UserRole): AppModule[] {
  return APP_MODULES.filter((m) => {
    if (m.key === 'settings') return SETTINGS_ROLES.includes(role);
    return !m.permission || hasPermission(role, m.permission) || hasPermission(role, `${m.permission}:own`);
  }).map((m) => ({
    ...m,
    actions: m.actions.filter((a) => !a.permission || hasPermission(role, a.permission)),
  }));
}

export function findModule(pathname: string, modules: AppModule[] = APP_MODULES): AppModule | undefined {
  return modules.find((m) => m.match.some((p) => pathname === p || pathname.startsWith(`${p}/`)));
}

/**
 * @param currentAction the current `?action=` value ('' when absent)
 */
export function isActionActive(action: SubAction, pathname: string, currentAction = ''): boolean {
  const [path, query] = action.href.split('?');
  const wanted = new URLSearchParams(query ?? '').get('action') ?? '';
  if (wanted || currentAction) {
    return pathname === path && wanted === currentAction;
  }
  if (action.exact) return pathname === path;
  return pathname === path || pathname.startsWith(`${path}/`);
}
