-- Marktplatz-Erweiterungen: Lizenzstufen, Order-Bump, Lizenzschlüssel, verifizierte Bewertungen.
-- Enthält außerdem die fehlenden Kontakt- und Impressum-Spalten für die Live-Datenbank.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS shop_imprint text;

ALTER TABLE public.contact_messages
  ADD COLUMN IF NOT EXISTS sender_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL;

DROP POLICY IF EXISTS "anyone can send contact message" ON public.contact_messages;
CREATE POLICY "anyone can send contact message"
  ON public.contact_messages FOR INSERT TO anon, authenticated
  WITH CHECK (
    (sender_id IS NULL AND conversation_id IS NULL)
    OR (
      auth.uid() = sender_id
      AND (
        conversation_id IS NULL
        OR EXISTS (
          SELECT 1
          FROM public.conversations c
          WHERE c.id = conversation_id
            AND c.buyer_id = auth.uid()
        )
      )
    )
  );

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS has_commercial_license boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS commercial_price_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS order_bump_listing_id uuid REFERENCES public.listings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS generates_license_key boolean NOT NULL DEFAULT false;

ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS listings_commercial_price_check;
ALTER TABLE public.listings
  ADD CONSTRAINT listings_commercial_price_check CHECK (commercial_price_cents >= 0);
ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS listings_order_bump_not_self;
ALTER TABLE public.listings
  ADD CONSTRAINT listings_order_bump_not_self CHECK (order_bump_listing_id IS NULL OR order_bump_listing_id <> id);

CREATE INDEX IF NOT EXISTS listings_order_bump_listing_idx
  ON public.listings(order_bump_listing_id)
  WHERE order_bump_listing_id IS NOT NULL;

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS license_type text NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS license_key text;

ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS order_items_license_type_check;
ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_license_type_check CHECK (license_type IN ('standard', 'commercial'));

CREATE UNIQUE INDEX IF NOT EXISTS order_items_license_key_unique
  ON public.order_items(license_key)
  WHERE license_key IS NOT NULL;

ALTER TABLE public.listing_subscriptions
  ADD COLUMN IF NOT EXISTS license_type text NOT NULL DEFAULT 'standard';
ALTER TABLE public.listing_subscriptions DROP CONSTRAINT IF EXISTS listing_subscriptions_license_type_check;
ALTER TABLE public.listing_subscriptions
  ADD CONSTRAINT listing_subscriptions_license_type_check CHECK (license_type IN ('standard', 'commercial'));

-- Lizenzschlüssel im Format CREA-XXXX-XXXX-XXXX (ohne I, O, 0, 1).
CREATE OR REPLACE FUNCTION public.generate_license_key()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := 'CREA';
  entropy bytea := decode(md5(gen_random_uuid()::text || gen_random_uuid()::text), 'hex');
  group_index integer;
  char_index integer;
BEGIN
  FOR group_index IN 1..3 LOOP
    result := result || '-';
    FOR char_index IN 1..4 LOOP
      result := result || substr(
        chars,
        1 + (get_byte(entropy, (group_index - 1) * 4 + (char_index - 1)) % length(chars)),
        1
      );
    END LOOP;
  END LOOP;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_license_key() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_license_key() TO service_role;

-- Abo-Rechnungen übernehmen Lizenzstufe und erzeugen bei Bedarf einen Lizenzschlüssel.
CREATE OR REPLACE FUNCTION public.record_listing_subscription_invoice(
  _subscription_id uuid,
  _stripe_invoice_id text,
  _stripe_subscription_id text,
  _amount_paid integer,
  _currency text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _subscription public.listing_subscriptions%ROWTYPE;
  _existing_order public.orders%ROWTYPE;
  _order_id uuid;
  _title text;
  _generates_key boolean;
  _expected_amount integer;
BEGIN
  IF _stripe_invoice_id IS NULL OR length(_stripe_invoice_id) = 0
    OR _amount_paid < 0 OR _currency IS NULL
  THEN
    RETURN NULL;
  END IF;

  SELECT * INTO _subscription
  FROM public.listing_subscriptions
  WHERE id = _subscription_id
    AND stripe_subscription_id = _stripe_subscription_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO _existing_order
  FROM public.orders
  WHERE stripe_invoice_id = _stripe_invoice_id;
  IF FOUND THEN
    IF _existing_order.listing_subscription_id = _subscription.id THEN
      RETURN _existing_order.id;
    END IF;
    RETURN NULL;
  END IF;

  _expected_amount := _subscription.unit_price_cents + _subscription.buyer_protection_cents;
  IF _amount_paid <> _expected_amount
    OR lower(_subscription.currency) <> lower(_currency)
  THEN
    RETURN NULL;
  END IF;

  SELECT title, generates_license_key INTO _title, _generates_key
  FROM public.listings
  WHERE id = _subscription.listing_id
    AND seller_id = _subscription.seller_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.orders (
    buyer_id, total_cents, shipping_cents, currency, status,
    stripe_invoice_id, listing_subscription_id,
    download_consent_at, download_consent_version
  )
  VALUES (
    _subscription.buyer_id, _amount_paid, 0, lower(_currency), 'pending',
    _stripe_invoice_id, _subscription.id, now(), '2026-12-subscription-v1'
  )
  RETURNING id INTO _order_id;

  INSERT INTO public.order_items (
    order_id, listing_id, seller_id, unit_price_cents, shipping_cents, qty, title_snapshot,
    license_type, license_key
  )
  VALUES (
    _order_id, _subscription.listing_id, _subscription.seller_id,
    _subscription.unit_price_cents, 0, 1, _title,
    _subscription.license_type,
    CASE WHEN _generates_key THEN public.generate_license_key() ELSE NULL END
  );

  UPDATE public.orders SET status = 'paid' WHERE id = _order_id;
  RETURN _order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_listing_subscription_invoice(uuid, text, text, integer, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_listing_subscription_invoice(uuid, text, text, integer, text)
  TO service_role;

-- Öffentliche Bewertungsliste mit Name, Avatar und Kennzeichnung "Verifizierter Kauf".
CREATE OR REPLACE FUNCTION public.public_listing_reviews(_listing_id uuid)
RETURNS TABLE (
  id uuid,
  order_id uuid,
  listing_id uuid,
  seller_id uuid,
  buyer_id uuid,
  rating integer,
  body text,
  created_at timestamptz,
  reviewer_name text,
  reviewer_avatar text,
  verified_purchase boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    r.id,
    r.order_id,
    r.listing_id,
    r.seller_id,
    r.buyer_id,
    r.rating,
    r.body,
    r.created_at,
    COALESCE(
      NULLIF(btrim(p.display_name), ''),
      CASE WHEN p.handle IS NOT NULL AND length(btrim(p.handle)) > 0 THEN '@' || p.handle ELSE 'Käufer' END
    ) AS reviewer_name,
    p.avatar_url AS reviewer_avatar,
    EXISTS (
      SELECT 1
      FROM public.orders o
      JOIN public.order_items oi ON oi.order_id = o.id
      WHERE o.id = r.order_id
        AND o.buyer_id = r.buyer_id
        AND oi.listing_id = r.listing_id
        AND o.status IN ('paid', 'fulfilled')
    ) AS verified_purchase
  FROM public.reviews r
  LEFT JOIN public.profiles p ON p.id = r.buyer_id
  WHERE r.listing_id = _listing_id
  ORDER BY r.created_at DESC
  LIMIT 50;
$$;

GRANT EXECUTE ON FUNCTION public.public_listing_reviews(uuid) TO anon, authenticated, service_role;
