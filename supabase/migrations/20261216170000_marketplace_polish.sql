-- Marktplatz-Feinschliff: Lizenztexte, Order-Bump-Quelle, Review-Bilder,
-- kollisionssichere Lizenzschlüssel und 20-%-Order-Bump-Gebühr.

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS license_standard_text text,
  ADD COLUMN IF NOT EXISTS license_commercial_text text;

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS images text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.reviews DROP CONSTRAINT IF EXISTS reviews_images_limit;
ALTER TABLE public.reviews
  ADD CONSTRAINT reviews_images_limit CHECK (cardinality(images) <= 4);

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS order_bump_source_listing_id uuid REFERENCES public.listings(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS order_items_order_bump_source_idx
  ON public.order_items(order_bump_source_listing_id)
  WHERE order_bump_source_listing_id IS NOT NULL;

-- Kollisionssichere Lizenzschlüssel: prüft vorhandene Schlüssel und versucht es erneut.
CREATE OR REPLACE FUNCTION public.generate_license_key()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
  entropy bytea;
  group_index integer;
  char_index integer;
  attempt integer;
BEGIN
  FOR attempt IN 1..10 LOOP
    candidate := 'CREA';
    entropy := decode(md5(gen_random_uuid()::text || gen_random_uuid()::text), 'hex');
    FOR group_index IN 1..3 LOOP
      candidate := candidate || '-';
      FOR char_index IN 1..4 LOOP
        candidate := candidate || substr(
          chars,
          1 + (get_byte(entropy, (group_index - 1) * 4 + (char_index - 1)) % length(chars)),
          1
        );
      END LOOP;
    END LOOP;
    IF NOT EXISTS (SELECT 1 FROM public.order_items WHERE license_key = candidate) THEN
      RETURN candidate;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'Lizenzschlüssel konnte nicht eindeutig erzeugt werden.';
END;
$$;

REVOKE ALL ON FUNCTION public.generate_license_key() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_license_key() TO service_role;

-- Verkaufte Zusatz-Empfehlungen: pauschal 20 % CreaHQ-Anteil wie beim Trinkgeld.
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
  gross integer;
BEGIN
  IF NEW.status IN ('paid', 'fulfilled') AND OLD.status = 'pending' THEN
    NEW.paid_at := now();
    FOR item IN
      SELECT * FROM public.order_items WHERE order_id = NEW.id ORDER BY seller_id, id
    LOOP
      PERFORM pg_advisory_xact_lock(hashtext('fees:' || item.seller_id::text)::bigint);
      gross := item.unit_price_cents * item.qty;
      IF item.order_bump_source_listing_id IS NOT NULL THEN
        fee := gross - floor(gross * 0.80)::integer;
        rate := 20;
      ELSE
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
            gross,
            greatest(
              CASE WHEN pro THEN 50 ELSE 60 END,
              round(gross * rate / 100.0)::integer
                + CASE WHEN pro THEN 30 ELSE 40 END
            )
          )
        END;
      END IF;
      UPDATE public.order_items
      SET platform_fee_cents = fee,
          payout_cents = gross - fee,
          fee_rate = rate
      WHERE id = item.id;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

-- Öffentliche Bewertungsliste inklusive Review-Bildern.
DROP FUNCTION IF EXISTS public.public_listing_reviews(uuid);
CREATE FUNCTION public.public_listing_reviews(_listing_id uuid)
RETURNS TABLE (
  id uuid,
  order_id uuid,
  listing_id uuid,
  seller_id uuid,
  buyer_id uuid,
  rating integer,
  body text,
  images text[],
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
    COALESCE(r.images, '{}'::text[]) AS images,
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

-- Storage-Bucket für Bewertungsbilder (max. 5 MB pro Bild).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'review-images',
  'review-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

DROP POLICY IF EXISTS "public read review images" ON storage.objects;
CREATE POLICY "public read review images"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'review-images');

DROP POLICY IF EXISTS "owners upload review images" ON storage.objects;
CREATE POLICY "owners upload review images"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'review-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "owners update review images" ON storage.objects;
CREATE POLICY "owners update review images"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'review-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "owners delete review images" ON storage.objects;
CREATE POLICY "owners delete review images"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'review-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- Kontaktnachrichten laufen ab jetzt über die serverseitige Funktion mit Rate-Limit.
DROP POLICY IF EXISTS "anyone can send contact message" ON public.contact_messages;
