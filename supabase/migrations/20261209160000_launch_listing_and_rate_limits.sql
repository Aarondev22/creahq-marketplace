DROP TRIGGER IF EXISTS force_seller_listings_into_moderation ON public.listings;

DROP FUNCTION IF EXISTS public.force_seller_listings_into_moderation();

UPDATE public.listings
SET moderation_status = 'approved'
WHERE status = 'published'
  AND moderation_status = 'pending'
  AND title IN ('Jacob', 'Tst');

CREATE TABLE IF NOT EXISTS public.launch_rate_limits (
  scope text NOT NULL,
  subject_id uuid NOT NULL,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  attempt_count integer NOT NULL DEFAULT 1,
  PRIMARY KEY (scope, subject_id)
);

ALTER TABLE public.launch_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.launch_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.launch_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.check_launch_cooldown(
  _scope text,
  _subject_id uuid,
  _window_seconds integer,
  _max_attempts integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _row public.launch_rate_limits%ROWTYPE;
BEGIN
  SELECT * INTO _row
  FROM public.launch_rate_limits
  WHERE scope = _scope AND subject_id = _subject_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.launch_rate_limits(scope, subject_id, window_started_at, attempt_count)
    VALUES (_scope, _subject_id, now(), 1);
    RETURN true;
  END IF;

  IF _row.window_started_at <= now() - make_interval(secs => greatest(1, _window_seconds)) THEN
    UPDATE public.launch_rate_limits
    SET window_started_at = now(), attempt_count = 1
    WHERE scope = _scope AND subject_id = _subject_id;
    RETURN true;
  END IF;

  IF _row.attempt_count >= greatest(1, _max_attempts) THEN
    RETURN false;
  END IF;

  UPDATE public.launch_rate_limits
  SET attempt_count = attempt_count + 1
  WHERE scope = _scope AND subject_id = _subject_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.check_launch_cooldown(text, uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_launch_cooldown(text, uuid, integer, integer) TO authenticated, service_role;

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
    UPDATE public.profiles
    SET is_pro = true,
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
