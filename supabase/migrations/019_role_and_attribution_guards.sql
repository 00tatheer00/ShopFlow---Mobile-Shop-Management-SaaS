-- ============================================================
-- Migration 019: role and attribution guards.
--
-- Part 1 — only owners/managers may change products.
--
-- Before this, any shop member (including a cashier) could change a
-- product's price or stock straight through the API with the public anon
-- key, e.g. set a phone to Rs 1 and then sell it. The app already limits
-- these screens to owners/managers; this makes the database agree.
--
-- Cashier sales are unaffected: process_sale and the stock functions are
-- SECURITY DEFINER and update products on the cashier's behalf.
-- Safe to re-run.
-- ============================================================

DROP POLICY IF EXISTS "Products: owner/manager insert" ON products;
DROP POLICY IF EXISTS "Products: owner/manager update" ON products;
DROP POLICY IF EXISTS "Products: owner delete" ON products;

CREATE POLICY "Products: owner/manager insert" ON products
  AS RESTRICTIVE FOR INSERT
  WITH CHECK (get_user_role() IN ('shop_owner', 'manager'));

CREATE POLICY "Products: owner/manager update" ON products
  AS RESTRICTIVE FOR UPDATE
  USING (get_user_role() IN ('shop_owner', 'manager'))
  WITH CHECK (get_user_role() IN ('shop_owner', 'manager'));

CREATE POLICY "Products: owner delete" ON products
  AS RESTRICTIVE FOR DELETE
  USING (get_user_role() = 'shop_owner');

-- ------------------------------------------------------------
-- Part 2 — a sale or payment is always recorded as the signed-in user.
--
-- process_sale takes p_created_by from the caller, so a cashier could
-- record a sale "by" the owner. The app always sends the signed-in user,
-- so rejecting any other value changes nothing for real use.
-- Service-role/admin work (no auth.uid()) and super admins are not affected.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION enforce_created_by_is_caller()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL
     AND NEW.created_by IS DISTINCT FROM auth.uid()
     AND NOT is_super_admin() THEN
    RAISE EXCEPTION 'Records must be saved under your own account' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION enforce_created_by_is_caller() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_sales_created_by ON sales;
CREATE TRIGGER enforce_sales_created_by BEFORE INSERT ON sales
  FOR EACH ROW EXECUTE FUNCTION enforce_created_by_is_caller();

DROP TRIGGER IF EXISTS enforce_payments_created_by ON payments;
CREATE TRIGGER enforce_payments_created_by BEFORE INSERT ON payments
  FOR EACH ROW EXECUTE FUNCTION enforce_created_by_is_caller();
