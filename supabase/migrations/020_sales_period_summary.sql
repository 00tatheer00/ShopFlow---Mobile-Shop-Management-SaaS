-- ============================================================
-- Migration 020: sales_period_summary()
--
-- Totals for the Sales Record screen (today / week / month / custom
-- dates) computed in one query inside the database, so they stay exact and
-- fast however many bills a shop has (no paging through rows in the app).
--
-- Tenant safety: SECURITY INVOKER, so the caller's row-level security
-- applies, and the shop is taken from get_user_shop_id(), never from the
-- caller. Uses the existing idx_sales_date (shop_id, created_at) index.
-- Safe to re-run.
-- ============================================================

CREATE OR REPLACE FUNCTION sales_period_summary(
  p_start TIMESTAMPTZ DEFAULT NULL, -- inclusive; NULL = from the beginning
  p_end TIMESTAMPTZ DEFAULT NULL    -- exclusive; NULL = up to now
)
RETURNS TABLE (
  bills BIGINT,          -- completed bills
  cancelled BIGINT,      -- cancelled bills
  total_sales BIGINT,    -- paisas, completed bills only
  amount_paid BIGINT,    -- paisas received on those bills
  amount_due BIGINT,     -- paisas left as udhaar on those bills
  discount BIGINT,       -- paisas
  cash_received BIGINT,  -- paisas paid in cash
  online_received BIGINT -- paisas paid by EasyPaisa / JazzCash / bank / other
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT
    count(*) FILTER (WHERE status = 'completed'),
    count(*) FILTER (WHERE status = 'cancelled'),
    COALESCE(sum(total_amount) FILTER (WHERE status = 'completed'), 0)::BIGINT,
    COALESCE(sum(amount_paid) FILTER (WHERE status = 'completed'), 0)::BIGINT,
    COALESCE(sum(amount_due) FILTER (WHERE status = 'completed'), 0)::BIGINT,
    COALESCE(sum(discount) FILTER (WHERE status = 'completed'), 0)::BIGINT,
    COALESCE(sum(amount_paid) FILTER (WHERE status = 'completed' AND payment_method = 'cash'), 0)::BIGINT,
    COALESCE(sum(amount_paid) FILTER (WHERE status = 'completed' AND payment_method <> 'cash'), 0)::BIGINT
  FROM sales
  WHERE shop_id = get_user_shop_id()
    AND (p_start IS NULL OR created_at >= p_start)
    AND (p_end IS NULL OR created_at < p_end);
$$;

REVOKE ALL ON FUNCTION sales_period_summary(TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sales_period_summary(TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated, service_role;
