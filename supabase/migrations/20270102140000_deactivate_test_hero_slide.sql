-- Deaktiviert die drei Test-Slides im Startseiten-Karussell:
--   - Aarooooooooon
--   - Felix füsse (/listing/20ae2645-d503-4535-981e-d7cc3cb2bb7d)
--   - Feet-Pro (/shop/feet-pro-cab621)
-- Nicht-destruktiv: die Slides werden nur auf active = false gesetzt.
-- WICHTIG: Diese Migration muss noch in Lovable Cloud eingespielt werden.

UPDATE public.platform_settings ps
SET hero_slides = COALESCE((
  SELECT jsonb_agg(
    CASE
      WHEN (s->>'title' ILIKE '%aaroooo%')
        OR (s->>'teaser' ILIKE '%aaroooo%')
        OR (s->>'title' ILIKE '%felix f%sse%')
        OR (s->>'teaser' ILIKE '%felix f%sse%')
        OR (s->>'title' ILIKE '%feet-pro%')
        OR (s->>'teaser' ILIKE '%feet-pro%')
        OR (s->>'href' ILIKE '%20ae2645-d503-4535-981e-d7cc3cb2bb7d%')
        OR (s->>'href' ILIKE '%/shop/feet-pro-cab621%')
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
