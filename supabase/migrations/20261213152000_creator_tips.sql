ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS tip_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS creator_tip_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS platform_tip_cents integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT order_items_tip_split_check CHECK (
    (tip_cents = 0 AND creator_tip_cents = 0 AND platform_tip_cents = 0)
    OR (
      tip_cents >= 200
      AND creator_tip_cents = floor(tip_cents * 0.80)::integer
      AND platform_tip_cents = tip_cents - creator_tip_cents
    )
  );

CREATE OR REPLACE FUNCTION public.record_creator_tip_payout()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IN ('paid', 'fulfilled') AND OLD.status = 'pending' THEN
    UPDATE public.order_items
    SET creator_tip_cents = floor(tip_cents * 0.80)::integer,
        platform_tip_cents = tip_cents - floor(tip_cents * 0.80)::integer,
        payout_cents = COALESCE(payout_cents, 0) + floor(tip_cents * 0.80)::integer
    WHERE order_id = NEW.id
      AND tip_cents > 0;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.record_creator_tip_payout() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER record_creator_tip_payout
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.record_creator_tip_payout();
