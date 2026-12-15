-- Startseiten-Schaufenster, Moderationsmodus und KI-API-Key in platform_settings.
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS hero_slides jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS moderation_mode text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS ai_api_key text;

ALTER TABLE public.platform_settings DROP CONSTRAINT IF EXISTS platform_settings_moderation_mode_check;
ALTER TABLE public.platform_settings
  ADD CONSTRAINT platform_settings_moderation_mode_check CHECK (moderation_mode IN ('manual', 'ai_autopilot'));

-- Der API-Key darf nie über die öffentliche API lesbar oder schreibbar sein.
-- Lesen/Schreiben der Einstellungen läuft ausschließlich über Server-Funktionen (Service-Role).
REVOKE ALL ON public.platform_settings FROM anon, authenticated;
GRANT SELECT (id, physical_enabled, updated_at, hero_slides, moderation_mode) ON public.platform_settings TO anon, authenticated;

INSERT INTO public.platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
