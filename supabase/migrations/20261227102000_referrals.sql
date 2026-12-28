-- Empfehlungsprogramm, Founding-Creator, Verkaufsstart-Hinweis sowie
-- fortlaufende Rechnungsnummern (Kaufbeleg + Monats-Provisionsrechnung).

-- 1. Persönlicher Empfehlungscode pro Profil
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS referral_code text;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_referral_code_key
  ON public.profiles (referral_code)
  WHERE referral_code IS NOT NULL;

-- 2. Empfehlungen
CREATE TABLE IF NOT EXISTS public.referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referee_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  code text NOT NULL,
  status text NOT NULL DEFAULT 'signed_up',
  qualifying_sales integer NOT NULL DEFAULT 0,
  pro_purchased boolean NOT NULL DEFAULT false,
  reward_granted_at timestamptz,
  reward_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referrals_no_self CHECK (referrer_id <> referee_id)
);

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.referrals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.referrals TO authenticated;
GRANT ALL ON public.referrals TO service_role;

DROP POLICY IF EXISTS "referrals_read_own" ON public.referrals;
CREATE POLICY "referrals_read_own"
  ON public.referrals FOR SELECT TO authenticated
  USING (referrer_id = auth.uid() OR referee_id = auth.uid());

-- 3. Bestell-Metadaten für Betrugsschutz (Karten-Fingerprint / IP, optional)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS buyer_ip text,
  ADD COLUMN IF NOT EXISTS buyer_card_fingerprint text;

-- 4. Founding-Creator: nur serverseitig / per SQL setzbar, öffentlich lesbar
CREATE TABLE IF NOT EXISTS public.founding_creators (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by uuid
);

ALTER TABLE public.founding_creators ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.founding_creators FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.founding_creators TO anon, authenticated;
GRANT ALL ON public.founding_creators TO service_role;

DROP POLICY IF EXISTS "founding_creators_public_read" ON public.founding_creators;
CREATE POLICY "founding_creators_public_read"
  ON public.founding_creators FOR SELECT TO anon, authenticated
  USING (true);

-- 5. Vorab-Launch-Hinweis (Standard: aus)
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS launch_notice_enabled boolean NOT NULL DEFAULT false;

-- 6. Fortlaufende Nummern für on-the-fly Belege/Rechnungen
CREATE TABLE IF NOT EXISTS public.invoice_sequences (
  kind text NOT NULL,
  year integer NOT NULL,
  last_value integer NOT NULL DEFAULT 0,
  PRIMARY KEY (kind, year)
);

ALTER TABLE public.invoice_sequences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invoice_sequences FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.invoice_sequences TO service_role;

CREATE OR REPLACE FUNCTION public.next_invoice_number(_kind text, _year integer)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _next integer;
BEGIN
  INSERT INTO public.invoice_sequences (kind, year, last_value)
  VALUES (_kind, _year, 1)
  ON CONFLICT (kind, year)
  DO UPDATE SET last_value = public.invoice_sequences.last_value + 1
  RETURNING last_value INTO _next;
  RETURN _kind || '-' || _year::text || '-' || lpad(_next::text, 4, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.next_invoice_number(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_invoice_number(text, integer) TO service_role;

-- 7. Kaufbeleg-Nummer auf Bestellungen (INV-YYYY-NNNN)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS invoice_number text;

CREATE UNIQUE INDEX IF NOT EXISTS orders_invoice_number_key
  ON public.orders (invoice_number)
  WHERE invoice_number IS NOT NULL;

CREATE OR REPLACE FUNCTION public.assign_order_invoice_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IN ('paid', 'fulfilled') AND NEW.invoice_number IS NULL THEN
    NEW.invoice_number := public.next_invoice_number(
      'INV',
      EXTRACT(YEAR FROM COALESCE(NEW.paid_at, NEW.created_at, now()))::integer
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS assign_order_invoice_number ON public.orders;
CREATE TRIGGER assign_order_invoice_number
  BEFORE INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_order_invoice_number();

UPDATE public.orders
SET invoice_number = public.next_invoice_number(
  'INV',
  EXTRACT(YEAR FROM COALESCE(paid_at, created_at, now()))::integer
)
WHERE status IN ('paid', 'fulfilled') AND invoice_number IS NULL;

-- 8. Monats-Provisionsrechnungen (MP-YYYY-NNNN)
CREATE TABLE IF NOT EXISTS public.monthly_commission_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  year integer NOT NULL,
  month integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  invoice_number text NOT NULL UNIQUE,
  commission_cents integer NOT NULL DEFAULT 0,
  tip_fee_cents integer NOT NULL DEFAULT 0,
  protection_cents integer NOT NULL DEFAULT 0,
  pro_subscription_cents integer NOT NULL DEFAULT 0,
  total_cents integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (seller_id, year, month)
);

ALTER TABLE public.monthly_commission_invoices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.monthly_commission_invoices FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.monthly_commission_invoices TO service_role;

CREATE OR REPLACE FUNCTION public.assign_monthly_invoice_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.invoice_number IS NULL OR NEW.invoice_number = '' THEN
    NEW.invoice_number := public.next_invoice_number('MP', NEW.year);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS assign_monthly_invoice_number ON public.monthly_commission_invoices;
CREATE TRIGGER assign_monthly_invoice_number
  BEFORE INSERT ON public.monthly_commission_invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_monthly_invoice_number();

-- 9. Atomarer Empfehlungs-Bonus: 1 Gratis-Monat Pro, maximal einmal pro Freund.
CREATE OR REPLACE FUNCTION public.grant_referral_bonus(_referee uuid, _reason text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _ref public.referrals%ROWTYPE;
BEGIN
  UPDATE public.referrals
  SET reward_granted_at = now(),
      reward_reason = _reason,
      pro_purchased = (pro_purchased OR _reason = 'pro'),
      updated_at = now()
  WHERE referee_id = _referee
    AND reward_granted_at IS NULL
  RETURNING * INTO _ref;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  UPDATE public.profiles
  SET is_pro = true,
      pro_expires_at = CASE
        WHEN is_pro AND pro_expires_at IS NULL THEN NULL
        WHEN is_pro AND pro_expires_at > now() THEN pro_expires_at + interval '30 days'
        ELSE now() + interval '30 days'
      END,
      updated_at = now()
  WHERE id = _ref.referrer_id;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.grant_referral_bonus(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_referral_bonus(uuid, text) TO service_role;
