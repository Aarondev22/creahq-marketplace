-- Auktionen als Verkaufsformat für digitale Produkte.
-- Monatliche Produkt-Abos können nicht mehr neu angelegt werden (bestehende bleiben lesbar).

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS sale_type text NOT NULL DEFAULT 'fixed',
  ADD COLUMN IF NOT EXISTS auction_start_cents integer,
  ADD COLUMN IF NOT EXISTS auction_min_increment_cents integer NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS auction_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS auction_current_bid_cents integer,
  ADD COLUMN IF NOT EXISTS auction_current_bidder_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS auction_sold_at timestamptz;

ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS listings_sale_type_check;
ALTER TABLE public.listings
  ADD CONSTRAINT listings_sale_type_check CHECK (sale_type IN ('fixed', 'auction'));

ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS listings_auction_setup_check;
ALTER TABLE public.listings
  ADD CONSTRAINT listings_auction_setup_check CHECK (
    sale_type <> 'auction'
    OR (
      auction_start_cents IS NOT NULL
      AND auction_start_cents >= 100
      AND auction_ends_at IS NOT NULL
      AND auction_min_increment_cents >= 50
    )
  );

CREATE INDEX IF NOT EXISTS listings_auction_ends_idx
  ON public.listings(auction_ends_at)
  WHERE sale_type = 'auction' AND auction_ends_at IS NOT NULL;

-- Gebote: lesbar nur für den Bieter selbst (eigene Gebote); öffentliche Historie über RPC.
CREATE TABLE IF NOT EXISTS public.listing_bids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  bidder_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount_cents integer NOT NULL CHECK (amount_cents >= 100),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Pro Auktion darf es höchstens eine offene oder bezahlte Bestellung geben.
-- Das verhindert doppelte Checkouts und doppelte Belastungen in parallelen Anfragen.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS auction_listing_id uuid REFERENCES public.listings(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS orders_one_active_auction_idx
  ON public.orders(auction_listing_id)
  WHERE auction_listing_id IS NOT NULL AND status IN ('pending', 'paid', 'fulfilled');

CREATE INDEX IF NOT EXISTS listing_bids_listing_created_idx
  ON public.listing_bids(listing_id, created_at DESC);
CREATE INDEX IF NOT EXISTS listing_bids_bidder_created_idx
  ON public.listing_bids(bidder_id, created_at DESC);

GRANT SELECT ON public.listing_bids TO authenticated;
GRANT ALL ON public.listing_bids TO service_role;
ALTER TABLE public.listing_bids ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bidders read own bids" ON public.listing_bids;
CREATE POLICY "bidders read own bids"
  ON public.listing_bids FOR SELECT TO authenticated
  USING (auth.uid() = bidder_id);

-- Monatliche Produkt-Abos nicht mehr neu anlegen oder umstellen.
CREATE OR REPLACE FUNCTION public.block_monthly_listing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.billing_interval = 'monthly' THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'Monatliche Produkt-Abos werden nicht mehr angeboten. Wähle Einmaliger Kauf oder Auktion.';
    END IF;
    IF OLD.billing_interval IS DISTINCT FROM 'monthly' THEN
      RAISE EXCEPTION 'Monatliche Produkt-Abos werden nicht mehr angeboten. Wähle Einmaliger Kauf oder Auktion.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS listings_block_monthly ON public.listings;
CREATE TRIGGER listings_block_monthly
  BEFORE INSERT OR UPDATE OF billing_interval ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.block_monthly_listing();

-- Auktions-Zustand darf nur über das Gebots-RPC oder service_role geändert werden.
CREATE OR REPLACE FUNCTION public.prevent_auction_state_tampering()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  _is_system boolean := (
    auth.role() = 'service_role'
    OR current_user IN ('postgres', 'service_role', 'supabase_admin')
    OR current_setting('creahq.allow_auction_update', true) = 'on'
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role(auth.uid(), 'founder'::public.app_role)
  );
BEGIN
  IF TG_OP <> 'UPDATE' OR _is_system THEN
    RETURN NEW;
  END IF;
  IF NEW.auction_current_bid_cents IS DISTINCT FROM OLD.auction_current_bid_cents
    OR NEW.auction_current_bidder_id IS DISTINCT FROM OLD.auction_current_bidder_id
    OR NEW.auction_ends_at IS DISTINCT FROM OLD.auction_ends_at
    OR NEW.auction_sold_at IS DISTINCT FROM OLD.auction_sold_at
    OR NEW.auction_start_cents IS DISTINCT FROM OLD.auction_start_cents
    OR (
      OLD.auction_current_bid_cents IS NOT NULL
      AND (
        NEW.sale_type IS DISTINCT FROM OLD.sale_type
        OR NEW.auction_min_increment_cents IS DISTINCT FROM OLD.auction_min_increment_cents
        OR NEW.billing_interval IS DISTINCT FROM OLD.billing_interval
      )
    )
  THEN
    RAISE EXCEPTION 'Auktionsdaten können nur über aktive Gebote geändert werden.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS listings_prevent_auction_tampering ON public.listings;
CREATE TRIGGER listings_prevent_auction_tampering
  BEFORE UPDATE ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.prevent_auction_state_tampering();

-- Atomares Gebot: sperrt das Produkt, prüft alles serverseitig und verlängert bei Bedarf (Anti-Sniping).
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
  THEN
    RAISE EXCEPTION 'Diese Auktion ist nicht mehr verfügbar.';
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
    RAISE EXCEPTION 'Mindestgebot: % Euro.', to_char(_minimum / 100.0, 'FM999999990.00');
  END IF;

  INSERT INTO public.listing_bids (listing_id, bidder_id, amount_cents)
  VALUES (_listing.id, _uid, _amount_cents);

  _new_ends := _listing.auction_ends_at;
  IF _listing.auction_ends_at - now() < interval '2 minutes' THEN
    _new_ends := now() + interval '2 minutes';
  END IF;

  PERFORM set_config('creahq.allow_auction_update', 'on', true);
  UPDATE public.listings
  SET auction_current_bid_cents = _amount_cents,
      auction_current_bidder_id = _uid,
      auction_ends_at = _new_ends
  WHERE id = _listing.id;
  PERFORM set_config('creahq.allow_auction_update', '', true);

  RETURN jsonb_build_object(
    'currentBidCents', _amount_cents,
    'endsAt', _new_ends,
    'minimumNextBidCents', _amount_cents + _listing.auction_min_increment_cents
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_listing_bid(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_listing_bid(uuid, integer) TO authenticated, service_role;

-- Öffentliche Gebotshistorie ohne sensible Nutzer-IDs (nur Anzeigename/Kürzel).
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
  LEFT JOIN public.profiles p ON p.id = b.bidder_id
  WHERE b.listing_id = _listing_id
  ORDER BY b.created_at DESC
  LIMIT 25;
$$;

REVOKE ALL ON FUNCTION public.public_listing_bids(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_listing_bids(uuid) TO anon, authenticated, service_role;

-- Bezahlte Auktionen werden als abgeschlossen markiert, sobald die Bestellung bezahlt ist.
CREATE OR REPLACE FUNCTION public.mark_auction_listing_sold()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IN ('paid', 'fulfilled') AND OLD.status NOT IN ('paid', 'fulfilled') THEN
    PERFORM set_config('creahq.allow_auction_update', 'on', true);
    UPDATE public.listings l
    SET auction_sold_at = now()
    WHERE l.sale_type = 'auction'
      AND l.auction_sold_at IS NULL
      AND l.id IN (SELECT listing_id FROM public.order_items WHERE order_id = NEW.id);
    PERFORM set_config('creahq.allow_auction_update', '', true);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_mark_auction_sold ON public.orders;
CREATE TRIGGER orders_mark_auction_sold
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.mark_auction_listing_sold();
