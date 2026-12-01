-- ============================================================
-- Migration 021: monthly fee Rs. 6,500 (650,000 paisas) for every shop
--
-- * plans.price and the shop_subscriptions default become 650000
-- * bills that are still UNPAID are moved to Rs. 6,500
--   (paid bills keep the amount that was actually received)
-- * generate_monthly_shop_subscriptions() always bills 650000
-- Safe to re-run. Deletes nothing.
-- ============================================================

UPDATE plans
SET price = 650000,
    description = 'Full access to POS, stock, IMEI, customers and reports — Rs. 6,500/month';

ALTER TABLE shop_subscriptions ALTER COLUMN amount SET DEFAULT 650000;

UPDATE shop_subscriptions
SET amount = 650000, updated_at = now()
WHERE status = 'unpaid' AND amount <> 650000;

CREATE OR REPLACE FUNCTION generate_monthly_shop_subscriptions(p_month VARCHAR(7), p_month_name VARCHAR(50), p_due_date DATE)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inserted_count INTEGER;
BEGIN
  IF NOT is_super_admin() THEN
    RAISE EXCEPTION 'Only a super admin can generate monthly bills' USING ERRCODE = '42501';
  END IF;

  INSERT INTO shop_subscriptions (shop_id, billing_month, month_name, amount, due_date, status)
  SELECT id, p_month, p_month_name, 650000, p_due_date, 'unpaid'
  FROM shops WHERE status = 'active' AND deleted_at IS NULL
  ON CONFLICT (shop_id, billing_month) DO NOTHING;

  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count;
END;
$$;

REVOKE ALL ON FUNCTION generate_monthly_shop_subscriptions(VARCHAR, VARCHAR, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION generate_monthly_shop_subscriptions(VARCHAR, VARCHAR, DATE) TO authenticated;
