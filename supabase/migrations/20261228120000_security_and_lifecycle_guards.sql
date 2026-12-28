-- Security and lifecycle guards
-- 1. Track who created redeem codes and forbid self-redemption.
-- 2. Force created_at = now() on listings, reports and contact_messages.
-- 3. Restrict check_launch_cooldown to the authenticated subject (except service_role).
-- 4. Require active admin/founder accounts for admin listing policies.

ALTER TABLE public.founder_redeem_codes
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- 2. Prevent backdating of created_at
CREATE OR REPLACE FUNCTION public.force_created_at_now()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS force_created_at_now ON public.listings;
CREATE TRIGGER force_created_at_now
BEFORE INSERT ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.force_created_at_now();

DROP TRIGGER IF EXISTS force_created_at_now ON public.reports;
CREATE TRIGGER force_created_at_now
BEFORE INSERT ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.force_created_at_now();

DROP TRIGGER IF EXISTS force_created_at_now ON public.contact_messages;
CREATE TRIGGER force_created_at_now
BEFORE INSERT ON public.contact_messages
FOR EACH ROW EXECUTE FUNCTION public.force_created_at_now();

-- 3. Rate limit helper: only allow the caller's own subject id unless called as service_role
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
  IF coalesce(auth.role(), '') <> 'service_role'
    AND (auth.uid() IS NULL OR _subject_id IS DISTINCT FROM auth.uid())
  THEN
    RETURN false;
  END IF;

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

-- 1. Redeem codes: forbid redeeming a Pro code that the same user created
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
  IF _code_row.created_by IS NOT NULL AND _code_row.created_by = _user AND _code_row.code_type = 'pro' THEN
    RETURN QUERY SELECT false, 'Du kannst deinen selbst erstellten Pro-Code nicht einlösen.';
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

-- 4. Admin/founder listing policies require an active account
DROP POLICY IF EXISTS "admins read all listings" ON public.listings;
CREATE POLICY "admins read all listings" ON public.listings FOR SELECT TO authenticated
  USING (
    public.is_account_active()
    AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'founder'))
  );

DROP POLICY IF EXISTS "admins update any listing" ON public.listings;
CREATE POLICY "admins update any listing" ON public.listings FOR UPDATE TO authenticated
  USING (
    public.is_account_active()
    AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'founder'))
  )
  WITH CHECK (
    public.is_account_active()
    AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'founder'))
  );
