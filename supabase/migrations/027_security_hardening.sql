-- ============================================================
-- Migration 027: security hardening
--
-- * login_attempts: the app counts failed logins and blocks guessing
--   (5 wrong passwords per email or 30 per network in 15 minutes).
--   Only the server (service role) can read or write it.
-- * A suspended or deactivated shop cannot add, change or delete records,
--   even with a stolen login used outside the app.
-- * Two admin cleanup functions get a fixed search_path.
-- Safe to re-run. Deletes nothing.
-- ============================================================

CREATE TABLE IF NOT EXISTS login_attempts (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL,
  ip TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_email ON login_attempts (email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip ON login_attempts (ip, created_at DESC);
ALTER TABLE login_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON login_attempts FROM anon, authenticated;
REVOKE ALL ON SEQUENCE login_attempts_id_seq FROM anon, authenticated;

CREATE OR REPLACE FUNCTION enforce_shop_active()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shop UUID;
BEGIN
  IF auth.uid() IS NULL OR is_super_admin() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_OP = 'DELETE' THEN v_shop := OLD.shop_id; ELSE v_shop := NEW.shop_id; END IF;
  IF EXISTS (SELECT 1 FROM shops WHERE id = v_shop AND (status <> 'active' OR deleted_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'This shop is suspended. Please contact ShopFlow support.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
REVOKE ALL ON FUNCTION enforce_shop_active() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['sales', 'sale_items', 'payments', 'purchases', 'purchase_items', 'products',
    'imei_records', 'customers', 'suppliers', 'expenses', 'day_closings', 'shop_settings', 'shop_users'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = t AND column_name = 'shop_id') THEN
      EXECUTE format('DROP TRIGGER IF EXISTS enforce_%1$s_shop_active ON %1$I', t);
      EXECUTE format('CREATE TRIGGER enforce_%1$s_shop_active BEFORE INSERT OR UPDATE OR DELETE ON %1$I FOR EACH ROW EXECUTE FUNCTION enforce_shop_active()', t);
    END IF;
  END LOOP;
END $$;

DO $$
BEGIN
  IF to_regprocedure('public._delete_shop_permanently_impl(uuid)') IS NOT NULL THEN
    ALTER FUNCTION public._delete_shop_permanently_impl(uuid) SET search_path = public;
  END IF;
  IF to_regprocedure('public.purge_expired_trashed_shops()') IS NOT NULL THEN
    ALTER FUNCTION public.purge_expired_trashed_shops() SET search_path = public;
  END IF;
END $$;
