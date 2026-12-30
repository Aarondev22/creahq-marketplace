-- Dienste und Fixkosten für das Betreiber-Dashboard.
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS operator_apps jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.platform_settings
  DROP CONSTRAINT IF EXISTS platform_settings_operator_apps_array_check;
ALTER TABLE public.platform_settings
  ADD CONSTRAINT platform_settings_operator_apps_array_check
  CHECK (jsonb_typeof(operator_apps) = 'array');

-- Nur der Betreiber liest und schreibt die Liste über Server-Funktionen (Service-Role).
REVOKE ALL ON public.platform_settings FROM anon, authenticated;
GRANT SELECT (id, physical_enabled, updated_at, hero_slides, moderation_mode, platform_tax_mode, founding_year, launch_notice_enabled)
  ON public.platform_settings TO anon, authenticated;

INSERT INTO public.platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
