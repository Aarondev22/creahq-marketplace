-- Temporärer Einzel-Boost (getrennt vom Pro Spotlight) und Startzeitplanung (geplanter Drop) + Pre-Save.
-- Nicht destruktiv: bestehende Produkte bleiben erhalten, alle Änderungen idempotent.

-- 1. Boost-Felder auf listings
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS boosted_until timestamptz,
  ADD COLUMN IF NOT EXISTS boosted_at timestamptz,
  ADD COLUMN IF NOT EXISTS boost_stripe_session_id text;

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

-- Darf der aktuelle Nutzer dieses Produkt merken? Nur geplante, öffentliche Produkte.
CREATE OR REPLACE FUNCTION public.can_presave_listing(_listing_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.listings l
    WHERE l.id = _listing_id
      AND l.status = 'published'
      AND l.moderation_status = 'approved'
      AND l.kind = 'digital'
      AND l.publish_at IS NOT NULL
      AND l.publish_at > now()
      AND NOT (l.pause_reason IS NOT DISTINCT FROM 'admin_paused' AND l.paused_until IS NOT NULL AND l.paused_until > now())
  );
$$;
REVOKE ALL ON FUNCTION public.can_presave_listing(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_presave_listing(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "presaves_select_own" ON public.listing_presaves;
CREATE POLICY "presaves_select_own" ON public.listing_presaves
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "presaves_insert_own" ON public.listing_presaves;
CREATE POLICY "presaves_insert_own" ON public.listing_presaves
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.can_presave_listing(listing_id));

DROP POLICY IF EXISTS "presaves_delete_own" ON public.listing_presaves;
CREATE POLICY "presaves_delete_own" ON public.listing_presaves
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, DELETE ON public.listing_presaves TO authenticated;
GRANT ALL ON public.listing_presaves TO service_role;

-- 4. Boost darf nur für veröffentlichte, freigegebene Produkte aktiv sein.
--    - Pausiert/gesperrt/offline: Boost wird zuerst entfernt (kein Fehler beim Pausieren).
--    - boost-Felder dürfen nur durch service_role/serverseitige Zahlungslogik geändert werden.
CREATE OR REPLACE FUNCTION public.guard_listing_boost()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  _is_system boolean := (
    auth.role() = 'service_role'
    OR current_user IN ('postgres', 'service_role', 'supabase_admin')
  );
  _inactive boolean;
  _requested_until timestamptz;
  _requested_at timestamptz;
BEGIN
  _requested_until := NEW.boosted_until;
  _requested_at := NEW.boosted_at;
  -- IS NOT DISTINCT FROM statt =, damit pause_reason NULL nicht das ganze Ergebnis zu NULL macht.
  _inactive :=
    NEW.status <> 'published'
    OR NEW.moderation_status <> 'approved'
    OR NEW.pause_reason IS NOT DISTINCT FROM 'seller_paused'
    OR (NEW.pause_reason IS NOT DISTINCT FROM 'admin_paused' AND NEW.paused_until IS NOT NULL AND NEW.paused_until > now());

  -- Zuerst: Pausiert/gesperrt/offline nimmt den Boost weg (vor jeder Fehlerprüfung).
  IF _inactive THEN
    NEW.boosted_until := NULL;
  END IF;

  -- clients (authenticated/anon) dürfen Boost-Felder nicht selbst setzen oder ändern.
  IF NOT _is_system THEN
    IF TG_OP = 'INSERT' THEN
      IF _requested_until IS NOT NULL OR _requested_at IS NOT NULL THEN
        RAISE EXCEPTION 'Boost kann nur über die serverseitige Zahlungslogik aktiviert werden.';
      END IF;
    ELSE
      IF _requested_until IS DISTINCT FROM OLD.boosted_until
         OR _requested_at IS DISTINCT FROM OLD.boosted_at THEN
        -- Nur das automatische Entfernen durch Pause/Offline ist erlaubt.
        -- _requested_until ist der alte Wert; das Entfernen selbst setzt NEW.boosted_until oben bereits auf NULL.
        IF NOT (_inactive AND _requested_at IS NOT DISTINCT FROM OLD.boosted_at) THEN
          RAISE EXCEPTION 'Boost kann nur über die serverseitige Zahlungslogik aktiviert werden.';
        END IF;
      END IF;
    END IF;
  END IF;

  -- Aktiver Boost nur für veröffentlichte, freigegebene Produkte.
  IF NEW.boosted_until IS NOT NULL THEN
    IF NEW.status <> 'published' OR NEW.moderation_status <> 'approved' THEN
      RAISE EXCEPTION 'Nur veröffentlichte, freigegebene Produkte können geboostet werden.';
    END IF;
    IF NEW.boosted_at IS NULL THEN
      NEW.boosted_at := now();
    END IF;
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
--    Restrictive Policies je Rolle, weil anon public.has_role() nicht ausführen darf.
DROP POLICY IF EXISTS "listing_scheduled_publish_visibility" ON public.listings;
DROP POLICY IF EXISTS "listing_scheduled_publish_visibility_anon" ON public.listings;
CREATE POLICY "listing_scheduled_publish_visibility" ON public.listings
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    publish_at IS NULL
    OR publish_at <= now()
    OR seller_id = auth.uid()
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role(auth.uid(), 'founder'::public.app_role)
  );
CREATE POLICY "listing_scheduled_publish_visibility_anon" ON public.listings
  AS RESTRICTIVE FOR SELECT TO anon
  USING (publish_at IS NULL OR publish_at <= now());

-- 5b. Admin-Pausen-Policy ebenfalls ohne has_role für anon (sonst schlägt jede anon-Abfrage fehl).
DROP POLICY IF EXISTS "listing_admin_pause_visibility" ON public.listings;
DROP POLICY IF EXISTS "listing_admin_pause_visibility_anon" ON public.listings;
CREATE POLICY "listing_admin_pause_visibility" ON public.listings
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    pause_reason IS DISTINCT FROM 'admin_paused'
    OR paused_until IS NULL
    OR paused_until <= now()
    OR seller_id = auth.uid()
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role(auth.uid(), 'founder'::public.app_role)
  );
CREATE POLICY "listing_admin_pause_visibility_anon" ON public.listings
  AS RESTRICTIVE FOR SELECT TO anon
  USING (
    pause_reason IS DISTINCT FROM 'admin_paused'
    OR paused_until IS NULL
    OR paused_until <= now()
  );

-- 6. Serverseitige Sperren vor publish_at <= now(): Datei-Infos, Gebote, Gebotshistorie.
CREATE OR REPLACE FUNCTION public.public_listing_file_info(_listing_id uuid)
RETURNS TABLE(file_name text, size_bytes bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT f.file_name,
  COALESCE(f.size_bytes, (SELECT CASE WHEN (o.metadata->>'size') ~ '^[0-9]+$' THEN (o.metadata->>'size')::bigint END FROM storage.objects o WHERE o.bucket_id='listing-files' AND o.name=f.file_path LIMIT 1))
 FROM public.listing_files f JOIN public.listings l ON l.id=f.listing_id
 WHERE f.listing_id=_listing_id AND l.status='published' AND l.moderation_status='approved'
   AND (l.publish_at IS NULL OR l.publish_at <= now()) $$;
GRANT EXECUTE ON FUNCTION public.public_listing_file_info(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.public_listing_bids(_listing_id uuid)
RETURNS TABLE (
  id uuid,
  amount_cents integer,
  created_at timestamptz,
  bidder_name text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    b.id,
    b.amount_cents,
    b.created_at,
    COALESCE(
      NULLIF(btrim(p.display_name), ''),
      CASE WHEN p.handle IS NOT NULL AND length(btrim(p.handle)) > 0 THEN '@' || p.handle ELSE 'Bieter' END
    ) AS bidder_name
  FROM public.listing_bids b
  JOIN public.listings l
    ON l.id = b.listing_id
   AND l.status = 'published'
   AND l.moderation_status = 'approved'
   AND l.pause_reason IS DISTINCT FROM 'admin_paused'
   AND (l.paused_until IS NULL OR l.paused_until <= now())
   AND (l.publish_at IS NULL OR l.publish_at <= now())
  LEFT JOIN public.profiles p ON p.id = b.bidder_id
  WHERE b.listing_id = _listing_id
  ORDER BY b.created_at DESC
  LIMIT 25;
$$;

REVOKE ALL ON FUNCTION public.public_listing_bids(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_listing_bids(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.place_listing_bid(_listing_id uuid, _amount_cents integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _listing public.listings%ROWTYPE;
  _uid uuid := auth.uid();
  _minimum integer;
  _new_ends timestamptz;
  _profile record;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'Bitte melde dich an, um zu bieten.';
  END IF;
  IF _amount_cents IS NULL OR _amount_cents < 100 OR _amount_cents > 100000000 THEN
    RAISE EXCEPTION 'Das Gebot ist ungültig.';
  END IF;

  SELECT * INTO _listing FROM public.listings WHERE id = _listing_id FOR UPDATE;
  IF NOT FOUND
    OR _listing.status <> 'published'
    OR _listing.moderation_status <> 'approved'
    OR _listing.kind <> 'digital'
    OR (_listing.pause_reason = 'admin_paused' AND _listing.paused_until > now())
  THEN
    RAISE EXCEPTION 'Diese Auktion ist nicht mehr verfügbar.';
  END IF;
  IF _listing.publish_at IS NOT NULL AND _listing.publish_at > now() THEN
    RAISE EXCEPTION 'Diese Auktion startet erst später. Gebote sind vor dem Start nicht möglich.';
  END IF;
  IF _listing.sale_type <> 'auction' THEN
    RAISE EXCEPTION 'Dieses Produkt ist keine Auktion.';
  END IF;
  IF _listing.auction_sold_at IS NOT NULL THEN
    RAISE EXCEPTION 'Diese Auktion ist bereits bezahlt und abgeschlossen.';
  END IF;
  IF _listing.seller_id = _uid THEN
    RAISE EXCEPTION 'Du kannst bei deiner eigenen Auktion nicht bieten.';
  END IF;
  IF _listing.auction_ends_at IS NULL OR _listing.auction_ends_at <= now() THEN
    RAISE EXCEPTION 'Diese Auktion ist bereits beendet.';
  END IF;

  SELECT banned, suspended_until INTO _profile FROM public.profiles WHERE id = _uid;
  IF NOT FOUND OR _profile.banned OR (_profile.suspended_until IS NOT NULL AND _profile.suspended_until > now()) THEN
    RAISE EXCEPTION 'Dein Konto ist derzeit pausiert oder gesperrt.';
  END IF;

  _minimum := CASE
    WHEN _listing.auction_current_bid_cents IS NULL
      THEN COALESCE(_listing.auction_start_cents, _listing.price_cents)
    ELSE _listing.auction_current_bid_cents + _listing.auction_min_increment_cents
  END;

  IF _amount_cents < _minimum THEN
    RAISE EXCEPTION 'Mindestgebot: % Euro.', replace(to_char(_minimum / 100.0, 'FM999999990.00'), '.', ',');
  END IF;

  INSERT INTO public.listing_bids (listing_id, bidder_id, amount_cents)
  VALUES (_listing.id, _uid, _amount_cents);

  _new_ends := _listing.auction_ends_at;
  IF _listing.auction_ends_at - now() < interval '2 minutes' THEN
    _new_ends := now() + interval '2 minutes';
  END IF;

  UPDATE public.listings
  SET auction_current_bid_cents = _amount_cents,
      auction_current_bidder_id = _uid,
      auction_ends_at = _new_ends
  WHERE id = _listing.id;

  RETURN jsonb_build_object(
    'currentBidCents', _amount_cents,
    'endsAt', _new_ends,
    'minimumNextBidCents', _amount_cents + _listing.auction_min_increment_cents
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_listing_bid(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_listing_bid(uuid, integer) TO authenticated, service_role;