-- Steuerstatus (Plattform & Verkäufer), Käuferland auf Bestellungen
-- und atomarer Bestandsabbau nach bestätigter Zahlung.

-- 1. Plattform-Steuerstatus (Default: Kleinunternehmer nach § 19 UStG)
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS platform_tax_mode text NOT NULL DEFAULT 'kleinunternehmer';

ALTER TABLE public.platform_settings DROP CONSTRAINT IF EXISTS platform_settings_platform_tax_mode_check;
ALTER TABLE public.platform_settings
  ADD CONSTRAINT platform_settings_platform_tax_mode_check
  CHECK (platform_tax_mode IN ('kleinunternehmer', 'regular'));

REVOKE ALL ON public.platform_settings FROM anon, authenticated;
GRANT SELECT (id, physical_enabled, updated_at, hero_slides, moderation_mode, platform_tax_mode)
  ON public.platform_settings TO anon, authenticated;

-- 2. Verkäufer-Steuerstatus (Pflicht vor dem ersten Produkt)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS tax_status text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_tax_status_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_tax_status_check
  CHECK (tax_status IS NULL OR tax_status IN ('kleinunternehmer', 'business'));

-- 3. Käuferland aus der Stripe-Session (für EU/Drittland-Auswertung)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS buyer_country text;

-- 4. Bestätigte Zahlung: Käuferland speichern und Bestand atomar um qty reduzieren.
--    Die Funktion wird nur beim Übergang pending -> paid ausgeführt, daher sinkt der
--    Bestand pro Bestellung genau einmal und nie unter 0.
DROP FUNCTION IF EXISTS public.finalize_checkout_order(UUID, TEXT, INTEGER, TEXT, JSONB);

CREATE OR REPLACE FUNCTION public.finalize_checkout_order(
  _order_id uuid,
  _stripe_session_id text,
  _amount_total integer,
  _currency text,
  _shipping_address jsonb,
  _buyer_country text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _order public.orders%ROWTYPE;
BEGIN
  SELECT * INTO _order
  FROM public.orders
  WHERE id = _order_id
  FOR UPDATE;

  IF NOT FOUND OR _order.stripe_session_id IS DISTINCT FROM _stripe_session_id THEN
    RETURN false;
  END IF;

  IF _order.total_cents <> _amount_total
    OR lower(_order.currency) <> lower(_currency)
  THEN
    RETURN false;
  END IF;

  IF _order.status IN ('paid', 'fulfilled') THEN
    RETURN true;
  END IF;

  IF _order.status <> 'pending' THEN
    RETURN false;
  END IF;

  IF _order.discount_code_id IS NOT NULL AND NOT _order.discount_usage_recorded
    AND NOT EXISTS (
      SELECT 1
      FROM public.discount_code_reservations
      WHERE order_id = _order.id
        AND discount_code_id = _order.discount_code_id
        AND stripe_session_id = _stripe_session_id
      FOR UPDATE
    )
  THEN
    RETURN false;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.shop_gift_voucher_reservations r
    LEFT JOIN public.shop_gift_vouchers v ON v.id = r.voucher_id
    WHERE r.order_id = _order.id
      AND (r.stripe_session_id IS DISTINCT FROM _stripe_session_id
        OR r.expires_at <= now()
        OR v.id IS NULL
        OR v.balance_cents < r.amount_cents
        OR (v.buyer_id IS NOT NULL AND v.buyer_id <> r.buyer_id))
  ) THEN
    RETURN false;
  END IF;

  IF _order.discount_code_id IS NOT NULL AND NOT _order.discount_usage_recorded THEN
    UPDATE public.discount_codes
    SET used_count = used_count + 1
    WHERE id = _order.discount_code_id;
  END IF;

  UPDATE public.shop_gift_vouchers v
  SET balance_cents = v.balance_cents - r.amount_cents,
      buyer_id = COALESCE(v.buyer_id, r.buyer_id),
      active = (v.balance_cents - r.amount_cents) > 0
  FROM public.shop_gift_voucher_reservations r
  WHERE r.order_id = _order.id
    AND v.id = r.voucher_id;

  UPDATE public.orders
  SET status = 'paid',
      shipping_address = _shipping_address,
      buyer_country = COALESCE(NULLIF(_buyer_country, ''), buyer_country),
      discount_usage_recorded = (_order.discount_code_id IS NOT NULL)
  WHERE id = _order.id;

  UPDATE public.listings l
  SET stock = GREATEST(0, l.stock - oi.qty)
  FROM public.order_items oi
  WHERE oi.order_id = _order.id
    AND oi.listing_id = l.id
    AND l.stock IS NOT NULL;

  DELETE FROM public.discount_code_reservations
  WHERE order_id = _order.id;
  DELETE FROM public.shop_gift_voucher_reservations
  WHERE order_id = _order.id;

  RETURN true;
END;
$$;

-- 5. Kostenloser Checkout (0,00 €) reduziert den Bestand ebenfalls.
CREATE OR REPLACE FUNCTION public.complete_free_checkout_order(_order_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _order public.orders%ROWTYPE;
BEGIN
  SELECT * INTO _order
  FROM public.orders
  WHERE id = _order_id
  FOR UPDATE;

  IF NOT FOUND OR _order.status <> 'pending' OR _order.total_cents <> 0
    OR _order.stripe_session_id IS NOT NULL
  THEN
    RETURN false;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.order_items oi
    JOIN public.listings l ON l.id = oi.listing_id
    WHERE oi.order_id = _order.id
      AND l.stock IS NOT NULL
      AND l.stock < oi.qty
  ) THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.order_items WHERE order_id = _order.id
  ) OR (
    SELECT COALESCE(sum(unit_price_cents * qty + shipping_cents), 0)
    FROM public.order_items
    WHERE order_id = _order.id
  ) <> _order.total_cents THEN
    RETURN false;
  END IF;

  IF _order.discount_code_id IS NOT NULL AND NOT _order.discount_usage_recorded
    AND NOT EXISTS (
      SELECT 1
      FROM public.discount_code_reservations
      WHERE order_id = _order.id
        AND discount_code_id = _order.discount_code_id
        AND stripe_session_id IS NULL
      FOR UPDATE
    )
  THEN
    RETURN false;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.shop_gift_voucher_reservations r
    LEFT JOIN public.shop_gift_vouchers v ON v.id = r.voucher_id
    WHERE r.order_id = _order.id
      AND (r.stripe_session_id IS NOT NULL
        OR r.expires_at <= now()
        OR v.id IS NULL
        OR v.balance_cents < r.amount_cents
        OR (v.buyer_id IS NOT NULL AND v.buyer_id <> r.buyer_id))
  ) THEN
    RETURN false;
  END IF;

  IF _order.discount_code_id IS NOT NULL AND NOT _order.discount_usage_recorded THEN
    UPDATE public.discount_codes
    SET used_count = used_count + 1
    WHERE id = _order.discount_code_id;
  END IF;

  UPDATE public.shop_gift_vouchers v
  SET balance_cents = v.balance_cents - r.amount_cents,
      buyer_id = COALESCE(v.buyer_id, r.buyer_id),
      active = (v.balance_cents - r.amount_cents) > 0
  FROM public.shop_gift_voucher_reservations r
  WHERE r.order_id = _order.id
    AND v.id = r.voucher_id;

  UPDATE public.orders
  SET status = 'paid',
      discount_usage_recorded = (_order.discount_code_id IS NOT NULL)
  WHERE id = _order.id;

  UPDATE public.listings l
  SET stock = GREATEST(0, l.stock - oi.qty)
  FROM public.order_items oi
  WHERE oi.order_id = _order.id
    AND oi.listing_id = l.id
    AND l.stock IS NOT NULL;

  DELETE FROM public.discount_code_reservations WHERE order_id = _order.id;
  DELETE FROM public.shop_gift_voucher_reservations WHERE order_id = _order.id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_checkout_order(UUID, TEXT, INTEGER, TEXT, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_checkout_order(UUID, TEXT, INTEGER, TEXT, JSONB, TEXT) TO service_role;
REVOKE ALL ON FUNCTION public.complete_free_checkout_order(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_free_checkout_order(uuid) TO service_role;

INSERT INTO public.platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
