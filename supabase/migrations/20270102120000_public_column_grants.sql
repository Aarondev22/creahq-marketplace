-- Sicherheitsfund: Öffentliche Lese-Regeln nur auf unkritische Spalten begrenzen.
-- WICHTIG: Diese Migration muss noch in Lovable Cloud eingespielt werden.
-- Nicht-destruktiv: keine Daten werden gelöscht oder geändert.

-- platform_settings: sensible Spalten (ai_api_key, operator_apps) dürfen nie
-- über anon/authenticated lesbar sein. Öffentliche Felder bleiben per
-- Spalten-Grant lesbar; Schreiben bleibt ausschließlich service_role.
REVOKE ALL ON TABLE public.platform_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id,
  physical_enabled,
  updated_at,
  hero_slides,
  moderation_mode,
  platform_tax_mode,
  founding_year,
  launch_notice_enabled
) ON TABLE public.platform_settings TO anon, authenticated;
GRANT ALL ON TABLE public.platform_settings TO service_role;

-- founding_creators: öffentlich wird nur die User-ID für das Founder-Badge
-- benötigt. granted_by und granted_at bleiben intern. Die breite Lese-Policy
-- (USING true) auf der Tabelle entfällt. Öffentlich lesbar ist nur die
-- schmale View founding_creator_ids mit der Spalte user_id.
REVOKE ALL ON TABLE public.founding_creators FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.founding_creators TO service_role;

DROP POLICY IF EXISTS "founding_creators_public_read" ON public.founding_creators;

CREATE OR REPLACE VIEW public.founding_creator_ids AS
  SELECT user_id FROM public.founding_creators;
REVOKE ALL ON public.founding_creator_ids FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.founding_creator_ids TO anon, authenticated;
