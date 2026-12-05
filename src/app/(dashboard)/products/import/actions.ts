'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { normalizePhone, validateImeiString } from '@/lib/validations';

export interface ProductImportRow {
  row: number; // spreadsheet row number, for error messages
  name: string;
  type?: string; // "phone" | "accessory"
  brand?: string;
  category?: string;
  model?: string;
  storage?: string;
  ram?: string;
  color?: string;
  pta?: string;
  condition?: string;
  warranty?: string;
  sale_price?: string;
  cost_price?: string;
  quantity?: string;
  imei?: string;
}

const MAX_ROWS = 3000;
const num = (v?: string) => {
  const n = Number(String(v ?? '').replace(/[, ]|rs\.?/gi, ''));
  return Number.isFinite(n) ? n : NaN;
};
const ptaOf = (v?: string) => {
  const t = (v || '').toLowerCase().replace(/[^a-z]/g, '');
  return t === 'pta' ? 'pta' : t === 'nonpta' ? 'non_pta' : t === 'jv' ? 'jv' : null;
};
const condOf = (v?: string) => {
  const t = (v || '').toLowerCase();
  return t.startsWith('used') ? 'used' : t.startsWith('ref') ? 'refurbished' : t ? 'new' : null;
};

/**
 * Import stock from Excel. One row per product, or one row per phone (same name
 * on many rows) with an IMEI each. Existing products (same name) get the new
 * stock/IMEIs added; missing brands and categories are created.
 */
export async function importProducts(rows: ProductImportRow[]) {
  const user = await requireRole(['shop_owner', 'manager']);
  const shopId = user.shop_id!;
  if (!Array.isArray(rows) || rows.length === 0) return { error: 'The file has no rows.' };
  if (rows.length > MAX_ROWS) return { error: `Too many rows (max ${MAX_ROWS}). Split the file.` };
  const supabase = await createClient();
  const problems: { row: number; reason: string }[] = [];

  // ---- validate and group by product name ----
  type Group = { key: string; first: ProductImportRow; isPhone: boolean; qty: number; imeis: { imei: string; row: number }[] };
  const groups = new Map<string, Group>();
  const seenImei = new Set<string>();
  for (const r of rows) {
    const name = (r.name || '').trim().slice(0, 200);
    if (!name) { problems.push({ row: r.row, reason: 'Name is empty' }); continue; }
    const imeis = String(r.imei || '').split(/[\s,;/]+/).map((x) => x.replace(/\D/g, '')).filter(Boolean);
    const isPhone = imeis.length > 0 || /phone|imei|mobile/i.test(r.type || '');
    const key = name.toLowerCase();
    const g = groups.get(key) || { key, first: { ...r, name }, isPhone, qty: 0, imeis: [] };
    if (isPhone) g.isPhone = true;
    for (const imei of imeis) {
      if (!validateImeiString(imei).isValidFormat) { problems.push({ row: r.row, reason: `IMEI ${imei} is not 15 digits` }); continue; }
      if (seenImei.has(imei)) { problems.push({ row: r.row, reason: `IMEI ${imei} appears twice in the file` }); continue; }
      seenImei.add(imei);
      g.imeis.push({ imei, row: r.row });
    }
    if (!isPhone) {
      const q = num(r.quantity);
      if (r.quantity && (Number.isNaN(q) || q < 0)) problems.push({ row: r.row, reason: 'Quantity is not a number' });
      else g.qty += Math.floor(q || 0);
    }
    groups.set(key, g);
  }

  // ---- existing data in a few queries ----
  const [{ data: existing }, { data: brands }, { data: cats }, { data: takenImeis }] = await Promise.all([
    supabase.from('products').select('id, name, is_imei_tracked').eq('shop_id', shopId).eq('is_active', true),
    supabase.from('brands').select('id, name').eq('shop_id', shopId),
    supabase.from('product_categories').select('id, name').eq('shop_id', shopId),
    seenImei.size
      ? supabase.from('imei_records').select('imei_number').eq('shop_id', shopId).in('imei_number', [...seenImei])
      : Promise.resolve({ data: [] as { imei_number: string }[] }),
  ]);
  const byName = new Map((existing || []).map((p) => [p.name.toLowerCase(), p]));
  const brandId = new Map((brands || []).map((b) => [b.name.toLowerCase(), b.id]));
  const catId = new Map((cats || []).map((c) => [c.name.toLowerCase(), c.id]));
  const taken = new Set((takenImeis || []).map((x) => x.imei_number));

  async function lookup(kind: 'brands' | 'product_categories', map: Map<string, string>, raw?: string) {
    const n = (raw || '').trim().slice(0, 100);
    if (!n) return null;
    const hit = map.get(n.toLowerCase());
    if (hit) return hit;
    const { data } = await supabase.from(kind).insert({ shop_id: shopId, name: n }).select('id').single();
    if (data?.id) map.set(n.toLowerCase(), data.id);
    return data?.id ?? null;
  }

  let created = 0;
  let updated = 0;
  let imeiAdded = 0;
  for (const g of groups.values()) {
    const r = g.first;
    const freshImeis = g.imeis.filter((x) => {
      if (taken.has(x.imei)) { problems.push({ row: x.row, reason: `IMEI ${x.imei} is already in your stock` }); return false; }
      return true;
    });
    let product = byName.get(g.key);
    if (!product && g.isPhone && freshImeis.length === 0) {
      // Never create an empty phone because all its IMEIs were wrong
      if (!g.imeis.length) problems.push({ row: r.row, reason: `No valid IMEI for "${r.name}"` });
      continue;
    }
    if (product && product.is_imei_tracked !== g.isPhone) {
      problems.push({ row: r.row, reason: `"${r.name}" already exists as ${product.is_imei_tracked ? 'a phone' : 'an accessory'}` });
      continue;
    }
    if (!product) {
      const sale = num(r.sale_price);
      if (Number.isNaN(sale) || sale <= 0) { problems.push({ row: r.row, reason: `Sale price missing for "${r.name}"` }); continue; }
      const cost = num(r.cost_price);
      const base = {
        shop_id: shopId,
        name: r.name,
        brand_id: await lookup('brands', brandId, r.brand),
        category_id: await lookup('product_categories', catId, r.category),
        model: (r.model || '').slice(0, 100) || null,
        is_imei_tracked: g.isPhone,
        sale_price: Math.round(sale * 100),
        purchase_price: Number.isNaN(cost) ? 0 : Math.round(Math.max(0, cost) * 100),
        stock_quantity: 0,
        low_stock_threshold: g.isPhone ? 2 : 5,
        is_active: true,
      };
      const details = {
        storage: (r.storage || '').slice(0, 20) || null,
        ram: (r.ram || '').slice(0, 20) || null,
        color: (r.color || '').slice(0, 40) || null,
        pta_status: ptaOf(r.pta),
        condition: condOf(r.condition),
        warranty: (r.warranty || '').slice(0, 60) || null,
      };
      let { data, error } = await supabase.from('products').insert({ ...base, ...details }).select('id, name, is_imei_tracked').single();
      if (error && /storage|ram|color|pta_status|condition|warranty/.test(error.message)) {
        ({ data, error } = await supabase.from('products').insert(base).select('id, name, is_imei_tracked').single());
      }
      if (error || !data) { problems.push({ row: r.row, reason: `Could not add "${r.name}"` }); continue; }
      product = data;
      byName.set(g.key, data);
      created++;
    } else {
      updated++;
    }

    let addQty = 0;
    if (g.isPhone && freshImeis.length) {
      const { error } = await supabase
        .from('imei_records')
        .insert(freshImeis.map((x) => ({ shop_id: shopId, product_id: product!.id, imei_number: x.imei, status: 'in_stock' })));
      if (error) { problems.push({ row: r.row, reason: `IMEIs for "${r.name}" were not saved` }); continue; }
      freshImeis.forEach((x) => taken.add(x.imei));
      addQty = freshImeis.length;
      imeiAdded += freshImeis.length;
    } else if (!g.isPhone) {
      addQty = g.qty;
    }
    if (addQty > 0) {
      await supabase.rpc('increment_product_stock', { p_shop_id: shopId, p_product_id: product.id, p_quantity: addQty });
    }
  }

  await supabase.from('audit_logs').insert({
    shop_id: shopId, user_id: user.id, action: 'products_import', entity_type: 'product', entity_id: null,
    metadata: { rows: rows.length, created, updated, imeis: imeiAdded, problems: problems.length },
  });
  revalidatePath('/products');
  return { success: true, created, updated, imeis: imeiAdded, problems: problems.slice(0, 200), problemCount: problems.length };
}

/** Import customers: name + phone (+ address). Existing phone numbers are skipped. */
export async function importCustomers(rows: { row: number; name: string; phone: string; address?: string }[]) {
  const user = await requireRole(['shop_owner', 'manager']);
  const shopId = user.shop_id!;
  if (!rows?.length) return { error: 'The file has no rows.' };
  if (rows.length > MAX_ROWS) return { error: `Too many rows (max ${MAX_ROWS}).` };
  const supabase = await createClient();
  const problems: { row: number; reason: string }[] = [];
  const { data: existing } = await supabase.from('customers').select('phone').eq('shop_id', shopId);
  const have = new Set((existing || []).map((c) => c.phone));
  const add: { shop_id: string; name: string; phone: string; address: string | null }[] = [];
  for (const r of rows) {
    const name = (r.name || '').trim().slice(0, 100);
    const phone = normalizePhone(String(r.phone || ''));
    if (!name) { problems.push({ row: r.row, reason: 'Name is empty' }); continue; }
    if (!/^\d{10,12}$/.test(phone)) { problems.push({ row: r.row, reason: `Phone "${r.phone}" is not valid` }); continue; }
    if (have.has(phone)) { problems.push({ row: r.row, reason: `${phone} is already a customer` }); continue; }
    have.add(phone);
    add.push({ shop_id: shopId, name, phone, address: (r.address || '').slice(0, 255) || null });
  }
  for (let i = 0; i < add.length; i += 500) {
    const { error } = await supabase.from('customers').insert(add.slice(i, i + 500));
    if (error) return { error: 'Could not save customers: ' + error.message };
  }
  revalidatePath('/customers');
  return { success: true, added: add.length, problems: problems.slice(0, 200), problemCount: problems.length };
}
