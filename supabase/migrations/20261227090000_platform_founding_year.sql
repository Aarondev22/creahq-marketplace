-- Gründungsjahr der Plattform für die § 19 UStG-Grenze (25.000 € im Gründungsjahr, danach 100.000 €).
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS founding_year integer;

ALTER TABLE public.platform_settings DROP CONSTRAINT IF EXISTS platform_settings_founding_year_check;
ALTER TABLE public.platform_settings
  ADD CONSTRAINT platform_settings_founding_year_check
  CHECK (founding_year IS NULL OR (founding_year >= 2000 AND founding_year <= 2100));

REVOKE ALL ON public.platform_settings FROM anon, authenticated;
GRANT SELECT (id, physical_enabled, updated_at, hero_slides, moderation_mode, platform_tax_mode, founding_year)
  ON public.platform_settings TO anon, authenticated;
