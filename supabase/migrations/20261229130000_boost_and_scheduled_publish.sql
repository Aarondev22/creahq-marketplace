-- Temporärer Einzel-Boost (getrennt vom Pro Spotlight) und Startzeitplanung (geplanter Drop) + Pre-Save.
-- Nicht destruktiv: bestehende Produkte bleiben erhalten, alle Änderungen idempotent.

-- 1. Boost-Felder auf listings
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS boosted_until timestamptz,
  ADD COLUMN IF NOT EXISTS boosted_at timestamptz;

CREATE INDEX IF NOT EXISTS listings_boosted_until_idx
  ON public.listings (boosted_until)
  WHERE boosted_until IS NOT NULL;

-- 2. Geplanter Drop
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS publish_at timestamptz;

CREATE INDEX IF NOT EXISTS listings_publish_at_idx
  ON public.listings (publish_at)
  WHERE publish_at IS NOT NULL;

-- 3. Pre-Save (Merken) Tabelle
CREATE TABLE IF NOT EXISTS public.listing_presaves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, listing_id)
);

CREATE INDEX IF NOT EXISTS listing_presaves_listing_idx ON public.listing_presaves (listing_id);
CREATE INDEX IF NOT EXISTS listing_presaves_user_idx ON public.listing_presaves (user_id);

ALTER TABLE public.listing_presaves ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "presaves_select_own" ON public.listing_presaves;
CREATE POLICY "presaves_select_own" ON public.listing_presaves
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "presaves_insert_own" ON public.listing_presaves;
CREATE POLICY "presaves_insert_own" ON public.listing_presaves
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "presaves_delete_own" ON public.listing_presaves;
CREATE POLICY "presaves_delete_own" ON public.listing_presaves
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, DELETE ON public.listing_presaves TO authenticated;
GRANT ALL ON public.listing_presaves TO service_role;

-- 4. Boost darf nur für veröffentlichte, freigegebene Produkte aktiv sein:
--    Trigger verhindert Boost auf nicht-öffentlichen/abgelehnten Produkten.
CREATE OR REPLACE FUNCTION public.guard_listing_boost()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.boosted_until IS NOT NULL THEN
    IF NEW.status <> 'published' OR NEW.moderation_status <> 'approved' THEN
      RAISE EXCEPTION 'Nur veröffentlichte, freigegebene Produkte können geboostet werden.';
    END IF;
    IF NEW.boosted_at IS NULL THEN
      NEW.boosted_at := now();
    END IF;
  END IF;
  -- Wenn pausiert/gesperrt/offline: Boost sofort ausblenden
  IF NEW.status <> 'published' OR NEW.moderation_status <> 'approved'
     OR (NEW.pause_reason = 'admin_paused' AND NEW.paused_until > now()) THEN
    NEW.boosted_until := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS listings_guard_boost ON public.listings;
CREATE TRIGGER listings_guard_boost
  BEFORE INSERT OR UPDATE ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.guard_listing_boost();

-- 5. Geplanter Drop: publish_at in der Zukunft hält das Produkt aus öffentlichen Abfragen.
--    (Serverseitige Prüfung: publish_at IS NULL OR publish_at <= now())
--    Restrictive Policy für anon/authenticated:
DROP POLICY IF EXISTS "listing_scheduled_publish_visibility" ON public.listings;
CREATE POLICY "listing_scheduled_publish_visibility"
  AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (
    publish_at IS NULL
    OR publish_at <= now()
    OR seller_id = auth.uid()
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role(auth.uid(), 'founder'::public.app_role)
  );