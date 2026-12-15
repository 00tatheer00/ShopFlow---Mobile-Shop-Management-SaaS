-- ============================================================
-- Migration 029
--
-- 1. sale_items.unit_cost: the cost of each item at the moment it was sold,
--    so old profit does not change when a product's cost is edited later.
--    Filled by a trigger; old rows get today's cost once (best we have).
-- 2. customer_buys: phones bought from customers (walk-in sellers), with the
--    seller's name, CNIC and phone. buy_phone_from_customer() adds the phone
--    to stock and records the money paid, in one step.
-- 3. app_errors: errors the shops hit, shown to the super admin.
-- 4. cleanup_old_rows(): removes old read notices, old login attempts and
--    old error logs so the free database does not fill up. Business data
--    (sales, stock, customers, expenses) is never touched.
-- Safe to re-run. Deletes nothing today.
-- ============================================================

-- 1. Cost at the time of sale ---------------------------------------------
ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS unit_cost BIGINT;

CREATE OR REPLACE FUNCTION set_sale_item_unit_cost()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.unit_cost IS NULL AND NEW.product_id IS NOT NULL THEN
    SELECT NULLIF(purchase_price, 0) INTO NEW.unit_cost FROM products WHERE id = NEW.product_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION set_sale_item_unit_cost() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_sale_item_unit_cost ON sale_items;
CREATE TRIGGER trg_sale_item_unit_cost BEFORE INSERT ON sale_items
  FOR EACH ROW EXECUTE FUNCTION set_sale_item_unit_cost();

UPDATE sale_items si
SET unit_cost = NULLIF(p.purchase_price, 0)
FROM products p
WHERE si.product_id = p.id AND si.unit_cost IS NULL AND p.purchase_price > 0;

-- 2. Phones bought from customers -------------------------------------------
CREATE TABLE IF NOT EXISTS customer_buys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  phone_name TEXT NOT NULL CHECK (char_length(phone_name) BETWEEN 1 AND 120),
  imei_number TEXT NOT NULL CHECK (imei_number ~ '^[0-9]{15}$'),
  seller_name TEXT NOT NULL CHECK (char_length(seller_name) BETWEEN 1 AND 120),
  seller_cnic TEXT CHECK (seller_cnic IS NULL OR seller_cnic ~ '^[0-9]{13}$'),
  seller_phone TEXT CHECK (seller_phone IS NULL OR char_length(seller_phone) <= 20),
  seller_address TEXT CHECK (seller_address IS NULL OR char_length(seller_address) <= 200),
  price_paid BIGINT NOT NULL CHECK (price_paid > 0),
  payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'easypaisa', 'jazzcash', 'bank_transfer', 'other')),
  notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_customer_buys_shop_date ON customer_buys (shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_customer_buys_imei ON customer_buys (shop_id, imei_number);
CREATE INDEX IF NOT EXISTS idx_customer_buys_cnic ON customer_buys (shop_id, seller_cnic);

ALTER TABLE customer_buys ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Customer buys: shop read" ON customer_buys;
CREATE POLICY "Customer buys: shop read" ON customer_buys FOR SELECT
  USING ((shop_id = get_user_shop_id() AND get_user_role() IN ('shop_owner', 'manager')) OR is_super_admin());
-- Rows are written only by buy_phone_from_customer() below.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'enforce_shop_active') THEN
    DROP TRIGGER IF EXISTS enforce_customer_buys_shop_active ON customer_buys;
    CREATE TRIGGER enforce_customer_buys_shop_active BEFORE INSERT OR UPDATE OR DELETE ON customer_buys
      FOR EACH ROW EXECUTE FUNCTION enforce_shop_active();
  END IF;
END $$;

ALTER TABLE day_closings ADD COLUMN IF NOT EXISTS cash_phone_buys BIGINT NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION buy_phone_from_customer(
  p_shop_id UUID,
  p_phone_name TEXT,
  p_imei TEXT,
  p_price_paid BIGINT,
  p_sale_price BIGINT,
  p_seller_name TEXT,
  p_seller_cnic TEXT DEFAULT NULL,
  p_seller_phone TEXT DEFAULT NULL,
  p_seller_address TEXT DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'cash',
  p_brand_id UUID DEFAULT NULL,
  p_storage TEXT DEFAULT NULL,
  p_ram TEXT DEFAULT NULL,
  p_color TEXT DEFAULT NULL,
  p_pta_status TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_product UUID;
  v_customer UUID;
  v_old_id UUID;
  v_old_status TEXT;
  v_buy UUID;
  v_name TEXT := btrim(p_phone_name);
  v_imei TEXT := regexp_replace(coalesce(p_imei, ''), '\D', '', 'g');
  v_cnic TEXT := NULLIF(regexp_replace(coalesce(p_seller_cnic, ''), '\D', '', 'g'), '');
  v_phone TEXT := NULLIF(btrim(coalesce(p_seller_phone, '')), '');
BEGIN
  IF v_user IS NULL OR get_user_shop_id() IS DISTINCT FROM p_shop_id OR get_user_role() NOT IN ('shop_owner', 'manager') THEN
    RAISE EXCEPTION 'Sirf owner ya manager customer se phone khareed sakte hain.' USING ERRCODE = 'P0001';
  END IF;
  IF v_name = '' THEN RAISE EXCEPTION 'Phone ka naam likhein (maslan iPhone 13).' USING ERRCODE = 'P0001'; END IF;
  IF v_imei !~ '^[0-9]{15}$' THEN RAISE EXCEPTION 'IMEI poore 15 digit ka likhein.' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(p_price_paid, 0) <= 0 THEN RAISE EXCEPTION 'Customer ko kitne paise diye? Raqam likhein.' USING ERRCODE = 'P0001'; END IF;
  IF btrim(coalesce(p_seller_name, '')) = '' THEN RAISE EXCEPTION 'Bechne wale ka naam likhein.' USING ERRCODE = 'P0001'; END IF;
  IF v_cnic IS NOT NULL AND v_cnic !~ '^[0-9]{13}$' THEN RAISE EXCEPTION 'CNIC 13 digit ka hota hai. Dobara check karein.' USING ERRCODE = 'P0001'; END IF;
  IF p_brand_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM brands WHERE id = p_brand_id AND shop_id = p_shop_id) THEN
    RAISE EXCEPTION 'Brand is shop ka nahi.' USING ERRCODE = 'P0001';
  END IF;

  SELECT id, status INTO v_old_id, v_old_status FROM imei_records WHERE shop_id = p_shop_id AND imei_number = v_imei;
  IF v_old_status = 'in_stock' THEN
    RAISE EXCEPTION 'Ye IMEI (%) pehle se aap ke stock mein hai.', v_imei USING ERRCODE = 'P0001';
  END IF;

  -- Each bought phone is its own stock item with its own cost
  INSERT INTO products (shop_id, name, brand_id, is_imei_tracked, sale_price, purchase_price, stock_quantity, low_stock_threshold, is_active,
                        storage, ram, color, pta_status, condition, notes)
  VALUES (p_shop_id, left(v_name, 120), p_brand_id, TRUE, GREATEST(coalesce(p_sale_price, 0), 0), p_price_paid, 1, 0, TRUE,
          NULLIF(left(btrim(coalesce(p_storage, '')), 20), ''), NULLIF(left(btrim(coalesce(p_ram, '')), 20), ''),
          NULLIF(left(btrim(coalesce(p_color, '')), 40), ''), NULLIF(p_pta_status, ''), 'used', 'Customer se khareeda')
  RETURNING id INTO v_product;

  IF v_old_id IS NOT NULL THEN
    -- The shop sold this phone before and is buying it back
    UPDATE imei_records SET product_id = v_product, status = 'in_stock', sale_item_id = NULL, updated_at = now() WHERE id = v_old_id;
  ELSE
    INSERT INTO imei_records (shop_id, product_id, imei_number, status) VALUES (p_shop_id, v_product, v_imei, 'in_stock');
  END IF;

  -- Seller is kept as a customer (found by phone number)
  IF v_phone IS NOT NULL THEN
    SELECT id INTO v_customer FROM customers WHERE shop_id = p_shop_id AND phone = v_phone LIMIT 1;
    IF v_customer IS NULL THEN
      INSERT INTO customers (shop_id, name, phone, address)
      VALUES (p_shop_id, left(btrim(p_seller_name), 120), v_phone, NULLIF(left(btrim(coalesce(p_seller_address, '')), 200), ''))
      RETURNING id INTO v_customer;
    END IF;
  END IF;

  INSERT INTO customer_buys (shop_id, product_id, customer_id, phone_name, imei_number, seller_name, seller_cnic, seller_phone, seller_address,
                             price_paid, payment_method, notes, created_by)
  VALUES (p_shop_id, v_product, v_customer, left(v_name, 120), v_imei, left(btrim(p_seller_name), 120), v_cnic, v_phone,
          NULLIF(left(btrim(coalesce(p_seller_address, '')), 200), ''), p_price_paid, coalesce(NULLIF(p_payment_method, ''), 'cash'),
          NULLIF(left(btrim(coalesce(p_notes, '')), 500), ''), v_user)
  RETURNING id INTO v_buy;

  INSERT INTO audit_logs (shop_id, user_id, action, entity_type, entity_id, metadata)
  VALUES (p_shop_id, v_user, 'customer_buy', 'customer_buy', v_buy,
          jsonb_build_object('phone', v_name, 'imei', v_imei, 'price_paid', p_price_paid, 'seller', p_seller_name));

  RETURN jsonb_build_object('buy_id', v_buy, 'product_id', v_product, 'bought_before', v_old_id IS NOT NULL);
END;
$$;
REVOKE ALL ON FUNCTION buy_phone_from_customer(UUID, TEXT, TEXT, BIGINT, BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION buy_phone_from_customer(UUID, TEXT, TEXT, BIGINT, BIGINT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 3. Error log for the super admin -----------------------------------------
CREATE TABLE IF NOT EXISTS app_errors (
  id BIGSERIAL PRIMARY KEY,
  shop_id UUID REFERENCES shops(id) ON DELETE SET NULL,
  user_id UUID,
  user_email TEXT,
  source TEXT NOT NULL DEFAULT 'server',
  message TEXT NOT NULL,
  detail TEXT,
  path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_app_errors_created ON app_errors (created_at DESC);
ALTER TABLE app_errors ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "App errors: super admin read" ON app_errors;
CREATE POLICY "App errors: super admin read" ON app_errors FOR SELECT USING (is_super_admin());
-- Written only by the server (service role).

-- 4. Cleanup -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION cleanup_old_rows()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  n_notices INT; n_logins INT; n_errors INT; n_emails INT;
BEGIN
  DELETE FROM notifications WHERE created_at < now() - INTERVAL '90 days' AND (is_read OR type = 'low_stock');
  GET DIAGNOSTICS n_notices = ROW_COUNT;
  DELETE FROM login_attempts WHERE created_at < now() - INTERVAL '7 days';
  GET DIAGNOSTICS n_logins = ROW_COUNT;
  DELETE FROM app_errors WHERE created_at < now() - INTERVAL '60 days';
  GET DIAGNOSTICS n_errors = ROW_COUNT;
  DELETE FROM email_logs WHERE created_at < now() - INTERVAL '365 days';
  GET DIAGNOSTICS n_emails = ROW_COUNT;
  RETURN jsonb_build_object('notifications', n_notices, 'login_attempts', n_logins, 'app_errors', n_errors, 'email_logs', n_emails);
END;
$$;
REVOKE ALL ON FUNCTION cleanup_old_rows() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cleanup_old_rows() TO service_role;
