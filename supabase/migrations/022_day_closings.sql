-- ============================================================
-- Migration 022: day closing (din band karna)
--
-- At the end of the day the shop counts the cash in the drawer (galla)
-- and saves it. The app works out how much cash there should be; the
-- difference (short / extra) is stored so the owner can see it later.
--
-- One closing per shop per Pakistan date. Any staff member can close
-- the day for their own shop; only an owner/manager can correct it.
-- Nobody can delete a closing. Safe to re-run.
-- ============================================================

CREATE TABLE IF NOT EXISTS day_closings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  business_date DATE NOT NULL,             -- Pakistan date being closed
  bills INTEGER NOT NULL DEFAULT 0,        -- completed bills that day
  total_sales BIGINT NOT NULL DEFAULT 0,   -- all amounts in paisas
  cash_received BIGINT NOT NULL DEFAULT 0,
  online_received BIGINT NOT NULL DEFAULT 0,
  cash_expenses BIGINT NOT NULL DEFAULT 0,
  opening_cash BIGINT NOT NULL DEFAULT 0 CHECK (opening_cash >= 0),
  expected_cash BIGINT NOT NULL DEFAULT 0,
  counted_cash BIGINT NOT NULL CHECK (counted_cash >= 0),
  difference BIGINT NOT NULL DEFAULT 0,    -- counted - expected (minus = short)
  notes TEXT CHECK (char_length(notes) <= 500),
  closed_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, business_date)
);

CREATE INDEX IF NOT EXISTS idx_day_closings_shop_date ON day_closings (shop_id, business_date DESC);

ALTER TABLE day_closings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Day closings: shop read" ON day_closings;
DROP POLICY IF EXISTS "Day closings: staff insert" ON day_closings;
DROP POLICY IF EXISTS "Day closings: owner/manager update" ON day_closings;

CREATE POLICY "Day closings: shop read" ON day_closings
  FOR SELECT USING (shop_id = get_user_shop_id() OR is_super_admin());

CREATE POLICY "Day closings: staff insert" ON day_closings
  FOR INSERT WITH CHECK (shop_id = get_user_shop_id() AND closed_by = auth.uid());

CREATE POLICY "Day closings: owner/manager update" ON day_closings
  FOR UPDATE
  USING (shop_id = get_user_shop_id() AND get_user_role() IN ('shop_owner', 'manager'))
  WITH CHECK (shop_id = get_user_shop_id() AND get_user_role() IN ('shop_owner', 'manager'));

REVOKE ALL ON day_closings FROM anon;
GRANT SELECT, INSERT, UPDATE ON day_closings TO authenticated;
GRANT ALL ON day_closings TO service_role;
