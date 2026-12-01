CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_pro IS DISTINCT FROM OLD.is_pro
    OR NEW.pro_expires_at IS DISTINCT FROM OLD.pro_expires_at
    OR NEW.is_verified IS DISTINCT FROM OLD.is_verified
    OR NEW.banned IS DISTINCT FROM OLD.banned
    OR NEW.suspended_until IS DISTINCT FROM OLD.suspended_until
  THEN
    IF auth.role() = 'service_role'
      OR public.has_role(auth.uid(), 'admin'::public.app_role)
      OR public.has_role(auth.uid(), 'founder'::public.app_role)
      OR (
        auth.uid() = NEW.id
        AND current_setting('creahq.allow_profile_entitlements', true) = 'on'
      )
    THEN
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Profile privileges can only be changed by an administrator.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_profile_privilege_changes ON public.profiles;
CREATE TRIGGER prevent_profile_privilege_changes
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_privilege_changes();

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

DROP POLICY IF EXISTS offer_party_update ON public.private_offers;
DROP POLICY IF EXISTS "active accounts update offers" ON public.private_offers;
REVOKE UPDATE ON public.private_offers FROM authenticated;
GRANT SELECT, INSERT ON public.private_offers TO authenticated;

DROP POLICY IF EXISTS offer_party_insert ON public.private_offers;
CREATE POLICY offer_party_insert ON public.private_offers
FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = created_by
  AND EXISTS (
    SELECT 1
    FROM public.conversations c
    WHERE c.id = conversation_id
      AND c.seller_id = private_offers.seller_id
      AND c.buyer_id = private_offers.buyer_id
      AND auth.uid() IN (c.seller_id, c.buyer_id)
  )
  AND EXISTS (
    SELECT 1
    FROM public.listings l
    WHERE l.id = private_offers.listing_id
      AND l.seller_id = private_offers.seller_id
  )
);

ALTER TABLE public.private_offers
  ADD CONSTRAINT private_offers_price_positive CHECK (price_cents > 0),
  ADD CONSTRAINT private_offers_qty_positive CHECK (qty > 0);
