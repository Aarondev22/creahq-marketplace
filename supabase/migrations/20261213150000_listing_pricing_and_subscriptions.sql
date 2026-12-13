ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS price_model text NOT NULL DEFAULT 'fixed',
  ADD COLUMN IF NOT EXISTS billing_interval text NOT NULL DEFAULT 'one_time';

ALTER TABLE public.listings
  ADD CONSTRAINT listings_price_model_check CHECK (price_model IN ('fixed', 'pwyw')),
  ADD CONSTRAINT listings_billing_interval_check CHECK (billing_interval IN ('one_time', 'monthly')),
  ADD CONSTRAINT listings_monthly_minimum_check CHECK (billing_interval <> 'monthly' OR price_cents >= 100);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS stripe_invoice_id text UNIQUE,
  ADD COLUMN IF NOT EXISTS listing_subscription_id uuid;

CREATE TABLE public.listing_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  stripe_subscription_id text UNIQUE,
  stripe_checkout_session_id text UNIQUE,
  stripe_customer_id text,
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 100),
  buyer_protection_cents integer NOT NULL CHECK (buyer_protection_cents >= 0),
  currency text NOT NULL DEFAULT 'eur',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused')),
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (buyer_id <> seller_id)
);

ALTER TABLE public.orders
  ADD CONSTRAINT orders_listing_subscription_id_fkey
  FOREIGN KEY (listing_subscription_id) REFERENCES public.listing_subscriptions(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX listing_subscriptions_one_current_per_buyer_listing
  ON public.listing_subscriptions (buyer_id, listing_id)
  WHERE status IN ('pending', 'trialing', 'active', 'past_due', 'unpaid', 'paused');
CREATE INDEX listing_subscriptions_buyer_created_idx
  ON public.listing_subscriptions (buyer_id, created_at DESC);

GRANT SELECT ON public.listing_subscriptions TO authenticated;
GRANT ALL ON public.listing_subscriptions TO service_role;
ALTER TABLE public.listing_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY buyers_read_own_listing_subscriptions
  ON public.listing_subscriptions FOR SELECT TO authenticated
  USING (auth.uid() = buyer_id);
CREATE TRIGGER listing_subscriptions_updated_at
  BEFORE UPDATE ON public.listing_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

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

  SELECT title INTO _title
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
    order_id, listing_id, seller_id, unit_price_cents, shipping_cents, qty, title_snapshot
  )
  VALUES (
    _order_id, _subscription.listing_id, _subscription.seller_id,
    _subscription.unit_price_cents, 0, 1, _title
  );

  UPDATE public.orders SET status = 'paid' WHERE id = _order_id;
  RETURN _order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_listing_subscription_invoice(uuid, text, text, integer, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_listing_subscription_invoice(uuid, text, text, integer, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.record_paid_fees()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  item record;
  pro boolean;
  sales integer;
  rate integer;
  fee integer;
BEGIN
  IF NEW.status IN ('paid', 'fulfilled') AND OLD.status = 'pending' THEN
    NEW.paid_at := now();
    FOR item IN
      SELECT * FROM public.order_items WHERE order_id = NEW.id ORDER BY seller_id, id
    LOOP
      PERFORM pg_advisory_xact_lock(hashtext('fees:' || item.seller_id::text)::bigint);
      SELECT is_pro AND (pro_expires_at IS NULL OR pro_expires_at > now())
      INTO pro FROM public.profiles WHERE id = item.seller_id;
      SELECT count(*) INTO sales
      FROM public.order_items i
      JOIN public.orders o ON o.id = i.order_id
      WHERE i.seller_id = item.seller_id
        AND o.status IN ('paid', 'fulfilled')
        AND o.paid_at >= date_trunc('month', now());
      rate := greatest(
        CASE WHEN pro THEN 5 ELSE 10 END,
        (CASE WHEN pro THEN 10 ELSE 15 END) - least(5, sales / 25)
      );
      fee := CASE
        WHEN item.unit_price_cents = 0 THEN 0
        ELSE least(
          item.unit_price_cents * item.qty,
          greatest(
            CASE WHEN pro THEN 50 ELSE 60 END,
            round(item.unit_price_cents * item.qty * rate / 100.0)::integer
              + CASE WHEN pro THEN 30 ELSE 40 END
          )
        )
      END;
      UPDATE public.order_items
      SET platform_fee_cents = fee,
          payout_cents = item.unit_price_cents * item.qty - fee,
          fee_rate = rate
      WHERE id = item.id;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;
