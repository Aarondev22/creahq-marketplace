-- Pro-Speicher-Add-on, Produkt-Lebenszyklus und Shop-Code-Pause.
-- Nicht destruktiv: bestehende Daten und Spalten bleiben erhalten.

-- 1. Pro-Speicher-Add-on: Schritte à 20 GB, nur bei aktivem Pro wirksam.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS extra_storage_steps integer NOT NULL DEFAULT 0;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_extra_storage_steps_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_extra_storage_steps_check
  CHECK (extra_storage_steps >= 0 AND extra_storage_steps <= 20);

-- 2. Shop-Code wird bei Pro-Ende nur pausiert, nicht gelöscht.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS shop_code_paused_at timestamptz;

-- 3. Lebenszyklus von Produkten: Pause-Grund und Reset-Zeitpunkt.
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS pause_reason text;

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS lifecycle_reset_at timestamptz;

ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS listings_pause_reason_check;
ALTER TABLE public.listings
  ADD CONSTRAINT listings_pause_reason_check
  CHECK (pause_reason IS NULL OR pause_reason IN ('seller_paused', 'admin_paused', 'storage_limit', 'inactivity', 'shop_code'));

-- 4. Lebenszyklus-Hinweis: Produkte mit mindestens einem Verkauf können nie
--    automatisch gelöscht werden. Serverseitige Schutzfunktion für Aufrufer.
CREATE OR REPLACE FUNCTION public.listing_has_sales(_listing_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE oi.listing_id = _listing_id
      AND o.status IN ('paid', 'fulfilled')
  );
$$;

REVOKE ALL ON FUNCTION public.listing_has_sales(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.listing_has_sales(uuid) TO service_role;

-- 5. Schutz: Shop-Code bleibt gespeichert, wenn Pro endet, und wird als pausiert markiert.
CREATE OR REPLACE FUNCTION public.pause_shop_code_on_pro_end()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
    AND OLD.is_pro = true
    AND (
      NEW.is_pro = false
      OR (NEW.pro_expires_at IS NOT NULL AND NEW.pro_expires_at <= now())
    )
    AND NEW.shop_code_paused_at IS NULL
    AND NEW.shop_theme IS NOT NULL
    AND (
      coalesce(NEW.shop_theme->>'customHtml', '') <> ''
      OR coalesce(NEW.shop_theme->>'customCss', '') <> ''
    )
  THEN
    NEW.shop_code_paused_at := now();
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.is_pro = true
    AND (NEW.pro_expires_at IS NULL OR NEW.pro_expires_at > now())
  THEN
    NEW.shop_code_paused_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pause_shop_code_on_pro_end ON public.profiles;
CREATE TRIGGER pause_shop_code_on_pro_end
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.pause_shop_code_on_pro_end();
