import 'server-only';

/**
 * sale_items.unit_cost (SQL 029) keeps the cost at the moment of sale.
 * Until that SQL is run the column does not exist, so queries only ask for
 * it when it is there (checked once, re-checked every minute while missing).
 */
let known: boolean | null = null;
let checkedAt = 0;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function hasUnitCost(db: any): Promise<boolean> {
  if (known === true) return true;
  if (known === false && Date.now() - checkedAt < 60_000) return false;
  const { error } = await db.from('sale_items').select('unit_cost').limit(1);
  known = !error;
  checkedAt = Date.now();
  return known;
}

type CostSource = { unit_cost?: number | null; products?: unknown };

/** Cost of one piece: saved cost at sale time, else the product's current cost. */
export function itemUnitCost(item: CostSource | null | undefined): number {
  if (!item) return 0;
  if (typeof item.unit_cost === 'number' && item.unit_cost > 0) return item.unit_cost;
  const p = (Array.isArray(item.products) ? item.products[0] : item.products) as { purchase_price?: number | null } | null | undefined;
  return p?.purchase_price ?? 0;
}

/** Cost of one returned piece: the sold line's saved cost, else the product's cost. */
export function returnItemCost(r: { products?: unknown; sale_items?: unknown }): number {
  const line = (Array.isArray(r.sale_items) ? r.sale_items[0] : r.sale_items) as { unit_cost?: number | null } | null | undefined;
  return itemUnitCost({ unit_cost: line?.unit_cost ?? null, products: r.products });
}
