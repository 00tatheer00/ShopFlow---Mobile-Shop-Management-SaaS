-- ============================================================
-- Migration 024: two bill styles + the shop's own tax numbers
--
-- * receipt_style: 'shop' (like the paper invoice) or 'tax' (POS / tax
--   invoice look). The cashier can still switch while printing.
-- * tax_ntn / tax_strn: printed on the tax-style bill only when the shop
--   fills them in. The app never invents tax numbers.
-- Safe to re-run. Deletes nothing.
-- ============================================================

ALTER TABLE shop_settings ADD COLUMN IF NOT EXISTS receipt_style TEXT NOT NULL DEFAULT 'shop';
ALTER TABLE shop_settings ADD COLUMN IF NOT EXISTS tax_ntn TEXT;
ALTER TABLE shop_settings ADD COLUMN IF NOT EXISTS tax_strn TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_shop_settings_bill_style') THEN
    ALTER TABLE shop_settings ADD CONSTRAINT chk_shop_settings_bill_style CHECK (
      receipt_style IN ('shop', 'tax')
      AND char_length(coalesce(tax_ntn, '')) <= 20
      AND char_length(coalesce(tax_strn, '')) <= 20
    );
  END IF;
END $$;
