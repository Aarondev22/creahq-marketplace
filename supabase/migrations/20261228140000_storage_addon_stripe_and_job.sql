-- Echter Stripe-Checkout für das Pro-Speicher-Add-on.
-- Nicht destruktiv: bestehende Profile bleiben erhalten.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS storage_addon_stripe_customer_id text;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS storage_addon_stripe_subscription_id text;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS storage_addon_status text;

CREATE INDEX IF NOT EXISTS profiles_storage_addon_subscription_idx
  ON public.profiles (storage_addon_stripe_subscription_id);
