CREATE TABLE public.creator_analytics_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_date date NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('shop_view', 'listing_view', 'cart_add')),
  entity_id uuid NOT NULL,
  listing_id uuid REFERENCES public.listings(id) ON DELETE CASCADE,
  visitor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT creator_analytics_entity_shape CHECK (
    (event_type = 'shop_view' AND listing_id IS NULL AND entity_id = seller_id)
    OR (event_type <> 'shop_view' AND listing_id = entity_id)
  ),
  CONSTRAINT creator_analytics_unique_daily_visitor
    UNIQUE (event_date, seller_id, event_type, entity_id, visitor_id)
);

CREATE INDEX creator_analytics_seller_date_idx
  ON public.creator_analytics_events (seller_id, event_date DESC);

ALTER TABLE public.creator_analytics_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.creator_analytics_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON SEQUENCE public.creator_analytics_events_id_seq TO service_role;

CREATE OR REPLACE FUNCTION public.record_creator_analytics(
  p_event_type text,
  p_entity_id uuid,
  p_visitor_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _seller_id uuid;
BEGIN
  IF p_event_type = 'shop_view' THEN
    _seller_id := p_entity_id;
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = _seller_id AND handle IS NOT NULL
    ) THEN
      RETURN;
    END IF;
  ELSIF p_event_type IN ('listing_view', 'cart_add') THEN
    SELECT seller_id INTO _seller_id
    FROM public.listings
    WHERE id = p_entity_id
      AND status = 'published'
      AND moderation_status = 'approved';
    IF NOT FOUND THEN
      RETURN;
    END IF;
  ELSE
    RAISE EXCEPTION 'Invalid analytics event type';
  END IF;

  IF p_visitor_id IS NULL OR auth.uid() = _seller_id THEN
    RETURN;
  END IF;

  INSERT INTO public.creator_analytics_events (
    seller_id, event_type, entity_id, listing_id, visitor_id
  )
  VALUES (
    _seller_id,
    p_event_type,
    p_entity_id,
    CASE WHEN p_event_type = 'shop_view' THEN NULL ELSE p_entity_id END,
    p_visitor_id
  )
  ON CONFLICT (event_date, seller_id, event_type, entity_id, visitor_id) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_creator_analytics()
RETURNS TABLE(event_date date, listing_id uuid, event_type text, event_count bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _seller_id uuid := auth.uid();
BEGIN
  IF _seller_id IS NULL OR NOT public.is_account_active() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  RETURN QUERY
  SELECT e.event_date, e.listing_id, e.event_type, count(*)::bigint
  FROM public.creator_analytics_events e
  WHERE e.seller_id = _seller_id
    AND e.event_date >= (now() AT TIME ZONE 'utc')::date - 29
  GROUP BY e.event_date, e.listing_id, e.event_type
  ORDER BY e.event_date, e.listing_id, e.event_type;
END;
$$;

REVOKE ALL ON FUNCTION public.record_creator_analytics(text, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_creator_analytics(text, uuid, uuid) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.get_creator_analytics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_creator_analytics() TO authenticated;

NOTIFY pgrst, 'reload schema';
