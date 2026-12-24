-- Herkunft von Pro speichern: Nur bezahlte Abos ('paid') zählen als Umsatz.
-- Codes ('code') und Admin-Vergaben ('admin') zählen nicht.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS pro_source text;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_pro_source_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_pro_source_check
  CHECK (pro_source IS NULL OR pro_source IN ('paid', 'code', 'admin'));

-- Bestehende Pro-Konten aus Pro-Codes markieren.
UPDATE public.profiles p
SET pro_source = 'code'
WHERE p.is_pro
  AND p.pro_source IS NULL
  AND EXISTS (
    SELECT 1 FROM public.founder_redeem_codes c
    WHERE c.code_type = 'pro' AND c.used_by = p.id
  );

-- Admin- und Founder-Konten markieren.
UPDATE public.profiles p
SET pro_source = 'admin'
WHERE p.is_pro
  AND p.pro_source IS NULL
  AND EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.user_id = p.id AND r.role IN ('admin', 'founder')
  );

-- Pro ohne Bezahlvorgang gilt als Admin-Vergabe (direkter Pro-Abschluss ist nicht verfügbar).
UPDATE public.profiles
SET pro_source = 'admin'
WHERE is_pro AND pro_source IS NULL;

-- Pro-Code setzt künftig pro_source = 'code'.
CREATE OR REPLACE FUNCTION public.redeem_founder_code(_code TEXT)
RETURNS TABLE(success BOOLEAN, message TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _user UUID := auth.uid();
  _code_row public.founder_redeem_codes%ROWTYPE;
BEGIN
  IF _user IS NULL THEN
    RETURN QUERY SELECT false, 'Bitte melde dich an.';
    RETURN;
  END IF;
  IF NOT public.check_launch_cooldown('redeem-code', _user, 10, 5) THEN
    RETURN QUERY SELECT false, 'Zu viele Einlöseversuche. Bitte warte kurz.';
    RETURN;
  END IF;
  IF NOT public.is_account_active() THEN
    RETURN QUERY SELECT false, 'Dein Konto ist derzeit pausiert oder gesperrt.';
    RETURN;
  END IF;

  SELECT * INTO _code_row
  FROM public.founder_redeem_codes
  WHERE upper(code) = upper(trim(_code))
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'Code ungültig.';
    RETURN;
  END IF;
  IF _code_row.valid_until IS NOT NULL AND _code_row.valid_until <= now() THEN
    RETURN QUERY SELECT false, 'Dieser Code ist abgelaufen.';
    RETURN;
  END IF;
  IF _code_row.max_uses IS NOT NULL AND _code_row.used_count >= _code_row.max_uses THEN
    RETURN QUERY SELECT false, 'Dieser Code wurde bereits vollständig eingelöst.';
    RETURN;
  END IF;

  IF _code_row.code_type = 'pro' THEN
    PERFORM set_config('creahq.allow_profile_entitlements', 'on', true);
    UPDATE public.profiles
    SET is_pro = true,
        pro_source = 'code',
        pro_expires_at = CASE
          WHEN _code_row.duration_days IS NULL THEN NULL
          WHEN is_pro AND pro_expires_at IS NULL THEN NULL
          WHEN is_pro AND pro_expires_at > now()
            THEN pro_expires_at + make_interval(days => _code_row.duration_days)
          ELSE now() + make_interval(days => _code_row.duration_days)
        END
    WHERE id = _user;
  ELSE
    INSERT INTO public.user_roles(user_id, role)
    VALUES (_user, _code_row.code_type::public.app_role)
    ON CONFLICT DO NOTHING;
  END IF;

  UPDATE public.founder_redeem_codes
  SET used_by = _user, used_at = now(), used_count = used_count + 1
  WHERE id = _code_row.id;

  RETURN QUERY SELECT true, 'Code erfolgreich eingelöst.';
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_founder_code(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_founder_code(TEXT) TO authenticated, service_role;
