'use server';

import { dbError } from '@/lib/db-error';
import { createClient } from '@/lib/supabase/server';
import { escapeLike } from '@/lib/supabase/queries';
import { requireShopAccess, hasPermission } from '@/lib/auth';
import {
  productSchema,
  productCategorySchema,
  brandSchema,
  stockAdjustmentSchema,
} from '@/lib/validations';
import { revalidatePath } from 'next/cache';
import { validateImeiString } from '@/lib/validations';
import { getAdminClient } from '@/lib/supabase/admin';
import { sniffImageType, ensurePublicImageBucket } from '@/lib/image-upload';

const PRODUCT_IMAGE_BUCKET = 'product-images';
const MAX_PRODUCT_IMAGE_BYTES = 900 * 1024;

/** Phone details sent by the product form (migration 025). */
function readDetails(formData: FormData) {
  const v = (k: string) => String(formData.get(k) || '').trim();
  return {
    image_url: v('image_url'),
    storage: v('storage'),
    ram: v('ram'),
    color: v('color'),
    pta_status: v('pta_status') as '' | 'pta' | 'non_pta' | 'jv',
    condition: v('condition') as '' | 'new' | 'used' | 'refurbished',
    warranty: v('warranty'),
    notes: v('notes'),
  };
}

/** Columns to save; a photo URL is kept only if it is this shop's own upload. */
function detailColumns(
  d: { image_url?: string; storage?: string; ram?: string; color?: string; pta_status?: string; condition?: string; warranty?: string; notes?: string },
  shopId: string
) {
  const prefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${PRODUCT_IMAGE_BUCKET}/${shopId}/`;
  return {
    image_url: d.image_url && d.image_url.startsWith(prefix) ? d.image_url : null,
    storage: d.storage || null,
    ram: d.ram || null,
    color: d.color || null,
    pta_status: d.pta_status || null,
    condition: d.condition || null,
    warranty: d.warranty || null,
    notes: d.notes || null,
  };
}

const isMissingDetailColumn = (msg?: string) =>
  /image_url|storage|ram|color|pta_status|condition|warranty|notes|chk_products_details/.test(msg || '');

/** Upload a product photo (already shrunk in the browser). Returns its public URL. */
export async function uploadProductImage(formData: FormData) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'products:create') && !hasPermission(user.role, 'products:edit')) {
    return { error: 'You do not have permission to add product photos.' };
  }
  const file = formData.get('image');
  if (!(file instanceof File) || file.size === 0) return { error: 'Please choose a picture.' };
  if (file.size > MAX_PRODUCT_IMAGE_BYTES) return { error: 'Picture is too large (max 900 KB).' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) return { error: 'Only PNG, JPG or WebP pictures are allowed.' };
  const admin = getAdminClient();
  if (!admin) return { error: 'Photo upload is not set up on the server (service key missing).' };
  await ensurePublicImageBucket(admin, PRODUCT_IMAGE_BUCKET, MAX_PRODUCT_IMAGE_BYTES);
  const path = `${user.shop_id}/${crypto.randomUUID()}.${type.ext}`;
  const { error } = await admin.storage
    .from(PRODUCT_IMAGE_BUCKET)
    .upload(path, bytes, { contentType: type.mime, cacheControl: '31536000', upsert: false });
  if (error) return { error: dbError(error, 'Could not upload the picture. Please try again.') };
  const { data } = admin.storage.from(PRODUCT_IMAGE_BUCKET).getPublicUrl(path);
  return { success: true, url: data.publicUrl };
}

// ---- Products ----

/** Empty -> default 5, but an explicit 0 ("never warn") is respected. */
function parseThreshold(value: FormDataEntryValue | null): number {
  if (value === null || String(value).trim() === '') return 5;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 5;
}

// IMEIs typed in the product form (one per line); returns an error or the clean list
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function readFormImeis(supabase: any, shopId: string, formData: FormData, tracked: boolean): Promise<{ imeis: string[]; error?: string }> {
  const imeis = tracked
    ? Array.from(new Set(String(formData.get('imei_numbers') || '').split(/[\s,]+/).map((x) => x.trim()).filter(Boolean)))
    : [];
  const badImei = imeis.find((x) => !validateImeiString(x).isValidFormat);
  if (badImei) return { imeis, error: `IMEI "${badImei}" is not valid. Each IMEI must be 15 digits.` };
  if (imeis.length > 500) return { imeis, error: 'Too many IMEIs at once (max 500). Use Stock In for big lots.' };
  if (imeis.length) {
    const { data: taken } = await supabase.from('imei_records').select('imei_number').eq('shop_id', shopId).in('imei_number', imeis).limit(1);
    if (taken && taken.length) return { imeis, error: `IMEI ${taken[0].imei_number} is already in your stock.` };
  }
  return { imeis };
}

export async function createProduct(formData: FormData) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'products:create')) {
    return { error: 'You do not have permission to create products.' };
  }

  const raw = {
    name: (formData.get('name') as string)?.trim(),
    category_id: (formData.get('category_id') as string) || undefined,
    brand_id: (formData.get('brand_id') as string) || undefined,
    model: (formData.get('model') as string)?.trim() || undefined,
    is_imei_tracked: formData.get('is_imei_tracked') === 'true',
    sale_price: Number(formData.get('sale_price')) || 0,
    purchase_price: Number(formData.get('purchase_price')) || 0,
    stock_quantity: Number(formData.get('stock_quantity')) || 0,
    low_stock_threshold: parseThreshold(formData.get('low_stock_threshold')),
    ...readDetails(formData),
  };

  const result = productSchema.safeParse(raw);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const supabase = await createClient();

  // Check for duplicate active product with the exact same name in this shop
  const { data: duplicate } = await supabase
    .from('products')
    .select('id')
    .eq('shop_id', user.shop_id!)
    .ilike('name', escapeLike(result.data.name))
    .eq('is_active', true)
    .limit(1)
    .maybeSingle();

  if (duplicate) {
    return { error: `A product named "${result.data.name}" already exists in your inventory.` };
  }

  if (result.data.category_id) {
    const { data: cat } = await supabase
      .from('product_categories')
      .select('id')
      .eq('id', result.data.category_id)
      .eq('shop_id', user.shop_id!)
      .single();
    if (!cat) return { error: 'Invalid product category for this shop.' };
  }

  if (result.data.brand_id) {
    const { data: brand } = await supabase
      .from('brands')
      .select('id')
      .eq('id', result.data.brand_id)
      .eq('shop_id', user.shop_id!)
      .single();
    if (!brand) return { error: 'Invalid brand for this shop.' };
  }

  // IMEIs typed in the form (one per line) become in-stock phones
  const { imeis, error: imeiReadError } = await readFormImeis(supabase, user.shop_id!, formData, result.data.is_imei_tracked);
  if (imeiReadError) return { error: imeiReadError };
  if (!result.data.is_imei_tracked && !(result.data.stock_quantity > 0)) {
    return { error: 'Stock likhein: ye cheez kitni hai? (kam az kam 1)' };
  }
  if (result.data.is_imei_tracked && imeis.length === 0) {
    return { error: 'Phone ka IMEI likhein. IMEI ke baghair phone stock mein nahi aata (Out of Stock dikhega).' };
  }

  // Convert prices to paisas for storage
  // IMEI-tracked products start at 0; the IMEIs above are added right after.
  const initialStock = result.data.is_imei_tracked ? 0 : Math.max(0, result.data.stock_quantity);

  const baseRow = {
      shop_id: user.shop_id,
      name: result.data.name,
      category_id: result.data.category_id || null,
      brand_id: result.data.brand_id || null,
      model: result.data.model || null,
      is_imei_tracked: result.data.is_imei_tracked,
      sale_price: Math.round(result.data.sale_price * 100), // to paisas
      purchase_price: Math.round(result.data.purchase_price * 100),
      stock_quantity: initialStock,
      low_stock_threshold: result.data.low_stock_threshold,
      is_active: true,
  };
  let { data: insertedProduct, error } = await supabase
    .from('products')
    .insert({ ...baseRow, ...detailColumns(result.data, user.shop_id!) })
    .select('id, name')
    .single();
  if (error && isMissingDetailColumn(error.message)) {
    // Database without SQL 025: save the basic product
    ({ data: insertedProduct, error } = await supabase.from('products').insert(baseRow).select('id, name').single());
  }

  if (error || !insertedProduct) {
    console.error('Create product error:', error);
    return { error: dbError(error, 'Product save nahi hua.') };
  }

  if (imeis.length) {
    const { error: imeiError } = await supabase.from('imei_records').insert(
      imeis.map((imei_number) => ({ shop_id: user.shop_id, product_id: insertedProduct!.id, imei_number, status: 'in_stock' }))
    );
    const { error: stockError } = imeiError
      ? { error: imeiError }
      : await supabase.rpc('increment_product_stock', { p_shop_id: user.shop_id, p_product_id: insertedProduct.id, p_quantity: imeis.length });
    if (imeiError || stockError) {
      // Undo so the shop never has a phone without its IMEIs
      const privileged = getAdminClient() ?? supabase;
      await privileged.from('imei_records').delete().eq('product_id', insertedProduct.id);
      await privileged.from('products').delete().eq('id', insertedProduct.id).eq('shop_id', user.shop_id!);
      return { error: 'Could not save the IMEIs. Nothing was saved — please try again.' };
    }
  }

  // Audit log
  await supabase.from('audit_logs').insert({
    shop_id: user.shop_id,
    user_id: user.id,
    action: 'product_create',
    entity_type: 'product',
    entity_id: insertedProduct.id,
    metadata: {
      product_name: insertedProduct.name,
      is_imei_tracked: result.data.is_imei_tracked,
      sale_price: result.data.sale_price,
    },
  });

  revalidatePath('/products');
  return { success: true, productId: insertedProduct.id };
}

export async function updateProduct(id: string, formData: FormData) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'products:edit')) {
    return { error: 'You do not have permission to edit products.' };
  }

  const raw = {
    name: (formData.get('name') as string)?.trim(),
    category_id: (formData.get('category_id') as string) || undefined,
    brand_id: (formData.get('brand_id') as string) || undefined,
    model: (formData.get('model') as string)?.trim() || undefined,
    is_imei_tracked: formData.get('is_imei_tracked') === 'true',
    sale_price: Number(formData.get('sale_price')) || 0,
    purchase_price: Number(formData.get('purchase_price')) || 0,
    stock_quantity: Number(formData.get('stock_quantity')) || 0,
    low_stock_threshold: parseThreshold(formData.get('low_stock_threshold')),
    ...readDetails(formData),
  };

  const result = productSchema.safeParse(raw);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const supabase = await createClient();

  // 1. Fetch existing product to verify ownership and validate state transitions
  const { data: existing } = await supabase
    .from('products')
    .select('id, name, is_imei_tracked, stock_quantity')
    .eq('id', id)
    .eq('shop_id', user.shop_id!)
    .single();

  if (!existing) {
    return { error: 'Product not found or does not belong to your shop.' };
  }

  // 2. Safe IMEI mode transitions
  if (existing.is_imei_tracked && !result.data.is_imei_tracked) {
    // Attempting to disable IMEI tracking: check if any IMEI records exist
    const { count: imeiCount } = await supabase
      .from('imei_records')
      .select('id', { count: 'exact', head: true })
      .eq('product_id', id)
      .eq('shop_id', user.shop_id!);

    if (imeiCount && imeiCount > 0) {
      return {
        error: `Cannot disable IMEI tracking: ${imeiCount} IMEI record(s) exist for this device. Disabling would corrupt serial tracking.`,
      };
    }
  }

  if (!existing.is_imei_tracked && result.data.is_imei_tracked) {
    // Attempting to enable IMEI tracking on non-tracked product: check existing stock
    if (existing.stock_quantity > 0) {
      return {
        error: `Cannot enable IMEI tracking while non-IMEI stock (${existing.stock_quantity} units) exists. Please adjust stock to 0 first or create a separate tracked product.`,
      };
    }
  }

  // Check duplicate product name if renamed
  if (result.data.name.toLowerCase() !== existing.name.toLowerCase()) {
    const { data: duplicate } = await supabase
      .from('products')
      .select('id')
      .eq('shop_id', user.shop_id!)
      .ilike('name', escapeLike(result.data.name))
      .eq('is_active', true)
      .neq('id', id)
      .limit(1)
      .maybeSingle();

    if (duplicate) {
      return { error: `Another active product named "${result.data.name}" already exists.` };
    }
  }

  if (result.data.category_id) {
    const { data: cat } = await supabase
      .from('product_categories')
      .select('id')
      .eq('id', result.data.category_id)
      .eq('shop_id', user.shop_id!)
      .single();
    if (!cat) return { error: 'Invalid product category for this shop.' };
  }

  if (result.data.brand_id) {
    const { data: brand } = await supabase
      .from('brands')
      .select('id')
      .eq('id', result.data.brand_id)
      .eq('shop_id', user.shop_id!)
      .single();
    if (!brand) return { error: 'Invalid brand for this shop.' };
  }

  // New phones added while editing (IMEIs typed in the form)
  const { imeis: newImeis, error: imeiReadError } = await readFormImeis(supabase, user.shop_id!, formData, result.data.is_imei_tracked);
  if (imeiReadError) return { error: imeiReadError };

  // Stock is NOT written here. Writing back the value read above would erase any
  // sale made in between. Stock only changes via sales, purchases and adjustStock.

  const updateRow = {
      name: result.data.name,
      category_id: result.data.category_id || null,
      brand_id: result.data.brand_id || null,
      model: result.data.model || null,
      is_imei_tracked: result.data.is_imei_tracked,
      sale_price: Math.round(result.data.sale_price * 100),
      purchase_price: Math.round(result.data.purchase_price * 100),
      low_stock_threshold: result.data.low_stock_threshold,
  };
  let { error } = await supabase
    .from('products')
    .update({ ...updateRow, ...detailColumns(result.data, user.shop_id!) })
    .eq('id', id)
    .eq('shop_id', user.shop_id!);
  if (error && isMissingDetailColumn(error.message)) {
    ({ error } = await supabase.from('products').update(updateRow).eq('id', id).eq('shop_id', user.shop_id!));
  }

  if (error) {
    console.error('Update product error:', error);
    return { error: dbError(error, 'Product update nahi hua.') };
  }

  if (newImeis.length) {
    const { error: imeiError } = await supabase.from('imei_records').insert(
      newImeis.map((imei_number) => ({ shop_id: user.shop_id, product_id: id, imei_number, status: 'in_stock' }))
    );
    const { error: stockError } = imeiError
      ? { error: imeiError }
      : await supabase.rpc('increment_product_stock', { p_shop_id: user.shop_id, p_product_id: id, p_quantity: newImeis.length });
    if (imeiError || stockError) {
      if (!imeiError) {
        const privileged = getAdminClient() ?? supabase;
        await privileged.from('imei_records').delete().eq('shop_id', user.shop_id!).eq('product_id', id).in('imei_number', newImeis);
      }
      return { error: 'Details saved, but the new IMEIs could not be added. Please try again.' };
    }
  }

  // Audit log
  await supabase.from('audit_logs').insert({
    shop_id: user.shop_id,
    user_id: user.id,
    action: 'product_update',
    entity_type: 'product',
    entity_id: id,
    metadata: {
      name: result.data.name,
      sale_price: result.data.sale_price,
    },
  });

  revalidatePath('/products');
  return { success: true };
}

export async function deleteProduct(id: string) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'products:delete')) {
    return { error: 'You do not have permission to delete products.' };
  }

  const supabase = await createClient();

  // 1. Verify product ownership and check integrity dependencies
  const { data: product } = await supabase
    .from('products')
    .select('id, name, stock_quantity')
    .eq('id', id)
    .eq('shop_id', user.shop_id!)
    .single();

  if (!product) {
    return { error: 'Product not found.' };
  }

  // Check IMEIs
  const { count: imeiCount } = await supabase
    .from('imei_records')
    .select('id', { count: 'exact', head: true })
    .eq('product_id', id)
    .eq('shop_id', user.shop_id!);

  // Check sales history
  const { count: saleCount } = await supabase
    .from('sale_items')
    .select('id', { count: 'exact', head: true })
    .eq('product_id', id);

  // Check purchase history
  const { count: purchaseCount } = await supabase
    .from('purchase_items')
    .select('id', { count: 'exact', head: true })
    .eq('product_id', id);

  const hasHistory = (saleCount && saleCount > 0) || (purchaseCount && purchaseCount > 0);
  const hasInventory = product.stock_quantity > 0 || (imeiCount && imeiCount > 0);

  if (hasHistory || hasInventory) {
    // Unsafe for permanent deletion — deactivate/archive instead to protect ledger and history
    const { error: archiveError } = await supabase
      .from('products')
      .update({ is_active: false })
      .eq('id', id)
      .eq('shop_id', user.shop_id!);

    if (archiveError) {
      return { error: dbError(archiveError, 'Failed to archive product.') };
    }

    await supabase.from('audit_logs').insert({
      shop_id: user.shop_id,
      user_id: user.id,
      action: 'product_archive',
      entity_type: 'product',
      entity_id: id,
      metadata: {
        product_name: product.name,
        stock_quantity: product.stock_quantity,
        imei_count: imeiCount || 0,
        sale_count: saleCount || 0,
        purchase_count: purchaseCount || 0,
        reason: 'Archived due to historical records or remaining stock',
      },
    });

    revalidatePath('/products');
    return {
      success: true,
      archived: true,
      message: `"${product.name}" has historical transactions or stock. It has been deactivated and archived instead of permanently deleted.`,
    };
  }

  // Safe for hard permanent delete (no history, no stock, no IMEIs)
  const { error: deleteError } = await supabase
    .from('products')
    .delete()
    .eq('id', id)
    .eq('shop_id', user.shop_id!);

  if (deleteError) {
    console.error('Delete product error:', deleteError);
    return { error: dbError(deleteError, 'Failed to delete product.') };
  }

  await supabase.from('audit_logs').insert({
    shop_id: user.shop_id,
    user_id: user.id,
    action: 'product_delete',
    entity_type: 'product',
    entity_id: id,
    metadata: { product_name: product.name },
  });

  revalidatePath('/products');
  return { success: true, deleted: true, message: `Product "${product.name}" permanently deleted.` };
}

export async function toggleProductStatus(id: string, isActive: boolean) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'products:edit')) {
    return { error: 'You do not have permission to change product status.' };
  }

  const supabase = await createClient();

  const { data: product } = await supabase
    .from('products')
    .select('id, name')
    .eq('id', id)
    .eq('shop_id', user.shop_id!)
    .single();

  if (!product) {
    return { error: 'Product not found.' };
  }

  const { error } = await supabase
    .from('products')
    .update({ is_active: isActive })
    .eq('id', id)
    .eq('shop_id', user.shop_id!);

  if (error) {
    return { error: dbError(error, 'Failed to update product status.') };
  }

  await supabase.from('audit_logs').insert({
    shop_id: user.shop_id,
    user_id: user.id,
    action: isActive ? 'product_activate' : 'product_deactivate',
    entity_type: 'product',
    entity_id: id,
    metadata: { product_name: product.name, is_active: isActive },
  });

  revalidatePath('/products');
  return { success: true, is_active: isActive };
}

// ---- Stock Adjustments (Section 13) ----

export async function adjustStock(payload: {
  product_id: string;
  adjustment: number;
  reason: string;
}) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'products:edit')) {
    return { error: 'Only shop owners and managers can perform manual stock adjustments.' };
  }

  const result = stockAdjustmentSchema.safeParse(payload);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const supabase = await createClient();

  // 1. Fetch product & verify tenant ownership
  const { data: product } = await supabase
    .from('products')
    .select('id, name, stock_quantity, is_imei_tracked')
    .eq('id', result.data.product_id)
    .eq('shop_id', user.shop_id!)
    .single();

  if (!product) {
    return { error: 'Product not found in your shop.' };
  }

  // IMEI products cannot be manually stock-adjusted by arbitrary numbers
  if (product.is_imei_tracked) {
    return {
      error: 'Manual numerical stock adjustment is not allowed for IMEI-tracked devices. Please record a purchase or disposal with specific 15-digit IMEIs.',
    };
  }

  const adjustment = result.data.adjustment;
  const qty = Math.abs(adjustment);

  // 2. Atomic stock change in the database (safe even while the POS is selling)
  const { data: newStockValue, error: updateError } = await supabase.rpc(
    adjustment > 0 ? 'increment_product_stock' : 'decrement_product_stock',
    { p_shop_id: user.shop_id, p_product_id: product.id, p_quantity: qty }
  );

  if (updateError) {
    if (adjustment < 0) {
      return {
        error: `Stock cannot become negative. Current stock is ${product.stock_quantity || 0}, you tried to remove ${qty}.`,
      };
    }
    return { error: 'Failed to update stock quantity.' };
  }

  const newStock = Number(newStockValue);
  const oldStock = newStock - adjustment;

  // 3. Record in stock_adjustments table for complete auditability
  await supabase.from('stock_adjustments').insert({
    shop_id: user.shop_id,
    product_id: product.id,
    adjustment: result.data.adjustment,
    old_stock: oldStock,
    new_stock: newStock,
    reason: result.data.reason.trim(),
    created_by: user.id,
  });

  // 4. Record in audit_logs
  await supabase.from('audit_logs').insert({
    shop_id: user.shop_id,
    user_id: user.id,
    action: 'stock_adjustment',
    entity_type: 'product',
    entity_id: product.id,
    metadata: {
      product_name: product.name,
      old_stock: oldStock,
      new_stock: newStock,
      adjustment: result.data.adjustment,
      reason: result.data.reason.trim(),
    },
  });

  revalidatePath('/products');
  revalidatePath('/dashboard');
  return { success: true, oldStock, newStock };
}

// ---- IMEI Search / Lifecycle Lookup (Section 10) ----

export interface ImeiSearchResult {
  id: string;
  imei_number: string;
  status: string;
  created_at: string;
  updated_at: string;
  product: {
    id: string;
    name: string;
    model: string | null;
    brand_name: string | null;
  };
  purchase?: {
    id: string;
    purchase_date: string;
    supplier_name: string | null;
  } | null;
  sale?: {
    id: string;
    invoice_number: string;
    created_at: string;
    customer_name: string | null;
    customer_phone: string | null;
  } | null;
}

export async function searchImei(imeiQuery: string): Promise<{
  error?: string;
  results?: ImeiSearchResult[];
}> {
  const user = await requireShopAccess();
  // IMEIs are digits only; stripping everything else also neutralises LIKE wildcards
  const trimmed = (imeiQuery || '').replace(/\D/g, '').slice(0, 15);
  if (!trimmed || trimmed.length < 3) {
    return { error: 'Please enter at least 3 digits to search IMEI.' };
  }

  const supabase = await createClient();

  // Tenant-scoped IMEI search.
  // imei_records.purchase_item_id / sale_item_id have no foreign keys, so the
  // purchase and sale details are loaded with two follow-up queries by id.
  const { data: records, error } = await supabase
    .from('imei_records')
    .select(`
      id, imei_number, status, created_at, updated_at, purchase_item_id, sale_item_id,
      product:products (id, name, model, brand:brands(name))
    `)
    .eq('shop_id', user.shop_id!)
    .ilike('imei_number', `%${trimmed}%`)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    console.error('IMEI search error:', error);
    return { error: dbError(error, 'Failed to search IMEI records.') };
  }

  interface RawImeiRecord {
    id: string;
    imei_number: string;
    status: string;
    created_at: string;
    updated_at: string;
    purchase_item_id: string | null;
    sale_item_id: string | null;
    product?: { id?: string; name?: string; model?: string | null; brand?: { name?: string } | null } | null;
  }
  const rows = (records as unknown as RawImeiRecord[]) || [];

  const purchaseItemIds = rows.map((r) => r.purchase_item_id).filter((x): x is string => Boolean(x));
  const saleItemIds = rows.map((r) => r.sale_item_id).filter((x): x is string => Boolean(x));

  const [{ data: purchaseItems }, { data: saleItems }] = await Promise.all([
    purchaseItemIds.length
      ? supabase
          .from('purchase_items')
          .select('id, purchase:purchases(id, purchase_date, shop_id, supplier:suppliers(name))')
          .in('id', purchaseItemIds)
      : Promise.resolve({ data: [] as unknown[] }),
    saleItemIds.length
      ? supabase
          .from('sale_items')
          .select('id, sale:sales(id, invoice_number, created_at, shop_id, customer:customers(name, phone))')
          .in('id', saleItemIds)
      : Promise.resolve({ data: [] as unknown[] }),
  ]);

  type PurchaseLink = { id: string; purchase?: { id: string; purchase_date: string; shop_id: string; supplier?: { name?: string } | null } | null };
  type SaleLink = { id: string; sale?: { id: string; invoice_number: string; created_at: string; shop_id: string; customer?: { name?: string; phone?: string } | null } | null };
  const purchaseById = new Map(((purchaseItems || []) as PurchaseLink[]).map((p) => [p.id, p.purchase]));
  const saleById = new Map(((saleItems || []) as SaleLink[]).map((x) => [x.id, x.sale]));

  const results: ImeiSearchResult[] = rows.map((r) => {
    const prod = r.product;
    const purchase = r.purchase_item_id ? purchaseById.get(r.purchase_item_id) : null;
    const sale = r.sale_item_id ? saleById.get(r.sale_item_id) : null;

    return {
      id: r.id,
      imei_number: r.imei_number,
      status: r.status,
      created_at: r.created_at,
      updated_at: r.updated_at,
      product: {
        id: prod?.id || '',
        name: prod?.name || 'Unknown Product',
        model: prod?.model || null,
        brand_name: prod?.brand?.name || null,
      },
      purchase:
        purchase && purchase.shop_id === user.shop_id
          ? { id: purchase.id, purchase_date: purchase.purchase_date, supplier_name: purchase.supplier?.name || null }
          : null,
      sale:
        sale && sale.shop_id === user.shop_id
          ? {
              id: sale.id,
              invoice_number: sale.invoice_number,
              created_at: sale.created_at,
              customer_name: sale.customer?.name || null,
              customer_phone: sale.customer?.phone || null,
            }
          : null,
    };
  });

  return { results };
}

// ---- Categories ----

export async function createCategory(formData: FormData) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'categories:manage')) {
    return { error: 'You do not have permission to manage categories.' };
  }

  const raw = {
    name: (formData.get('name') as string)?.trim(),
    description: (formData.get('description') as string)?.trim() || undefined,
  };

  const result = productCategorySchema.safeParse(raw);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const supabase = await createClient();

  const { data: category, error } = await supabase
    .from('product_categories')
    .insert({
      shop_id: user.shop_id,
      name: result.data.name,
      description: result.data.description || null,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      return { error: 'A category with this name already exists.' };
    }
    console.error('Create category error:', error);
    return { error: dbError(error, 'Failed to create category. Please try again.') };
  }

  revalidatePath('/products/categories');
  revalidatePath('/products');
  return { success: true, category };
}

export async function updateCategory(id: string, formData: FormData) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'categories:manage')) {
    return { error: 'You do not have permission to manage categories.' };
  }

  const raw = {
    name: (formData.get('name') as string)?.trim(),
    description: (formData.get('description') as string)?.trim() || undefined,
  };

  const result = productCategorySchema.safeParse(raw);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const supabase = await createClient();

  const { error } = await supabase
    .from('product_categories')
    .update({
      name: result.data.name,
      description: result.data.description || null,
    })
    .eq('id', id)
    .eq('shop_id', user.shop_id!);

  if (error) {
    if (error.code === '23505') {
      return { error: 'A category with this name already exists.' };
    }
    return { error: dbError(error, 'Failed to update category.') };
  }

  revalidatePath('/products/categories');
  revalidatePath('/products');
  return { success: true };
}

export async function deleteCategory(id: string) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'categories:manage')) {
    return { error: 'You do not have permission to manage categories.' };
  }

  const supabase = await createClient();

  // Safety check: verify no products are referencing this category
  const { count: productCount } = await supabase
    .from('products')
    .select('id', { count: 'exact', head: true })
    .eq('category_id', id)
    .eq('shop_id', user.shop_id!);

  if (productCount && productCount > 0) {
    return {
      error: `Cannot delete category: ${productCount} product(s) are currently assigned to it. Please reassign or delete the products first.`,
    };
  }

  const { error } = await supabase
    .from('product_categories')
    .delete()
    .eq('id', id)
    .eq('shop_id', user.shop_id!);

  if (error) {
    return { error: dbError(error, 'Failed to delete category.') };
  }

  revalidatePath('/products/categories');
  return { success: true };
}

// ---- Brands ----

export async function createBrand(formData: FormData) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'brands:manage')) {
    return { error: 'You do not have permission to manage brands.' };
  }

  const raw = { name: (formData.get('name') as string)?.trim() };

  const result = brandSchema.safeParse(raw);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const supabase = await createClient();

  const { data: brand, error } = await supabase
    .from('brands')
    .insert({
      shop_id: user.shop_id,
      name: result.data.name,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      return { error: 'A brand with this name already exists.' };
    }
    return { error: dbError(error, 'Failed to create brand.') };
  }

  revalidatePath('/products/brands');
  revalidatePath('/products');
  return { success: true, brand };
}

export async function updateBrand(id: string, formData: FormData) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'brands:manage')) {
    return { error: 'You do not have permission to manage brands.' };
  }

  const raw = { name: (formData.get('name') as string)?.trim() };

  const result = brandSchema.safeParse(raw);
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  const supabase = await createClient();

  const { error } = await supabase
    .from('brands')
    .update({ name: result.data.name })
    .eq('id', id)
    .eq('shop_id', user.shop_id!);

  if (error) {
    if (error.code === '23505') {
      return { error: 'A brand with this name already exists.' };
    }
    return { error: dbError(error, 'Failed to update brand.') };
  }

  revalidatePath('/products/brands');
  revalidatePath('/products');
  return { success: true };
}

export async function deleteBrand(id: string) {
  const user = await requireShopAccess();
  if (!hasPermission(user.role, 'brands:manage')) {
    return { error: 'You do not have permission to manage brands.' };
  }

  const supabase = await createClient();

  // Safety check: verify no products are referencing this brand
  const { count: productCount } = await supabase
    .from('products')
    .select('id', { count: 'exact', head: true })
    .eq('brand_id', id)
    .eq('shop_id', user.shop_id!);

  if (productCount && productCount > 0) {
    return {
      error: `Cannot delete brand: ${productCount} product(s) are currently assigned to it. Please reassign or delete the products first.`,
    };
  }

  const { error } = await supabase
    .from('brands')
    .delete()
    .eq('id', id)
    .eq('shop_id', user.shop_id!);

  if (error) {
    return { error: dbError(error, 'Failed to delete brand.') };
  }

  revalidatePath('/products/brands');
  return { success: true };
}
