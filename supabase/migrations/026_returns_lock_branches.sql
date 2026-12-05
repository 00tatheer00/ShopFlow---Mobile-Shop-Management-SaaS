-- ============================================================
-- Migration 026: returns, discount limit, fee lock, setup guide, branches
--
-- 1. Sale returns / exchange: return some or all lines of a bill; stock and
--    IMEIs go back; the refund is a 'refund' row in the payments ledger.
-- 2. shop_settings: max_discount_percent (cashier limit), owner_whatsapp,
--    onboarding_done.
-- 3. Fee lock: when a monthly bill is unpaid 7 days after its due date the
--    shop becomes read-only (no new sales, purchases, products, expenses)
--    until paid or the admin gives more days (shops.unlock_until).
-- 4. Branches: one owner can belong to several shops and choose the active
--    one (profiles.active_shop_id). Every tenant check follows that choice.
-- Safe to re-run. Deletes nothing.
-- ============================================================

-- ---------- 2. settings ----------
ALTER TABLE shop_settings ADD COLUMN IF NOT EXISTS max_discount_percent INTEGER NOT NULL DEFAULT 10;
ALTER TABLE shop_settings ADD COLUMN IF NOT EXISTS owner_whatsapp TEXT;
ALTER TABLE shop_settings ADD COLUMN IF NOT EXISTS onboarding_done BOOLEAN NOT NULL DEFAULT FALSE;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_shop_settings_026') THEN
    ALTER TABLE shop_settings ADD CONSTRAINT chk_shop_settings_026 CHECK (
      max_discount_percent BETWEEN 0 AND 100 AND char_length(coalesce(owner_whatsapp, '')) <= 20
    );
  END IF;
END $$;
-- Shops already selling do not need the setup guide
UPDATE shop_settings ss SET onboarding_done = TRUE
WHERE onboarding_done = FALSE AND EXISTS (SELECT 1 FROM sales s WHERE s.shop_id = ss.shop_id);

-- ---------- 1. returns ----------
ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS returned_quantity INTEGER NOT NULL DEFAULT 0;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_sale_items_returned') THEN
    ALTER TABLE sale_items ADD CONSTRAINT chk_sale_items_returned CHECK (returned_quantity >= 0 AND returned_quantity <= quantity);
  END IF;
END $$;

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_payment_type_check;
ALTER TABLE payments ADD CONSTRAINT payments_payment_type_check
  CHECK (payment_type IN ('sale_payment', 'udhaar_payment', 'refund'));

CREATE TABLE IF NOT EXISTS sale_returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  sale_id UUID NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  refund_amount BIGINT NOT NULL CHECK (refund_amount >= 0),
  refund_method TEXT NOT NULL CHECK (refund_method IN ('cash', 'bank_transfer', 'easypaisa', 'jazzcash', 'other')),
  reason TEXT CHECK (char_length(reason) <= 300),
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sale_returns_shop_date ON sale_returns (shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sale_returns_sale ON sale_returns (sale_id);

CREATE TABLE IF NOT EXISTS sale_return_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  return_id UUID NOT NULL REFERENCES sale_returns(id) ON DELETE CASCADE,
  sale_item_id UUID NOT NULL REFERENCES sale_items(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  imei_record_id UUID REFERENCES imei_records(id) ON DELETE SET NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  amount BIGINT NOT NULL CHECK (amount >= 0)
);
CREATE INDEX IF NOT EXISTS idx_sale_return_items_return ON sale_return_items (return_id);

ALTER TABLE sale_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_return_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Returns: shop read" ON sale_returns;
CREATE POLICY "Returns: shop read" ON sale_returns FOR SELECT USING (shop_id = get_user_shop_id() OR is_super_admin());
DROP POLICY IF EXISTS "Return items: shop read" ON sale_return_items;
CREATE POLICY "Return items: shop read" ON sale_return_items FOR SELECT USING (
  EXISTS (SELECT 1 FROM sale_returns r WHERE r.id = return_id AND (r.shop_id = get_user_shop_id() OR is_super_admin()))
);
REVOKE ALL ON sale_returns, sale_return_items FROM anon;
GRANT SELECT ON sale_returns, sale_return_items TO authenticated;
GRANT ALL ON sale_returns, sale_return_items TO service_role;

-- p_items: [{ "sale_item_id": uuid, "quantity": int }]
CREATE OR REPLACE FUNCTION process_return(
  p_sale_id UUID,
  p_items JSONB,
  p_refund_method TEXT,
  p_refund_amount BIGINT DEFAULT NULL,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sale RECORD;
  v_user UUID := auth.uid();
  v_item JSONB;
  v_line RECORD;
  v_qty INT;
  v_ratio NUMERIC;
  v_amount BIGINT;
  v_total BIGINT := 0;
  v_refund BIGINT;
  v_return_id UUID;
  v_count INT := 0;
BEGIN
  SELECT * INTO v_sale FROM sales WHERE id = p_sale_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bill not found';
  END IF;
  PERFORM assert_shop_access(v_sale.shop_id);
  IF v_user IS NOT NULL AND coalesce(get_user_role(), '') NOT IN ('shop_owner', 'manager') THEN
    RAISE EXCEPTION 'Only the owner or manager can take a return' USING ERRCODE = '42501';
  END IF;
  IF v_sale.status <> 'completed' THEN
    RAISE EXCEPTION 'A cancelled bill cannot be returned';
  END IF;
  IF p_refund_method NOT IN ('cash', 'bank_transfer', 'easypaisa', 'jazzcash', 'other') THEN
    RAISE EXCEPTION 'Invalid refund method';
  END IF;

  -- Discount on the bill is shared over its lines
  v_ratio := CASE WHEN coalesce(v_sale.subtotal, 0) > 0 THEN v_sale.total_amount::NUMERIC / v_sale.subtotal ELSE 1 END;

  INSERT INTO sale_returns (shop_id, sale_id, refund_amount, refund_method, reason, created_by)
  VALUES (v_sale.shop_id, v_sale.id, 0, p_refund_method, NULLIF(left(trim(coalesce(p_reason, '')), 300), ''), coalesce(v_user, v_sale.created_by))
  RETURNING id INTO v_return_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]'::JSONB))
  LOOP
    v_qty := (v_item->>'quantity')::INT;
    IF v_qty IS NULL OR v_qty <= 0 THEN CONTINUE; END IF;

    SELECT * INTO v_line FROM sale_items
    WHERE id = (v_item->>'sale_item_id')::UUID AND sale_id = v_sale.id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Item is not on this bill';
    END IF;
    IF v_qty > v_line.quantity - v_line.returned_quantity THEN
      RAISE EXCEPTION 'Cannot return more than was sold';
    END IF;

    v_amount := round(v_line.unit_price::NUMERIC * v_qty * v_ratio);
    v_total := v_total + v_amount;
    v_count := v_count + 1;

    UPDATE sale_items SET returned_quantity = returned_quantity + v_qty WHERE id = v_line.id;
    UPDATE products SET stock_quantity = stock_quantity + v_qty, updated_at = now()
    WHERE id = v_line.product_id AND shop_id = v_sale.shop_id;
    IF v_line.imei_record_id IS NOT NULL THEN
      UPDATE imei_records SET status = 'in_stock', sale_item_id = NULL, updated_at = now()
      WHERE id = v_line.imei_record_id AND shop_id = v_sale.shop_id;
    END IF;

    INSERT INTO sale_return_items (return_id, sale_item_id, product_id, imei_record_id, quantity, amount)
    VALUES (v_return_id, v_line.id, v_line.product_id, v_line.imei_record_id, v_qty, v_amount);
  END LOOP;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'Choose at least one item to return';
  END IF;

  v_refund := coalesce(p_refund_amount, v_total);
  IF v_refund < 0 OR v_refund > v_total THEN
    RAISE EXCEPTION 'Refund cannot be more than the returned items are worth';
  END IF;

  UPDATE sale_returns SET refund_amount = v_refund WHERE id = v_return_id;

  IF v_refund > 0 THEN
    INSERT INTO payments (shop_id, sale_id, customer_id, amount, payment_method, payment_type, reference, notes, created_by)
    VALUES (v_sale.shop_id, v_sale.id, v_sale.customer_id, v_refund, p_refund_method, 'refund', v_sale.invoice_number,
            'Refund for return on invoice ' || v_sale.invoice_number, coalesce(v_user, v_sale.created_by));
  END IF;

  INSERT INTO audit_logs (shop_id, user_id, action, entity_type, entity_id, metadata)
  VALUES (v_sale.shop_id, coalesce(v_user, v_sale.created_by), 'sale_return', 'sale', v_sale.id,
          jsonb_build_object('invoice_number', v_sale.invoice_number, 'refund', v_refund, 'items', v_count, 'return_id', v_return_id));

  RETURN jsonb_build_object('return_id', v_return_id, 'refund', v_refund, 'worth', v_total);
END;
$$;
REVOKE ALL ON FUNCTION process_return(UUID, JSONB, TEXT, BIGINT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION process_return(UUID, JSONB, TEXT, BIGINT, TEXT) TO authenticated;

-- Sales Record totals: net of refunds made on those bills
CREATE OR REPLACE FUNCTION sales_period_summary(
  p_start TIMESTAMPTZ DEFAULT NULL,
  p_end TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE (
  bills BIGINT, cancelled BIGINT, total_sales BIGINT, amount_paid BIGINT,
  amount_due BIGINT, discount BIGINT, cash_received BIGINT, online_received BIGINT
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  WITH s AS (
    SELECT id, status, total_amount, amount_paid, amount_due, discount, payment_method
    FROM sales
    WHERE shop_id = get_user_shop_id()
      AND (p_start IS NULL OR created_at >= p_start)
      AND (p_end IS NULL OR created_at < p_end)
  ), per_sale AS (
    SELECT
      s.id,
      CASE WHEN count(p.id) FILTER (WHERE p.payment_type = 'sale_payment') = 0
           THEN CASE WHEN s.payment_method = 'cash' THEN s.amount_paid ELSE 0 END
           ELSE COALESCE(sum(p.amount) FILTER (WHERE p.payment_type = 'sale_payment' AND p.payment_method = 'cash'), 0) END
        - COALESCE(sum(p.amount) FILTER (WHERE p.payment_type = 'refund' AND p.payment_method = 'cash'), 0) AS cash,
      CASE WHEN count(p.id) FILTER (WHERE p.payment_type = 'sale_payment') = 0
           THEN CASE WHEN s.payment_method <> 'cash' THEN s.amount_paid ELSE 0 END
           ELSE COALESCE(sum(p.amount) FILTER (WHERE p.payment_type = 'sale_payment' AND p.payment_method <> 'cash'), 0) END
        - COALESCE(sum(p.amount) FILTER (WHERE p.payment_type = 'refund' AND p.payment_method <> 'cash'), 0) AS online,
      COALESCE(sum(p.amount) FILTER (WHERE p.payment_type = 'refund'), 0) AS refunded
    FROM s
    LEFT JOIN payments p ON p.sale_id = s.id AND p.payment_type IN ('sale_payment', 'refund')
    WHERE s.status = 'completed'
    GROUP BY s.id, s.payment_method, s.amount_paid
  )
  SELECT
    count(*) FILTER (WHERE status = 'completed'),
    count(*) FILTER (WHERE status = 'cancelled'),
    (COALESCE(sum(total_amount) FILTER (WHERE status = 'completed'), 0) - (SELECT COALESCE(sum(refunded), 0) FROM per_sale))::BIGINT,
    (COALESCE(sum(amount_paid) FILTER (WHERE status = 'completed'), 0) - (SELECT COALESCE(sum(refunded), 0) FROM per_sale))::BIGINT,
    COALESCE(sum(amount_due) FILTER (WHERE status = 'completed'), 0)::BIGINT,
    COALESCE(sum(discount) FILTER (WHERE status = 'completed'), 0)::BIGINT,
    (SELECT COALESCE(sum(cash), 0) FROM per_sale)::BIGINT,
    (SELECT COALESCE(sum(online), 0) FROM per_sale)::BIGINT
  FROM s;
$$;
REVOKE ALL ON FUNCTION sales_period_summary(TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sales_period_summary(TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated, service_role;

-- ---------- 3. fee lock ----------
ALTER TABLE shops ADD COLUMN IF NOT EXISTS unlock_until DATE;

CREATE OR REPLACE FUNCTION shop_billing_locked(p_shop_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM shop_subscriptions ss
    WHERE ss.shop_id = p_shop_id
      AND ss.status = 'unpaid'
      AND ss.due_date < ((now() AT TIME ZONE 'Asia/Karachi')::date - 7)
  )
  AND NOT EXISTS (
    SELECT 1 FROM shops s
    WHERE s.id = p_shop_id AND s.unlock_until IS NOT NULL AND s.unlock_until >= (now() AT TIME ZONE 'Asia/Karachi')::date
  );
$$;
REVOKE ALL ON FUNCTION shop_billing_locked(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION shop_billing_locked(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION enforce_shop_not_locked()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Staff requests only; admin/service work is never blocked
  IF auth.uid() IS NOT NULL AND NOT is_super_admin() AND shop_billing_locked(NEW.shop_id) THEN
    RAISE EXCEPTION 'Monthly fee is overdue, so the shop is read-only. Please pay the ShopFlow fee to continue.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION enforce_shop_not_locked() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['sales', 'purchases', 'products', 'expenses'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS enforce_%1$s_not_locked ON %1$I', t);
    EXECUTE format('CREATE TRIGGER enforce_%1$s_not_locked BEFORE INSERT ON %1$I FOR EACH ROW EXECUTE FUNCTION enforce_shop_not_locked()', t);
  END LOOP;
END $$;

-- ---------- 4. branches ----------
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS active_shop_id UUID REFERENCES shops(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION get_user_shop_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT su.shop_id
  FROM shop_users su
  JOIN shops s ON s.id = su.shop_id
  LEFT JOIN profiles p ON p.id = su.user_id
  WHERE su.user_id = auth.uid()
    AND su.is_active = TRUE
    AND s.deleted_at IS NULL
  ORDER BY (su.shop_id = p.active_shop_id) DESC NULLS LAST, su.created_at ASC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION get_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT su.role
  FROM shop_users su
  LEFT JOIN shops s ON s.id = su.shop_id
  LEFT JOIN profiles p ON p.id = su.user_id
  WHERE su.user_id = auth.uid()
    AND su.is_active = TRUE
    AND (su.shop_id IS NULL OR s.deleted_at IS NULL)
  ORDER BY (su.shop_id = p.active_shop_id) DESC NULLS LAST, su.created_at ASC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION set_active_shop(p_shop_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM shop_users su JOIN shops s ON s.id = su.shop_id
    WHERE su.user_id = auth.uid() AND su.shop_id = p_shop_id AND su.is_active = TRUE AND s.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'You are not a member of this shop' USING ERRCODE = '42501';
  END IF;
  UPDATE profiles SET active_shop_id = p_shop_id WHERE id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION set_active_shop(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_active_shop(UUID) TO authenticated;

-- Branches: an owner may own several shops. Staff (manager / cashier) and
-- super admins still belong to exactly one place, as before.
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
      AND NOT (NEW.role = 'shop_owner' AND role = 'shop_owner')
  ) THEN
    RAISE EXCEPTION 'This user already belongs to another shop' USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
