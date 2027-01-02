-- Entfernt das alte Testprodukt (Aaroooooooooon / @feet-pro-cab621) aus dem
-- Startseiten-Karussell. Nicht-destruktiv: der Slide wird nur deaktiviert.
-- WICHTIG: Diese Migration muss noch in Lovable Cloud eingespielt werden.

UPDATE public.platform_settings ps
SET hero_slides = COALESCE((
  SELECT jsonb_agg(
    CASE
      WHEN (s->>'title' ILIKE '%aaroooo%')
        OR (s->>'teaser' ILIKE '%aaroooo%')
        OR EXISTS (
          SELECT 1
          FROM public.listings l
          JOIN public.profiles p ON p.id = l.seller_id
          WHERE left(COALESCE(s->>'href', ''), 9) = '/listing/'
            AND l.id::text = split_part(substring(s->>'href' FROM 10), '?', 1)
            AND (l.title ILIKE '%aaroooo%' OR p.handle ILIKE '%feet-pro-cab621%')
        )
      THEN s || jsonb_build_object('active', false)
      ELSE s
    END
    ORDER BY ord
  )
  FROM jsonb_array_elements(ps.hero_slides) WITH ORDINALITY AS t(s, ord)
), '[]'::jsonb),
updated_at = now()
WHERE ps.id = 1
  AND jsonb_typeof(ps.hero_slides) = 'array';
