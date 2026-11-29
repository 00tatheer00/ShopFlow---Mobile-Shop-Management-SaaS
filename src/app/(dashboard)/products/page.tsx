import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus, Package, Boxes, Layers, Wallet, TrendingUp, AlertTriangle, XCircle } from 'lucide-react';
import { formatPKR } from '@/lib/types';
import { requireShopAccess, hasPermission } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ProductsTable } from './products-table';
import { ProductFilters } from './product-filters';

export const metadata: Metadata = { title: 'Products' };

interface SearchParams {
  search?: string;
  category?: string;
  brand?: string;
  status?: string;
  stock?: string;
  page?: string;
}

export default async function ProductsPage(props: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireShopAccess();
  const supabase = await createClient();
  const searchParams = await props.searchParams;
  const canCreate = hasPermission(user.role, 'products:create');

  const search = searchParams.search || '';
  const categoryFilter = searchParams.category || '';
  const brandFilter = searchParams.brand || '';
  const statusFilter = searchParams.status || 'active';
  const stockFilter = ['low', 'out', 'in'].includes(searchParams.stock || '') ? searchParams.stock! : '';
  const page = Number(searchParams.page) || 1;
  const perPage = 20;

  // Build product query
  let query = supabase
    .from('products')
    .select(`
      id, name, model, is_imei_tracked, sale_price, purchase_price,
      stock_quantity, low_stock_threshold, is_active, created_at,
      product_categories(id, name),
      brands(id, name)
    `, { count: 'exact' })
    .eq('shop_id', user.shop_id!)
    .order('created_at', { ascending: false });

  if (statusFilter === 'active') {
    query = query.eq('is_active', true);
  } else if (statusFilter === 'inactive') {
    query = query.eq('is_active', false);
  }

  if (search) {
    query = query.ilike('name', `%${search}%`);
  }
  if (categoryFilter) {
    query = query.eq('category_id', categoryFilter);
  }
  if (brandFilter) {
    query = query.eq('brand_id', brandFilter);
  }

  // Whole-shop stock figures (small rows; also resolves the "low stock" filter,
  // which compares two columns and so cannot be a PostgREST filter).
  const { data: stockRows } = await supabase
    .from('products')
    .select('id, stock_quantity, low_stock_threshold, purchase_price, sale_price')
    .eq('shop_id', user.shop_id!)
    .eq('is_active', true);

  const rows = stockRows ?? [];
  const summary = {
    products: rows.length,
    units: rows.reduce((s, p) => s + Math.max(0, p.stock_quantity), 0),
    costValue: rows.reduce((s, p) => s + Math.max(0, p.stock_quantity) * p.purchase_price, 0),
    saleValue: rows.reduce((s, p) => s + Math.max(0, p.stock_quantity) * p.sale_price, 0),
    low: rows.filter((p) => p.stock_quantity > 0 && p.stock_quantity <= p.low_stock_threshold).length,
    out: rows.filter((p) => p.stock_quantity <= 0).length,
  };

  if (stockFilter === 'out') {
    query = query.lte('stock_quantity', 0);
  } else if (stockFilter === 'in') {
    query = query.gt('stock_quantity', 0);
  } else if (stockFilter === 'low') {
    const lowIds = rows.filter((p) => p.stock_quantity <= p.low_stock_threshold).map((p) => p.id);
    query = query.in('id', lowIds.length ? lowIds : ['00000000-0000-0000-0000-000000000000']);
  }

  const from = (page - 1) * perPage;
  query = query.range(from, from + perPage - 1);

  // Fetch product list, categories, and brands concurrently in single round-trip
  const [{ data: products, count }, { data: categories }, { data: brands }] = await Promise.all([
    query,
    supabase
      .from('product_categories')
      .select('id, name')
      .eq('shop_id', user.shop_id!)
      .order('name'),
    supabase
      .from('brands')
      .select('id, name')
      .eq('shop_id', user.shop_id!)
      .order('name'),
  ]);

  const totalPages = Math.ceil((count || 0) / perPage);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">All Products</h1>
          <p className="mt-0.5 text-sm font-semibold text-muted-foreground">
            {count ?? 0} product{count !== 1 ? 's' : ''} match the current filters
          </p>
        </div>
        {canCreate && (
          <Link
            href="/products/new"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-700 px-5 py-3 text-base font-black text-white shadow-md transition hover:shadow-lg active:scale-95"
          >
            <Plus className="h-5 w-5" />
            Add Product
          </Link>
        )}
      </div>

      {/* Stock summary */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        <SummaryCard icon={Layers} label="Products" urdu="کل آئٹمز" value={String(summary.products)} tone="from-blue-500 to-indigo-700" />
        <SummaryCard icon={Boxes} label="Units in Stock" urdu="کل اسٹاک" value={summary.units.toLocaleString('en-PK')} tone="from-sky-500 to-cyan-700" />
        <SummaryCard icon={Wallet} label="Stock Value (Cost)" urdu="اسٹاک کی لاگت" value={formatPKR(summary.costValue)} tone="from-violet-500 to-purple-700" />
        <SummaryCard icon={TrendingUp} label="Expected Profit" urdu="متوقع منافع" value={formatPKR(summary.saleValue - summary.costValue)} tone="from-emerald-500 to-teal-700" />
        <SummaryCard icon={AlertTriangle} label="Low Stock" urdu="کم اسٹاک" value={String(summary.low)} tone="from-amber-500 to-orange-700" href="/products?stock=low" />
        <SummaryCard icon={XCircle} label="Out of Stock" urdu="ختم" value={String(summary.out)} tone="from-rose-500 to-red-700" href="/products?stock=out" />
      </div>

      {/* Filters */}
      <ProductFilters
        categories={categories || []}
        brands={brands || []}
        currentSearch={search}
        currentCategory={categoryFilter}
        currentBrand={brandFilter}
        currentStatus={statusFilter}
        currentStock={stockFilter}
      />

      {/* Products Table */}
      {products && products.length > 0 ? (
        <ProductsTable
          products={products.map((p) => ({
            ...p,
            category_name: (p.product_categories as unknown as { name: string })?.name || null,
            brand_name: (p.brands as unknown as { name: string })?.name || null,
          }))}
          userRole={user.role}
          rowOffset={from}
          currentPage={page}
          totalPages={totalPages}
          searchParams={{
            search: search || undefined,
            category: categoryFilter || undefined,
            brand: brandFilter || undefined,
            status: statusFilter !== 'active' ? statusFilter : undefined,
            stock: stockFilter || undefined,
            page: String(page),
          }}
        />
      ) : (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-primary/5">
            <Package className="h-7 w-7 text-primary/60" />
          </div>
          <h3 className="mt-5 text-lg font-semibold text-foreground">
            {search || categoryFilter || brandFilter || stockFilter ? 'No products found' : 'No products yet'}
          </h3>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">
            {search || categoryFilter || brandFilter || stockFilter
              ? 'Try adjusting your search or filters.'
              : 'Add your first product to start managing your inventory.'}
          </p>
          {canCreate && !search && !categoryFilter && !brandFilter && !stockFilter && (
            <Link
              href="/products/new"
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Add First Product
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  urdu,
  value,
  tone,
  href,
}: {
  icon: React.ElementType;
  label: string;
  urdu: string;
  value: string;
  tone: string;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[11px] font-black uppercase tracking-wide text-white/90">{label}</div>
          <div className="font-urdu text-[11px] leading-[1.9] text-white/85">{urdu}</div>
        </div>
        <Icon className="h-5 w-5 text-white/90" />
      </div>
      <div className="mt-1 font-mono text-lg font-black tabular-nums sm:text-xl">{value}</div>
    </>
  );
  const cls = `block rounded-2xl bg-gradient-to-br ${tone} p-3 text-white shadow-md`;
  return href ? (
    <Link href={href} className={`${cls} transition hover:-translate-y-0.5 hover:shadow-lg`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
