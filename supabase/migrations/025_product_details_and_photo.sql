-- ============================================================
-- Migration 025: product photo and phone details
--
-- A product can have a photo and the details shopkeepers write on the
-- bill: storage, RAM, colour, PTA status, condition and warranty.
-- The Invoice Form fills these in automatically when the item is picked.
-- All optional. Safe to re-run. Deletes nothing.
-- ============================================================

ALTER TABLE products ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS storage TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS ram TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS color TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS pta_status TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS condition TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS warranty TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS notes TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_details') THEN
    ALTER TABLE products ADD CONSTRAINT chk_products_details CHECK (
      (pta_status IS NULL OR pta_status IN ('pta', 'non_pta', 'jv'))
      AND (condition IS NULL OR condition IN ('new', 'used', 'refurbished'))
      AND char_length(coalesce(image_url, '')) <= 500
      AND char_length(coalesce(storage, '')) <= 20
      AND char_length(coalesce(ram, '')) <= 20
      AND char_length(coalesce(color, '')) <= 40
      AND char_length(coalesce(warranty, '')) <= 60
      AND char_length(coalesce(notes, '')) <= 500
    );
  END IF;
END $$;
