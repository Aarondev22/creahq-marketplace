-- CreaHQ: reine Service-Angebote, Pakete und geschützter Auftragsablauf.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS seller_adult_confirmed_at timestamptz;

CREATE TABLE public.listing_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL,
  tier text NOT NULL CHECK (tier IN ('basic', 'standard', 'premium')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 800),
  price_cents integer NOT NULL CHECK (price_cents >= 100),
  delivery_days integer NOT NULL CHECK (delivery_days BETWEEN 1 AND 90),
  revisions integer NOT NULL DEFAULT 0 CHECK (revisions BETWEEN 0 AND 20),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, tier)
);
GRANT SELECT ON public.listing_packages TO anon, authenticated;
GRANT ALL ON public.listing_packages TO service_role;
ALTER TABLE public.listing_packages ENABLE ROW LEVEL SECURITY;
CREATE INDEX listing_packages_listing_id_idx ON public.listing_packages (listing_id);
CREATE INDEX listing_packages_seller_id_idx ON public.listing_packages (seller_id);

CREATE TABLE public.listing_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL,
  question text NOT NULL CHECK (char_length(question) BETWEEN 3 AND 300),
  required boolean NOT NULL DEFAULT true,
  position integer NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 20),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.listing_requirements TO anon, authenticated;
GRANT ALL ON public.listing_requirements TO service_role;
ALTER TABLE public.listing_requirements ENABLE ROW LEVEL SECURITY;
CREATE INDEX listing_requirements_listing_id_idx ON public.listing_requirements (listing_id, position);
CREATE INDEX listing_requirements_seller_id_idx ON public.listing_requirements (seller_id);

CREATE OR REPLACE FUNCTION public.is_public_service(_listing_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.listings l
    WHERE l.id = _listing_id
      AND l.kind = 'service'
      AND l.status = 'published'
      AND l.moderation_status = 'approved'
      AND (l.publish_at IS NULL OR l.publish_at <= now())
      AND (l.paused_until IS NULL OR l.paused_until <= now())
  );
$$;
REVOKE ALL ON FUNCTION public.is_public_service(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_public_service(uuid) TO anon, authenticated, service_role;

CREATE POLICY "Public can read packages of public services"
  ON public.listing_packages FOR SELECT TO anon, authenticated
  USING (public.is_public_service(listing_id));
CREATE POLICY "Sellers can read own packages"
  ON public.listing_packages FOR SELECT TO authenticated
  USING (seller_id = (select auth.uid()));
CREATE POLICY "Public can read requirements of public services"
  ON public.listing_requirements FOR SELECT TO anon, authenticated
  USING (public.is_public_service(listing_id));
CREATE POLICY "Sellers can read own requirements"
  ON public.listing_requirements FOR SELECT TO authenticated
  USING (seller_id = (select auth.uid()));

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS service_package_id uuid REFERENCES public.listing_packages(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS order_items_service_package_id_idx ON public.order_items (service_package_id);

CREATE TABLE public.service_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id uuid NOT NULL UNIQUE REFERENCES public.order_items(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE RESTRICT,
  package_id uuid REFERENCES public.listing_packages(id) ON DELETE SET NULL,
  buyer_id uuid NOT NULL,
  seller_id uuid NOT NULL,
  listing_title text NOT NULL,
  package_name text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  delivery_days integer NOT NULL CHECK (delivery_days BETWEEN 1 AND 90),
  revisions_total integer NOT NULL DEFAULT 0 CHECK (revisions_total BETWEEN 0 AND 20),
  revisions_used integer NOT NULL DEFAULT 0 CHECK (revisions_used >= 0 AND revisions_used <= revisions_total),
  requirements_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(requirements_snapshot) = 'array'),
  brief_answers jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(brief_answers) = 'object'),
  status text NOT NULL DEFAULT 'awaiting_brief' CHECK (status IN ('awaiting_brief', 'in_progress', 'delivered', 'revision_requested', 'completed', 'disputed', 'cancelled')),
  revision_note text,
  delivery_note text,
  brief_submitted_at timestamptz,
  work_started_at timestamptz,
  due_at timestamptz,
  delivered_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.service_orders TO authenticated;
GRANT ALL ON public.service_orders TO service_role;
ALTER TABLE public.service_orders ENABLE ROW LEVEL SECURITY;
CREATE INDEX service_orders_order_id_idx ON public.service_orders (order_id);
CREATE INDEX service_orders_listing_id_idx ON public.service_orders (listing_id);
CREATE INDEX service_orders_buyer_status_idx ON public.service_orders (buyer_id, status, created_at DESC);
CREATE INDEX service_orders_seller_status_idx ON public.service_orders (seller_id, status, created_at DESC);
CREATE POLICY "Buyers and sellers can read their service orders"
  ON public.service_orders FOR SELECT TO authenticated
  USING (buyer_id = (select auth.uid()) OR seller_id = (select auth.uid()));

CREATE TABLE public.service_delivery_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE CASCADE,
  file_path text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 255),
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  uploaded_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.service_delivery_files TO authenticated;
GRANT ALL ON public.service_delivery_files TO service_role;
ALTER TABLE public.service_delivery_files ENABLE ROW LEVEL SECURITY;
CREATE INDEX service_delivery_files_order_idx ON public.service_delivery_files (service_order_id, created_at);
CREATE POLICY "Buyers and sellers can read delivery file metadata"
  ON public.service_delivery_files FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.service_orders so
    WHERE so.id = service_order_id
      AND (so.buyer_id = (select auth.uid()) OR so.seller_id = (select auth.uid()))
  ));

CREATE TABLE public.service_order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_order_id uuid NOT NULL REFERENCES public.service_orders(id) ON DELETE CASCADE,
  actor_id uuid,
  event_type text NOT NULL CHECK (event_type IN ('created', 'brief_submitted', 'delivered', 'revision_requested', 'completed', 'cancelled', 'disputed')),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.service_order_events TO authenticated;
GRANT ALL ON public.service_order_events TO service_role;
ALTER TABLE public.service_order_events ENABLE ROW LEVEL SECURITY;
CREATE INDEX service_order_events_order_idx ON public.service_order_events (service_order_id, created_at);
CREATE POLICY "Buyers and sellers can read their service order events"
  ON public.service_order_events FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.service_orders so
    WHERE so.id = service_order_id
      AND (so.buyer_id = (select auth.uid()) OR so.seller_id = (select auth.uid()))
  ));

-- Bereits vorhandene Service-Angebote erhalten ein nutzbares Basic-Paket.
INSERT INTO public.listing_packages (listing_id, seller_id, tier, name, description, price_cents, delivery_days, revisions)
SELECT l.id, l.seller_id, 'basic', 'Basic', 'Leistung wie im Angebot beschrieben.', GREATEST(100, l.price_cents), 7, 1
FROM public.listings l
WHERE l.kind = 'service'
  AND NOT EXISTS (SELECT 1 FROM public.listing_packages p WHERE p.listing_id = l.id);

-- Reine Download-Angebote nicht öffentlich als Services ausgeben; Bestellhistorie bleibt erhalten.
UPDATE public.listings
SET status = 'draft', moderation_note = 'legacy_download', pause_reason = 'seller_paused', updated_at = now()
WHERE kind = 'digital' AND status = 'published';
