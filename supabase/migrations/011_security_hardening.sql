-- ============================================================
-- Migration: 011_security_hardening.sql
-- ShopFlow: close privilege-escalation and cross-tenant holes.
--
-- Supabase exposes every public function and table to the browser via
-- PostgREST using the public anon key, so the database itself must enforce
-- tenancy and role rules. This migration:
--   1. Makes tenant/role helper lookups deterministic.
--   2. Replaces SECURITY DEFINER RPCs that trusted a caller-supplied shop_id
--      with versions that derive the shop and role from auth.uid().
--   3. Moves POS checkout, sale cancellation and udhaar entries into atomic,
--      row-locked RPCs (fixes partial writes and balance races).
--   4. Stops shop owners from minting super_admin / owner memberships.
--   5. Locks profile email/id and privileged shop columns.
--   6. Adds role-aware RESTRICTIVE RLS policies so cashiers cannot bypass the
--      app's permission checks with direct API calls.
--   7. Revokes EXECUTE from anon/PUBLIC and from internal-only functions.
-- Safe to re-run.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Deterministic tenant helpers
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION get_user_shop_id()
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT shop_id FROM shop_users
  WHERE user_id = auth.uid() AND is_active = TRUE
  ORDER BY created_at, id
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION get_user_role()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT role FROM shop_users
  WHERE user_id = auth.uid() AND is_active = TRUE
  ORDER BY created_at, id
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM shop_users
    WHERE user_id = auth.uid() AND role = 'super_admin' AND is_active = TRUE
  );
$$;

-- Returns the caller's shop_id after checking role membership and shop status.
-- Internal helper for the RPCs below (not callable from the API).
CREATE OR REPLACE FUNCTION require_shop_role(p_roles TEXT[])
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_shop_id UUID;
  v_role TEXT;
  v_status TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT su.shop_id, su.role, s.status
  INTO v_shop_id, v_role, v_status
  FROM shop_users su
  JOIN shops s ON s.id = su.shop_id
  WHERE su.user_id = auth.uid() AND su.is_active = TRUE
  ORDER BY su.created_at, su.id
  LIMIT 1;

  IF v_shop_id IS NULL THEN
    RAISE EXCEPTION 'Your account is not assigned to a shop' USING ERRCODE = '42501';
  END IF;
  IF v_status <> 'active' THEN
    RAISE EXCEPTION 'Your shop is not active' USING ERRCODE = '42501';
  END IF;
  IF NOT (v_role = ANY (p_roles)) THEN
    RAISE EXCEPTION 'You do not have permission to perform this action' USING ERRCODE = '42501';
  END IF;

  RETURN v_shop_id;
END;
$$;

-- ------------------------------------------------------------
-- 2. Invoice numbering (per-shop sequential, uses shop_settings prefix)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION generate_invoice_number(p_shop_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prefix TEXT;
  v_next INTEGER;
BEGIN
  INSERT INTO shop_settings (shop_id) VALUES (p_shop_id)
  ON CONFLICT (shop_id) DO NOTHING;

  SELECT invoice_prefix, next_invoice_number
  INTO v_prefix, v_next
  FROM shop_settings
  WHERE shop_id = p_shop_id
  FOR UPDATE;

  UPDATE shop_settings
  SET next_invoice_number = v_next + 1, updated_at = NOW()
  WHERE shop_id = p_shop_id;

  RETURN COALESCE(NULLIF(v_prefix, ''), 'INV') || '-' || LPAD(v_next::TEXT, 5, '0');
END;
$$;

-- ------------------------------------------------------------
-- 3a. Atomic POS checkout. Shop and cashier come from auth.uid(), never
--     from the caller. Amounts are in paisas.
-- ------------------------------------------------------------
DROP FUNCTION IF EXISTS process_sale(UUID, UUID, UUID, JSONB, BIGINT, TEXT, BIGINT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION process_sale(
  p_customer_id UUID DEFAULT NULL,
  p_items JSONB DEFAULT '[]'::JSONB,
  p_discount BIGINT DEFAULT 0,
  p_payment_method TEXT DEFAULT 'cash',
  p_amount_paid BIGINT DEFAULT 0,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shop_id UUID;
  v_user_id UUID := auth.uid();
  v_role TEXT;
  v_sale_id UUID;
  v_invoice_number TEXT;
  v_subtotal BIGINT := 0;
  v_total BIGINT;
  v_paid BIGINT;
  v_due BIGINT;
  v_item JSONB;
  v_qty INT;
  v_price BIGINT;
  v_product_id UUID;
  v_imei_id UUID;
  v_product RECORD;
  v_imei RECORD;
  v_item_id UUID;
  v_existing RECORD;
  v_prev_balance BIGINT;
  v_imei_ids UUID[] := '{}';
BEGIN
  v_shop_id := require_shop_role(ARRAY['shop_owner', 'manager', 'cashier']);
  v_role := get_user_role();

  -- Idempotency (fast path; the unique index below is the real guard)
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id, invoice_number INTO v_existing
    FROM sales WHERE shop_id = v_shop_id AND idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN jsonb_build_object('success', true, 'sale_id', v_existing.id,
        'invoice_number', v_existing.invoice_number, 'is_duplicate', true);
    END IF;
  END IF;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Sale must contain at least one item';
  END IF;
  IF jsonb_array_length(p_items) > 200 THEN
    RAISE EXCEPTION 'Too many items in a single sale';
  END IF;

  IF p_customer_id IS NOT NULL THEN
    PERFORM 1 FROM customers
    WHERE id = p_customer_id AND shop_id = v_shop_id AND is_active = TRUE
    FOR UPDATE; -- serialises udhaar balance updates for this customer
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Customer not found, inactive, or belongs to another shop';
    END IF;
  END IF;

  -- Validate items
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::INT;
    v_price := (v_item->>'unit_price')::BIGINT;
    v_product_id := (v_item->>'product_id')::UUID;
    v_imei_id := NULLIF(v_item->>'imei_record_id', '')::UUID;

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be greater than zero';
    END IF;
    IF v_price IS NULL OR v_price <= 0 THEN
      RAISE EXCEPTION 'Product unit price must be greater than zero';
    END IF;

    SELECT id, name, is_active, sale_price INTO v_product
    FROM products WHERE id = v_product_id AND shop_id = v_shop_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'One or more selected products do not belong to this shop';
    END IF;
    IF NOT v_product.is_active THEN
      RAISE EXCEPTION 'Product "%" is archived/inactive and cannot be sold', v_product.name;
    END IF;
    IF v_role = 'cashier' AND v_price < v_product.sale_price THEN
      RAISE EXCEPTION 'Only a shop owner or manager can sell "%" below its listed price', v_product.name;
    END IF;

    IF v_imei_id IS NOT NULL THEN
      IF v_imei_id = ANY (v_imei_ids) THEN
        RAISE EXCEPTION 'Duplicate IMEI selected in the sale order items';
      END IF;
      v_imei_ids := v_imei_ids || v_imei_id;

      SELECT id, status, product_id INTO v_imei
      FROM imei_records WHERE id = v_imei_id AND shop_id = v_shop_id
      FOR UPDATE;
      IF NOT FOUND OR v_imei.status <> 'in_stock' OR v_imei.product_id <> v_product_id THEN
        RAISE EXCEPTION 'Selected IMEI for "%" is invalid, already sold, or unavailable', v_product.name;
      END IF;
    END IF;

    v_subtotal := v_subtotal + v_qty * v_price;
  END LOOP;

  -- Stock check summed per product (the same product may appear on several lines)
  FOR v_product IN
    SELECT p.name, p.stock_quantity, x.qty
    FROM (
      SELECT (e->>'product_id')::UUID AS pid, SUM((e->>'quantity')::INT) AS qty
      FROM jsonb_array_elements(p_items) e GROUP BY 1
    ) x
    JOIN products p ON p.id = x.pid AND p.shop_id = v_shop_id
    WHERE p.stock_quantity < x.qty
  LOOP
    RAISE EXCEPTION 'Insufficient stock for "%". Available: %, requested: %',
      v_product.name, v_product.stock_quantity, v_product.qty;
  END LOOP;

  IF p_discount < 0 THEN RAISE EXCEPTION 'Discount amount cannot be negative'; END IF;
  IF p_discount > v_subtotal THEN RAISE EXCEPTION 'Discount cannot exceed the order subtotal amount'; END IF;
  IF p_amount_paid < 0 THEN RAISE EXCEPTION 'Payment amount cannot be negative'; END IF;

  v_total := v_subtotal - p_discount;
  -- Cash tendered above the total is change, never revenue.
  v_paid := LEAST(p_amount_paid, v_total);
  v_due := v_total - v_paid;

  IF v_due > 0 AND p_customer_id IS NULL THEN
    RAISE EXCEPTION 'Customer must be selected if payment is not made in full (Udhaar sale)';
  END IF;

  v_invoice_number := generate_invoice_number(v_shop_id);

  BEGIN
    INSERT INTO sales (shop_id, customer_id, invoice_number, subtotal, discount, total_amount,
      amount_paid, amount_due, payment_method, status, notes, created_by, idempotency_key)
    VALUES (v_shop_id, p_customer_id, v_invoice_number, v_subtotal, p_discount, v_total,
      v_paid, v_due, p_payment_method, 'completed', p_notes, v_user_id, p_idempotency_key)
    RETURNING id INTO v_sale_id;
  EXCEPTION WHEN unique_violation THEN
    IF p_idempotency_key IS NOT NULL THEN
      SELECT id, invoice_number INTO v_existing
      FROM sales WHERE shop_id = v_shop_id AND idempotency_key = p_idempotency_key;
      IF FOUND THEN
        RETURN jsonb_build_object('success', true, 'sale_id', v_existing.id,
          'invoice_number', v_existing.invoice_number, 'is_duplicate', true);
      END IF;
    END IF;
    RAISE;
  END;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := (v_item->>'quantity')::INT;
    v_price := (v_item->>'unit_price')::BIGINT;
    v_product_id := (v_item->>'product_id')::UUID;
    v_imei_id := NULLIF(v_item->>'imei_record_id', '')::UUID;

    UPDATE products
    SET stock_quantity = stock_quantity - v_qty, updated_at = NOW()
    WHERE id = v_product_id AND shop_id = v_shop_id AND stock_quantity >= v_qty
    RETURNING name INTO v_product;
    IF NOT FOUND THEN
      SELECT name, stock_quantity INTO v_product FROM products WHERE id = v_product_id;
      RAISE EXCEPTION 'Insufficient stock for "%". Available: %', v_product.name, v_product.stock_quantity;
    END IF;

    INSERT INTO sale_items (sale_id, product_id, imei_record_id, quantity, unit_price, total_price)
    VALUES (v_sale_id, v_product_id, v_imei_id, v_qty, v_price, v_qty * v_price)
    RETURNING id INTO v_item_id;

    IF v_imei_id IS NOT NULL THEN
      UPDATE imei_records
      SET status = 'sold', sale_item_id = v_item_id, updated_at = NOW()
      WHERE id = v_imei_id AND shop_id = v_shop_id;
    END IF;
  END LOOP;

  IF v_paid > 0 THEN
    INSERT INTO payments (shop_id, sale_id, customer_id, amount, payment_method, payment_type,
      reference, notes, created_by)
    VALUES (v_shop_id, v_sale_id, p_customer_id, v_paid, p_payment_method, 'sale_payment',
      v_invoice_number, 'POS payment for invoice ' || v_invoice_number, v_user_id);
  END IF;

  IF v_due > 0 THEN
    SELECT balance_after INTO v_prev_balance
    FROM udhaar_ledger
    WHERE shop_id = v_shop_id AND customer_id = p_customer_id
    ORDER BY created_at DESC, id DESC LIMIT 1;

    INSERT INTO udhaar_ledger (shop_id, customer_id, sale_id, type, amount, balance_after, description, created_at)
    VALUES (v_shop_id, p_customer_id, v_sale_id, 'credit', v_due, COALESCE(v_prev_balance, 0) + v_due,
      'Remaining balance for Invoice ' || v_invoice_number, clock_timestamp());
  END IF;

  INSERT INTO audit_logs (shop_id, user_id, action, entity_type, entity_id, metadata)
  VALUES (v_shop_id, v_user_id, 'sale_create', 'sale', v_sale_id, jsonb_build_object(
    'invoice_number', v_invoice_number, 'total_amount', v_total, 'amount_paid', v_paid,
    'amount_due', v_due, 'items_count', jsonb_array_length(p_items),
    'customer_id', p_customer_id, 'idempotency_key', p_idempotency_key));

  RETURN jsonb_build_object('success', true, 'sale_id', v_sale_id, 'invoice_number', v_invoice_number);
END;
$$;

-- ------------------------------------------------------------
-- 3b. Atomic sale cancellation (owner/manager). Row lock makes a double
--     cancel impossible, so stock is never restored twice.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION cancel_sale(p_sale_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shop_id UUID;
  v_sale RECORD;
  v_item RECORD;
  v_prev_balance BIGINT;
  v_reversal BIGINT := 0;
  v_items INT := 0;
BEGIN
  v_shop_id := require_shop_role(ARRAY['shop_owner', 'manager']);

  SELECT id, status, customer_id, amount_due, invoice_number INTO v_sale
  FROM sales WHERE id = p_sale_id AND shop_id = v_shop_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale record not found';
  END IF;
  IF v_sale.status = 'cancelled' THEN
    RAISE EXCEPTION 'This sale has already been cancelled';
  END IF;

  FOR v_item IN SELECT product_id, imei_record_id, quantity FROM sale_items WHERE sale_id = p_sale_id LOOP
    v_items := v_items + 1;
    UPDATE products SET stock_quantity = stock_quantity + v_item.quantity, updated_at = NOW()
    WHERE id = v_item.product_id AND shop_id = v_shop_id;
    IF v_item.imei_record_id IS NOT NULL THEN
      UPDATE imei_records SET status = 'in_stock', sale_item_id = NULL, updated_at = NOW()
      WHERE id = v_item.imei_record_id AND shop_id = v_shop_id;
    END IF;
  END LOOP;

  IF v_sale.amount_due > 0 AND v_sale.customer_id IS NOT NULL THEN
    PERFORM 1 FROM customers WHERE id = v_sale.customer_id FOR UPDATE;
    SELECT balance_after INTO v_prev_balance
    FROM udhaar_ledger
    WHERE shop_id = v_shop_id AND customer_id = v_sale.customer_id
    ORDER BY created_at DESC, id DESC LIMIT 1;

    v_reversal := LEAST(v_sale.amount_due, COALESCE(v_prev_balance, 0));
    IF v_reversal > 0 THEN
      INSERT INTO udhaar_ledger (shop_id, customer_id, sale_id, type, amount, balance_after, description, created_at)
      VALUES (v_shop_id, v_sale.customer_id, v_sale.id, 'debit', v_reversal,
        COALESCE(v_prev_balance, 0) - v_reversal,
        'Reversal of Invoice ' || v_sale.invoice_number || ' (Cancelled)', clock_timestamp());
    END IF;
  END IF;

  UPDATE payments
  SET notes = '[SALE CANCELLED - VOID] for invoice ' || v_sale.invoice_number
  WHERE sale_id = v_sale.id AND shop_id = v_shop_id;

  UPDATE sales SET status = 'cancelled' WHERE id = v_sale.id;

  INSERT INTO audit_logs (shop_id, user_id, action, entity_type, entity_id, metadata)
  VALUES (v_shop_id, auth.uid(), 'sale_cancel', 'sale', v_sale.id, jsonb_build_object(
    'invoice_number', v_sale.invoice_number, 'reverted_items', v_items,
    'customer_id', v_sale.customer_id, 'amount_due_reverted', v_reversal));

  RETURN jsonb_build_object('success', true);
END;
$$;

-- ------------------------------------------------------------
-- 3c. Atomic udhaar entries (customer row lock prevents balance races)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION record_udhaar_payment(
  p_customer_id UUID,
  p_amount BIGINT,
  p_payment_method TEXT DEFAULT 'cash',
  p_reference TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shop_id UUID;
  v_customer RECORD;
  v_balance BIGINT;
  v_payment_id UUID;
  v_ledger_id UUID;
BEGIN
  v_shop_id := require_shop_role(ARRAY['shop_owner', 'manager', 'cashier']);

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  SELECT id, name INTO v_customer FROM customers
  WHERE id = p_customer_id AND shop_id = v_shop_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found or does not belong to this shop';
  END IF;

  SELECT balance_after INTO v_balance FROM udhaar_ledger
  WHERE shop_id = v_shop_id AND customer_id = p_customer_id
  ORDER BY created_at DESC, id DESC LIMIT 1;
  v_balance := COALESCE(v_balance, 0);

  IF v_balance <= 0 THEN
    RAISE EXCEPTION 'Customer "%" has no outstanding Udhaar balance to settle', v_customer.name;
  END IF;
  IF p_amount > v_balance THEN
    RAISE EXCEPTION 'Payment amount (Rs. %) cannot exceed the outstanding balance of Rs. %',
      to_char(p_amount / 100.0, 'FM999,999,999,990.##'), to_char(v_balance / 100.0, 'FM999,999,999,990.##');
  END IF;

  INSERT INTO payments (shop_id, customer_id, amount, payment_method, payment_type, reference, notes, created_by)
  VALUES (v_shop_id, p_customer_id, p_amount, p_payment_method, 'udhaar_payment', p_reference, p_notes, auth.uid())
  RETURNING id INTO v_payment_id;

  INSERT INTO udhaar_ledger (shop_id, customer_id, payment_id, type, amount, balance_after, description, created_at)
  VALUES (v_shop_id, p_customer_id, v_payment_id, 'debit', p_amount, v_balance - p_amount,
    COALESCE(NULLIF(p_notes, ''), 'Udhaar recovery via ' || p_payment_method), clock_timestamp())
  RETURNING id INTO v_ledger_id;

  INSERT INTO audit_logs (shop_id, user_id, action, entity_type, entity_id, metadata)
  VALUES (v_shop_id, auth.uid(), 'udhaar_payment', 'payment', v_payment_id, jsonb_build_object(
    'customer_id', p_customer_id, 'customer_name', v_customer.name, 'amount', p_amount,
    'previous_balance', v_balance, 'balance_after', v_balance - p_amount,
    'payment_method', p_payment_method, 'ledger_id', v_ledger_id));

  RETURN jsonb_build_object('success', true, 'payment_id', v_payment_id,
    'previous_balance', v_balance, 'balance_after', v_balance - p_amount);
END;
$$;

CREATE OR REPLACE FUNCTION add_udhaar_credit(
  p_customer_id UUID,
  p_amount BIGINT,
  p_description TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shop_id UUID;
  v_customer RECORD;
  v_balance BIGINT;
  v_ledger_id UUID;
BEGIN
  v_shop_id := require_shop_role(ARRAY['shop_owner', 'manager', 'cashier']);

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero';
  END IF;
  IF COALESCE(btrim(p_description), '') = '' THEN
    RAISE EXCEPTION 'Description is required';
  END IF;

  SELECT id, name INTO v_customer FROM customers
  WHERE id = p_customer_id AND shop_id = v_shop_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer not found or does not belong to this shop';
  END IF;

  SELECT balance_after INTO v_balance FROM udhaar_ledger
  WHERE shop_id = v_shop_id AND customer_id = p_customer_id
  ORDER BY created_at DESC, id DESC LIMIT 1;
  v_balance := COALESCE(v_balance, 0);

  INSERT INTO udhaar_ledger (shop_id, customer_id, type, amount, balance_after, description, created_at)
  VALUES (v_shop_id, p_customer_id, 'credit', p_amount, v_balance + p_amount, p_description, clock_timestamp())
  RETURNING id INTO v_ledger_id;

  INSERT INTO audit_logs (shop_id, user_id, action, entity_type, entity_id, metadata)
  VALUES (v_shop_id, auth.uid(), 'udhaar_credit_add', 'udhaar_ledger', v_ledger_id, jsonb_build_object(
    'customer_id', p_customer_id, 'customer_name', v_customer.name, 'amount', p_amount,
    'previous_balance', v_balance, 'balance_after', v_balance + p_amount, 'description', p_description));

  RETURN jsonb_build_object('success', true, 'ledger_id', v_ledger_id, 'balance_after', v_balance + p_amount);
END;
$$;

-- ------------------------------------------------------------
-- 3d. Staff lookup by email for shop owners (profiles RLS hides non-members)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION find_profile_id_by_email(p_email TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
BEGIN
  IF NOT is_super_admin() THEN
    PERFORM require_shop_role(ARRAY['shop_owner']);
  END IF;
  RETURN (SELECT id FROM profiles WHERE lower(email) = lower(btrim(p_email)) LIMIT 1);
END;
$$;

-- ------------------------------------------------------------
-- 3e. Monthly billing: super admin only
-- ------------------------------------------------------------
DROP FUNCTION IF EXISTS generate_monthly_shop_invoices(VARCHAR, VARCHAR, DATE);

CREATE OR REPLACE FUNCTION generate_monthly_shop_subscriptions(p_month VARCHAR(7), p_month_name VARCHAR(50), p_due_date DATE)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inserted_count INTEGER;
  v_amount INTEGER;
BEGIN
  IF NOT is_super_admin() THEN
    RAISE EXCEPTION 'Only a super admin can generate monthly bills' USING ERRCODE = '42501';
  END IF;

  SELECT price INTO v_amount FROM plans WHERE id = '55555555-5555-5555-5555-555555555555';

  INSERT INTO shop_subscriptions (shop_id, billing_month, month_name, amount, due_date, status)
  SELECT id, p_month, p_month_name, COALESCE(v_amount, 800000), p_due_date, 'unpaid'
  FROM shops WHERE status = 'active'
  ON CONFLICT (shop_id, billing_month) DO NOTHING;

  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count;
END;
$$;

-- ------------------------------------------------------------
-- 3f. New shops get settings + default expense categories automatically
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION handle_new_shop()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO shop_settings (shop_id, receipt_header) VALUES (NEW.id, NEW.name)
  ON CONFLICT (shop_id) DO NOTHING;
  PERFORM seed_default_expense_categories(NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_shop_created ON shops;
CREATE TRIGGER on_shop_created AFTER INSERT ON shops
  FOR EACH ROW EXECUTE FUNCTION handle_new_shop();

DROP POLICY IF EXISTS "Super admins can manage shop settings" ON shop_settings;
CREATE POLICY "Super admins can manage shop settings" ON shop_settings
  FOR ALL USING (is_super_admin()) WITH CHECK (is_super_admin());

-- ------------------------------------------------------------
-- 4. Shop membership: owners may only manage manager/cashier rows of
--    other users in their own shop. One active membership per user.
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "Shop owners can manage their shop users" ON shop_users;
DROP POLICY IF EXISTS "Shop owners can add staff" ON shop_users;
DROP POLICY IF EXISTS "Shop owners can update staff" ON shop_users;
DROP POLICY IF EXISTS "Shop owners can remove staff" ON shop_users;

CREATE POLICY "Shop owners can add staff" ON shop_users
  FOR INSERT WITH CHECK (
    shop_id = get_user_shop_id() AND get_user_role() = 'shop_owner'
    AND role IN ('manager', 'cashier') AND user_id <> auth.uid()
  );

CREATE POLICY "Shop owners can update staff" ON shop_users
  FOR UPDATE
  USING (
    shop_id = get_user_shop_id() AND get_user_role() = 'shop_owner'
    AND role IN ('manager', 'cashier') AND user_id <> auth.uid()
  )
  WITH CHECK (
    shop_id = get_user_shop_id() AND get_user_role() = 'shop_owner'
    AND role IN ('manager', 'cashier') AND user_id <> auth.uid()
  );

CREATE POLICY "Shop owners can remove staff" ON shop_users
  FOR DELETE USING (
    shop_id = get_user_shop_id() AND get_user_role() = 'shop_owner'
    AND role IN ('manager', 'cashier') AND user_id <> auth.uid()
  );

CREATE OR REPLACE FUNCTION enforce_single_active_membership()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_active AND EXISTS (
    SELECT 1 FROM shop_users
    WHERE user_id = NEW.user_id AND is_active AND id <> NEW.id
  ) THEN
    RAISE EXCEPTION 'This user already belongs to another shop' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_single_active_membership ON shop_users;
CREATE TRIGGER enforce_single_active_membership BEFORE INSERT OR UPDATE OF user_id, is_active ON shop_users
  FOR EACH ROW EXECUTE FUNCTION enforce_single_active_membership();

-- ------------------------------------------------------------
-- 5. Column guards for profiles and shops (API callers only)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION guard_profile_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') AND NOT is_super_admin() THEN
    IF (to_jsonb(NEW) - ARRAY['full_name', 'phone', 'avatar_url', 'updated_at'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['full_name', 'phone', 'avatar_url', 'updated_at']) THEN
      RAISE EXCEPTION 'Only name, phone and avatar can be changed on a profile' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_profile_columns ON profiles;
CREATE TRIGGER guard_profile_columns BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION guard_profile_columns();

-- Keep profiles.email in sync when the auth email really changes
CREATE OR REPLACE FUNCTION handle_user_email_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    UPDATE public.profiles SET email = NEW.email WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_email_changed ON auth.users;
CREATE TRIGGER on_auth_user_email_changed AFTER UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_user_email_change();

-- Shop owners can edit their shop's contact details, never status/plan/billing
DROP POLICY IF EXISTS "Shop owners can update their shop profile" ON shops;
CREATE POLICY "Shop owners can update their shop profile" ON shops
  FOR UPDATE
  USING (id = get_user_shop_id() AND get_user_role() = 'shop_owner')
  WITH CHECK (id = get_user_shop_id() AND get_user_role() = 'shop_owner');

CREATE OR REPLACE FUNCTION guard_shop_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_editable TEXT[] := ARRAY['name', 'city', 'address', 'phone', 'email', 'logo_url', 'updated_at'];
BEGIN
  IF current_user IN ('authenticated', 'anon') AND NOT is_super_admin() THEN
    IF (to_jsonb(NEW) - v_editable) IS DISTINCT FROM (to_jsonb(OLD) - v_editable) THEN
      RAISE EXCEPTION 'Only shop contact details can be changed' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_shop_columns ON shops;
CREATE TRIGGER guard_shop_columns BEFORE UPDATE ON shops
  FOR EACH ROW EXECUTE FUNCTION guard_shop_columns();

-- ------------------------------------------------------------
-- 6. Role-aware RESTRICTIVE policies (combine with the tenant policies)
-- ------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  owner_manager CONSTANT TEXT := $c$get_user_role() IN ('shop_owner', 'manager')$c$;
BEGIN
  -- Catalogue, purchasing, expenses and financial records: owner/manager writes only.
  -- Cashier sales/udhaar go through the SECURITY DEFINER RPCs above.
  FOREACH t IN ARRAY ARRAY[
    'product_categories', 'brands', 'products', 'imei_records', 'suppliers',
    'purchases', 'purchase_items', 'expense_categories', 'expenses',
    'sales', 'sale_items', 'payments', 'udhaar_ledger'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Role guard insert" ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Role guard update" ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Role guard delete" ON %I', t);
    EXECUTE format('CREATE POLICY "Role guard insert" ON %I AS RESTRICTIVE FOR INSERT WITH CHECK (%s)', t, owner_manager);
    EXECUTE format('CREATE POLICY "Role guard update" ON %I AS RESTRICTIVE FOR UPDATE USING (%s) WITH CHECK (%s)', t, owner_manager, owner_manager);
    EXECUTE format('CREATE POLICY "Role guard delete" ON %I AS RESTRICTIVE FOR DELETE USING (%s)', t, owner_manager);
  END LOOP;

  -- Deletions the app reserves for the shop owner. (purchases is left at
  -- owner/manager: createPurchase deletes its own header to roll back.)
  DROP POLICY IF EXISTS "Owner-only delete" ON purchases;
  FOREACH t IN ARRAY ARRAY['products', 'customers'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Owner-only delete" ON %I', t);
    EXECUTE format($p$CREATE POLICY "Owner-only delete" ON %I AS RESTRICTIVE FOR DELETE USING (get_user_role() = 'shop_owner')$p$, t);
  END LOOP;
END $$;

-- Audit logs: users may only append entries for their own shop
DROP POLICY IF EXISTS "Authenticated users can insert audit logs" ON audit_logs;
CREATE POLICY "Authenticated users can insert audit logs" ON audit_logs
  FOR INSERT WITH CHECK (auth.uid() = user_id AND shop_id = get_user_shop_id());

-- ------------------------------------------------------------
-- 7. Function privileges
-- ------------------------------------------------------------
-- Revoke anon/PUBLIC from every app-defined function in public. Functions that
-- belong to extensions (uuid-ossp, pgcrypto, ...) are skipped because column
-- defaults depend on them.
DO $$
DECLARE
  f REGPROCEDURE;
BEGIN
  FOR f IN
    SELECT p.oid::REGPROCEDURE
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_proc'::REGCLASS AND d.objid = p.oid AND d.deptype = 'e'
      )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f);
  END LOOP;
END $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon;

-- Internal-only: never callable through the API
REVOKE EXECUTE ON FUNCTION decrement_product_stock(UUID, UUID, INTEGER) FROM authenticated;
REVOKE EXECUTE ON FUNCTION increment_product_stock(UUID, UUID, INTEGER) FROM authenticated;
REVOKE EXECUTE ON FUNCTION generate_invoice_number(UUID) FROM authenticated;
REVOKE EXECUTE ON FUNCTION seed_default_expense_categories(UUID) FROM authenticated;
REVOKE EXECUTE ON FUNCTION require_shop_role(TEXT[]) FROM authenticated;
REVOKE EXECUTE ON FUNCTION handle_new_user() FROM authenticated;
REVOKE EXECUTE ON FUNCTION handle_new_shop() FROM authenticated;
REVOKE EXECUTE ON FUNCTION handle_user_email_change() FROM authenticated;
REVOKE EXECUTE ON FUNCTION enforce_single_active_membership() FROM authenticated;
DO $$
BEGIN
  IF to_regprocedure('generate_display_shop_id()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION generate_display_shop_id() FROM authenticated;
  END IF;
END $$;

-- Needed by RLS policies and the app
GRANT EXECUTE ON FUNCTION get_user_shop_id() TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION process_sale(UUID, JSONB, BIGINT, TEXT, BIGINT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION cancel_sale(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION record_udhaar_payment(UUID, BIGINT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION add_udhaar_credit(UUID, BIGINT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION find_profile_id_by_email(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION generate_monthly_shop_subscriptions(VARCHAR, VARCHAR, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION normalize_pk_phone(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION update_updated_at() TO authenticated;
GRANT EXECUTE ON FUNCTION guard_profile_columns() TO authenticated;
GRANT EXECUTE ON FUNCTION guard_shop_columns() TO authenticated;
