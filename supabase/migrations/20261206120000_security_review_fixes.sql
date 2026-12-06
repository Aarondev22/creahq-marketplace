CREATE POLICY "active accounts read contact messages"
  ON public.contact_messages AS RESTRICTIVE
  FOR SELECT TO authenticated
  USING (public.is_account_active());

CREATE POLICY "active accounts update contact messages"
  ON public.contact_messages AS RESTRICTIVE
  FOR UPDATE TO authenticated
  USING (public.is_account_active())
  WITH CHECK (public.is_account_active());

CREATE POLICY "only founders grant founder roles"
  ON public.user_roles AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    role <> 'founder'
    OR public.has_role(auth.uid(), 'founder'::public.app_role)
  );

CREATE POLICY "only founders remove founder roles"
  ON public.user_roles AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (
    role <> 'founder'
    OR public.has_role(auth.uid(), 'founder'::public.app_role)
  );

CREATE POLICY "only founders create founder codes"
  ON public.founder_redeem_codes AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    code_type <> 'founder'
    OR public.has_role(auth.uid(), 'founder'::public.app_role)
  );

CREATE POLICY "listing file uploads respect account size limit"
  ON storage.objects AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id <> 'listing-files'
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND CASE
          WHEN COALESCE(metadata->>'size', '') ~ '^[0-9]+$' THEN
            (metadata->>'size')::bigint <= CASE
              WHEN p.is_pro AND (p.pro_expires_at IS NULL OR p.pro_expires_at > now())
                THEN 1073741824
              ELSE 262144000
            END
          ELSE false
        END
    )
  );

CREATE OR REPLACE FUNCTION public.reserve_discount_code(_code_id uuid, _order_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _code public.discount_codes%ROWTYPE;
  _reserved integer;
BEGIN
  SELECT * INTO _code
  FROM public.discount_codes
  WHERE id = _code_id
  FOR UPDATE;

  IF NOT FOUND
    OR NOT _code.active
    OR _code.kind <> 'percent'
    OR _code.amount NOT BETWEEN 1 AND 90
    OR _code.valid_from > now()
    OR (_code.valid_until IS NOT NULL AND _code.valid_until <= now())
    OR NOT (
      (_code.owner_id IS NULL AND _code.scope = 'global')
      OR (_code.owner_id IS NOT NULL AND _code.scope = 'shop')
    )
  THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.orders o
    WHERE o.id = _order_id
      AND o.discount_code_id = _code_id
      AND o.status = 'pending'
      AND (_code.owner_id IS NULL OR o.buyer_id <> _code.owner_id)
  ) THEN
    RETURN false;
  END IF;

  IF _code.owner_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.order_items oi
    WHERE oi.order_id = _order_id
      AND oi.seller_id = _code.owner_id
  ) THEN
    RETURN false;
  END IF;

  DELETE FROM public.discount_code_reservations
  WHERE expires_at <= now();

  SELECT count(*) INTO _reserved
  FROM public.discount_code_reservations
  WHERE discount_code_id = _code_id
    AND expires_at > now()
    AND order_id <> _order_id;

  IF _code.max_uses IS NOT NULL AND _code.used_count + _reserved >= _code.max_uses THEN
    RETURN false;
  END IF;

  INSERT INTO public.discount_code_reservations(order_id, discount_code_id, expires_at)
  VALUES (_order_id, _code_id, now() + interval '24 hours')
  ON CONFLICT (order_id) DO UPDATE
    SET discount_code_id = EXCLUDED.discount_code_id,
        stripe_session_id = NULL,
        expires_at = EXCLUDED.expires_at
    WHERE public.discount_code_reservations.discount_code_id = EXCLUDED.discount_code_id;

  RETURN FOUND;
END;
$$;

CREATE TABLE IF NOT EXISTS public.shop_gift_vouchers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9-]{3,40}$'),
  creator_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  initial_cents integer NOT NULL CHECK (initial_cents BETWEEN 50 AND 1000000),
  balance_cents integer NOT NULL CHECK (balance_cents >= 0 AND balance_cents <= initial_cents),
  buyer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.shop_gift_vouchers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shop_gift_vouchers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.shop_gift_vouchers TO service_role;

CREATE TABLE IF NOT EXISTS public.shop_gift_voucher_reservations (
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  voucher_id uuid NOT NULL REFERENCES public.shop_gift_vouchers(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  stripe_session_id text,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, voucher_id)
);

CREATE INDEX IF NOT EXISTS shop_gift_voucher_reservations_active_idx
  ON public.shop_gift_voucher_reservations(voucher_id, expires_at);

ALTER TABLE public.shop_gift_voucher_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shop_gift_voucher_reservations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.shop_gift_voucher_reservations TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_shop_gift_voucher(
  _voucher_id uuid,
  _order_id uuid,
  _buyer_id uuid,
  _amount_cents integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _voucher public.shop_gift_vouchers%ROWTYPE;
  _reserved integer;
BEGIN
  IF _amount_cents <= 0 THEN
    RETURN false;
  END IF;

  SELECT * INTO _voucher
  FROM public.shop_gift_vouchers
  WHERE id = _voucher_id
  FOR UPDATE;

  IF NOT FOUND
    OR NOT _voucher.active
    OR _voucher.creator_id = _buyer_id
    OR (_voucher.buyer_id IS NOT NULL AND _voucher.buyer_id <> _buyer_id)
  THEN
    RETURN false;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.orders o
    WHERE o.id = _order_id
      AND o.buyer_id = _buyer_id
      AND o.status = 'pending'
  ) OR NOT EXISTS (
    SELECT 1
    FROM public.order_items oi
    WHERE oi.order_id = _order_id
      AND oi.seller_id = _voucher.creator_id
  ) THEN
    RETURN false;
  END IF;

  DELETE FROM public.shop_gift_voucher_reservations
  WHERE voucher_id = _voucher_id
    AND expires_at <= now();

  IF _voucher.buyer_id IS NULL AND EXISTS (
    SELECT 1
    FROM public.shop_gift_voucher_reservations
    WHERE voucher_id = _voucher_id
      AND buyer_id <> _buyer_id
      AND expires_at > now()
  ) THEN
    RETURN false;
  END IF;

  SELECT COALESCE(sum(amount_cents), 0) INTO _reserved
  FROM public.shop_gift_voucher_reservations
  WHERE voucher_id = _voucher_id
    AND expires_at > now()
    AND order_id <> _order_id;

  IF _voucher.balance_cents - _reserved < _amount_cents THEN
    RETURN false;
  END IF;

  INSERT INTO public.shop_gift_voucher_reservations(
    order_id, voucher_id, buyer_id, amount_cents, expires_at
  )
  VALUES (_order_id, _voucher_id, _buyer_id, _amount_cents, now() + interval '24 hours')
  ON CONFLICT (order_id, voucher_id) DO UPDATE
    SET buyer_id = EXCLUDED.buyer_id,
        amount_cents = EXCLUDED.amount_cents,
        stripe_session_id = NULL,
        expires_at = EXCLUDED.expires_at;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_checkout_order(
  _order_id uuid,
  _stripe_session_id text,
  _amount_total integer,
  _currency text,
  _shipping_address jsonb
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
      discount_usage_recorded = (_order.discount_code_id IS NOT NULL)
  WHERE id = _order.id;

  DELETE FROM public.discount_code_reservations
  WHERE order_id = _order.id;
  DELETE FROM public.shop_gift_voucher_reservations
  WHERE order_id = _order.id;

  RETURN true;
END;
$$;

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

  DELETE FROM public.discount_code_reservations WHERE order_id = _order.id;
  DELETE FROM public.shop_gift_voucher_reservations WHERE order_id = _order.id;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_checkout_order(_order_id uuid, _stripe_session_id text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _released boolean := false;
BEGIN
  UPDATE public.orders
  SET status = 'cancelled'
  WHERE id = _order_id
    AND stripe_session_id = _stripe_session_id
    AND status = 'pending';
  _released := FOUND;

  IF _released THEN
    DELETE FROM public.discount_code_reservations WHERE order_id = _order_id;
    DELETE FROM public.shop_gift_voucher_reservations WHERE order_id = _order_id;
  END IF;

  RETURN _released;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_shop_gift_voucher(uuid, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_free_checkout_order(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_shop_gift_voucher(uuid, uuid, uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_free_checkout_order(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.force_seller_listings_into_moderation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role'
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role(auth.uid(), 'founder'::public.app_role)
  THEN
    RETURN NEW;
  END IF;

  NEW.status := 'draft';
  NEW.moderation_status := 'pending';
  NEW.moderation_note := NULL;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS force_seller_listings_into_moderation ON public.listings;
CREATE TRIGGER force_seller_listings_into_moderation
BEFORE INSERT OR UPDATE ON public.listings
FOR EACH ROW
EXECUTE FUNCTION public.force_seller_listings_into_moderation();

CREATE POLICY "no chat with blocked users"
  ON public.conversations AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    NOT EXISTS (
      SELECT 1
      FROM public.user_blocks b
      WHERE (b.blocker_id = auth.uid() AND b.blocked_id IN (buyer_id, seller_id))
         OR (b.blocked_id = auth.uid() AND b.blocker_id IN (buyer_id, seller_id))
    )
  );

CREATE POLICY "no messages between blocked users"
  ON public.messages AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (
    NOT EXISTS (
      SELECT 1
      FROM public.conversations c
      JOIN public.user_blocks b
        ON (
          (b.blocker_id = c.buyer_id AND b.blocked_id = c.seller_id)
          OR (b.blocker_id = c.seller_id AND b.blocked_id = c.buyer_id)
        )
      WHERE c.id = conversation_id
    )
  );
