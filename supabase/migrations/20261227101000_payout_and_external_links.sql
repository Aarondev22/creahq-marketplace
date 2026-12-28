-- Auszahlungsdaten (erst bei Aktivierung der Auszahlung erhoben) und
-- optionale externe Download-Links für Produkte.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS payout_name text,
  ADD COLUMN IF NOT EXISTS payout_address text,
  ADD COLUMN IF NOT EXISTS payout_iban text,
  ADD COLUMN IF NOT EXISTS payout_stripe_account text,
  ADD COLUMN IF NOT EXISTS payout_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS payout_activated_at timestamptz;

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS external_download_url text,
  ADD COLUMN IF NOT EXISTS external_download_provider text,
  ADD COLUMN IF NOT EXISTS external_file_info jsonb;
