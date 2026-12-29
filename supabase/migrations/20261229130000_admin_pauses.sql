-- Zeitlich begrenzte Admin-Pausen für Produkte.
-- Abgelaufene Pausen setzt der Cron-Job (falls verfügbar) oder ein Leseaufruf zurück.

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS paused_until timestamptz;

CREATE INDEX IF NOT EXISTS listings_admin_paused_until_idx
  ON public.listings(paused_until)
  WHERE pause_reason = 'admin_paused' AND paused_until IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    BEGIN
      CREATE EXTENSION IF NOT EXISTS pg_cron;
      BEGIN
        PERFORM cron.unschedule('resume-admin-paused-listings');
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
      PERFORM cron.schedule(
        'resume-admin-paused-listings',
        '*/5 * * * *',
        $cron$UPDATE public.listings
           SET status = 'published',
               pause_reason = NULL,
               moderation_note = NULL,
               paused_until = NULL,
               moderation_at = now()
         WHERE status = 'draft'
           AND pause_reason = 'admin_paused'
           AND paused_until IS NOT NULL
           AND paused_until <= now();$cron$
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_cron konnte nicht aktiviert werden: %', SQLERRM;
    END;
  END IF;
END;
$$;
