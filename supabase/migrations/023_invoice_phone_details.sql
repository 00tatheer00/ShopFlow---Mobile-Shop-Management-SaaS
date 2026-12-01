-- ============================================================
-- Migration 023: invoice like the shop's paper bill
--
-- * Each bill line can carry phone details: IMEI (typed), storage (GB),
--   colour and PTA status (PTA / Non-PTA / JV).
-- * One bill can be paid partly in cash and partly online
--   (EasyPaisa / JazzCash / bank) — two rows in the payments ledger.
-- * Extra phone numbers for the bill header.
-- * Sales Record totals take cash/online from the payments ledger, so a
--   split bill is counted correctly.
--
-- process_sale_v2 wraps the existing process_sale in one transaction, so
-- all its checks (shop access, stock, IMEI, idempotency) still apply.
-- Safe to re-run. Deletes nothing.
-- ============================================================

ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS imei_text TEXT;
ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS storage TEXT;
ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS color TEXT;
ALTER TABLE sale_items ADD COLUMN IF NOT EXISTS pta_status TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_sale_items_phone_details') THEN
    ALTER TABLE sale_items ADD CONSTRAINT chk_sale_items_phone_details CHECK (
      (pta_status IS NULL OR pta_status IN ('pta', 'non_pta', 'jv'))
      AND char_length(coalesce(imei_text, '')) <= 100
      AND char_length(coalesce(storage, '')) <= 20
      AND char_length(coalesce(color, '')) <= 40
    );
  END IF;
END $$;

ALTER TABLE shop_settings ADD COLUMN IF NOT EXISTS receipt_phones TEXT;

CREATE OR REPLACE FUNCTION process_sale_v2(
  p_shop_id UUID,
  p_created_by UUID,
  p_customer_id UUID,
  p_items JSONB,
  p_discount BIGINT,
  p_online_method TEXT,      -- method used for the online part
  p_cash_amount BIGINT,      -- paisas paid in cash
  p_online_amount BIGINT,    -- paisas paid online
  p_notes TEXT,
  p_idempotency_key TEXT,
  p_item_details JSONB DEFAULT '[]'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
  v_sale_id UUID;
  v_invoice TEXT;
  v_method TEXT;
  v_user UUID;
  v_d JSONB;
BEGIN
  PERFORM assert_shop_access(p_shop_id);
  v_user := coalesce(auth.uid(), p_created_by);

  IF coalesce(p_cash_amount, 0) < 0 OR coalesce(p_online_amount, 0) < 0 THEN
    RAISE EXCEPTION 'Amounts cannot be negative';
  END IF;
  IF coalesce(p_online_amount, 0) > 0 AND p_online_method NOT IN ('bank_transfer', 'easypaisa', 'jazzcash', 'other') THEN
    RAISE EXCEPTION 'Invalid online payment method';
  END IF;

  -- The bill's main method: whichever part is larger (the ledger keeps the exact split)
  v_method := CASE
    WHEN coalesce(p_online_amount, 0) = 0 THEN 'cash'
    WHEN coalesce(p_cash_amount, 0) = 0 THEN p_online_method
    WHEN p_cash_amount >= p_online_amount THEN 'cash'
    ELSE p_online_method
  END;

  v_result := process_sale(
    p_shop_id, p_created_by, p_customer_id, p_items, p_discount, v_method,
    coalesce(p_cash_amount, 0) + coalesce(p_online_amount, 0), p_notes, p_idempotency_key
  );

  IF coalesce((v_result->>'is_duplicate')::BOOLEAN, false) THEN
    RETURN v_result;
  END IF;

  v_sale_id := (v_result->>'sale_id')::UUID;
  v_invoice := v_result->>'invoice_number';

  -- Split payment: the single ledger row becomes the larger part, add the other part
  IF coalesce(p_cash_amount, 0) > 0 AND coalesce(p_online_amount, 0) > 0 THEN
    UPDATE payments
    SET amount = CASE WHEN v_method = 'cash' THEN p_cash_amount ELSE p_online_amount END
    WHERE sale_id = v_sale_id AND payment_type = 'sale_payment';

    INSERT INTO payments (shop_id, sale_id, customer_id, amount, payment_method, payment_type, reference, notes, created_by)
    VALUES (
      p_shop_id, v_sale_id, p_customer_id,
      CASE WHEN v_method = 'cash' THEN p_online_amount ELSE p_cash_amount END,
      CASE WHEN v_method = 'cash' THEN p_online_method ELSE 'cash' END,
      'sale_payment', v_invoice, 'POS split payment for invoice ' || v_invoice, v_user
    );
  END IF;

  -- Phone details per line (matched by product and IMEI record)
  FOR v_d IN SELECT * FROM jsonb_array_elements(coalesce(p_item_details, '[]'::JSONB))
  LOOP
    UPDATE sale_items SET
      imei_text = NULLIF(left(trim(coalesce(v_d->>'imei_text', '')), 100), ''),
      storage = NULLIF(left(trim(coalesce(v_d->>'storage', '')), 20), ''),
      color = NULLIF(left(trim(coalesce(v_d->>'color', '')), 40), ''),
      pta_status = CASE WHEN v_d->>'pta_status' IN ('pta', 'non_pta', 'jv') THEN v_d->>'pta_status' END
    WHERE sale_id = v_sale_id
      AND product_id = (v_d->>'product_id')::UUID
      AND imei_record_id IS NOT DISTINCT FROM NULLIF(v_d->>'imei_record_id', '')::UUID;
  END LOOP;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION process_sale_v2(UUID, UUID, UUID, JSONB, BIGINT, TEXT, BIGINT, BIGINT, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION process_sale_v2(UUID, UUID, UUID, JSONB, BIGINT, TEXT, BIGINT, BIGINT, TEXT, TEXT, JSONB) TO authenticated;

-- Sales Record totals: cash / online from the payments ledger (split bills counted right)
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
    -- Exact split from the payments ledger; bills without ledger rows use the bill's own method
    SELECT
      s.id,
      CASE WHEN count(p.id) = 0 THEN CASE WHEN s.payment_method = 'cash' THEN s.amount_paid ELSE 0 END
           ELSE COALESCE(sum(p.amount) FILTER (WHERE p.payment_method = 'cash'), 0) END AS cash,
      CASE WHEN count(p.id) = 0 THEN CASE WHEN s.payment_method <> 'cash' THEN s.amount_paid ELSE 0 END
           ELSE COALESCE(sum(p.amount) FILTER (WHERE p.payment_method <> 'cash'), 0) END AS online
    FROM s
    LEFT JOIN payments p ON p.sale_id = s.id AND p.payment_type = 'sale_payment'
    WHERE s.status = 'completed'
    GROUP BY s.id, s.payment_method, s.amount_paid
  )
  SELECT
    count(*) FILTER (WHERE status = 'completed'),
    count(*) FILTER (WHERE status = 'cancelled'),
    COALESCE(sum(total_amount) FILTER (WHERE status = 'completed'), 0)::BIGINT,
    COALESCE(sum(amount_paid) FILTER (WHERE status = 'completed'), 0)::BIGINT,
    COALESCE(sum(amount_due) FILTER (WHERE status = 'completed'), 0)::BIGINT,
    COALESCE(sum(discount) FILTER (WHERE status = 'completed'), 0)::BIGINT,
    (SELECT COALESCE(sum(cash), 0) FROM per_sale)::BIGINT,
    (SELECT COALESCE(sum(online), 0) FROM per_sale)::BIGINT
  FROM s;
$$;

REVOKE ALL ON FUNCTION sales_period_summary(TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sales_period_summary(TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated, service_role;
