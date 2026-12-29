-- Zeitlich begrenzte Admin-Pausen für Produkte.
-- Aktive Pausen blenden das Produkt für die Öffentlichkeit aus (RLS).
-- Nach Ablauf von paused_until ist das Produkt automatisch wieder sichtbar.
-- Kein Cron-Job nötig.

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS paused_until timestamptz;

CREATE INDEX IF NOT EXISTS listings_admin_paused_until_idx
  ON public.listings(paused_until)
  WHERE pause_reason = 'admin_paused' AND paused_until IS NOT NULL;

-- Frühere Pausen mit Status draft auf den neuen Mechanismus umstellen.
UPDATE public.listings
SET status = 'published',
    moderation_note = NULL
WHERE pause_reason = 'admin_paused'
  AND paused_until IS NOT NULL
  AND paused_until > now()
  AND status = 'draft'
  AND moderation_status = 'approved';

UPDATE public.listings
SET status = 'published',
    pause_reason = NULL,
    paused_until = NULL,
    moderation_note = CASE WHEN moderation_note = 'admin_paused' THEN NULL ELSE moderation_note END
WHERE pause_reason = 'admin_paused'
  AND (paused_until IS NULL OR paused_until <= now())
  AND status = 'draft'
  AND moderation_status = 'approved';

-- Öffentliche Abfragen sehen aktive Admin-Pausen nicht. Verkäufer und Admins sehen sie weiterhin.
DROP POLICY IF EXISTS "listing_admin_pause_visibility" ON public.listings;
CREATE POLICY "listing_admin_pause_visibility" ON public.listings
  AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (
    pause_reason IS DISTINCT FROM 'admin_paused'
    OR paused_until IS NULL
    OR paused_until <= now()
    OR seller_id = auth.uid()
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role(auth.uid(), 'founder'::public.app_role)
  );

-- Verkäufer dürfen eine aktive Admin-Pause nicht selbst aufheben.
CREATE OR REPLACE FUNCTION public.guard_active_admin_pause()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF OLD.pause_reason = 'admin_paused'
    AND OLD.paused_until IS NOT NULL
    AND OLD.paused_until > now()
    AND NOT (
      auth.role() = 'service_role'
      OR current_user IN ('postgres', 'service_role', 'supabase_admin')
      OR public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.has_role(auth.uid(), 'founder'::public.app_role)
    )
    AND (
      NEW.pause_reason IS DISTINCT FROM OLD.pause_reason
      OR NEW.paused_until IS DISTINCT FROM OLD.paused_until
    )
  THEN
    RAISE EXCEPTION 'Eine Admin-Pause kann nur von Admins geändert werden.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS listings_guard_active_admin_pause ON public.listings;
CREATE TRIGGER listings_guard_active_admin_pause
  BEFORE UPDATE ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.guard_active_admin_pause();
