-- Sicherheitsfixes:
-- 1. Speicher-Add-on-Felder (extra_storage_steps, stripe_addon_*) dürfen normale
--    Nutzer und Admins nicht direkt per API ändern – nur service_role / System.
-- 2. Rollen-Eskalation in user_roles auf Datenbankebene verhindern:
--    Admin- und Founder-Rollen darf nur ein Founder (oder das System) vergeben,
--    ändern oder entziehen. Admins verwalten weiterhin buyer/seller/beta_tester.

-- 1. Profil-Guard erweitern (ersetzt prevent_profile_privilege_changes aus
--    20261201203000_security_controls.sql, bestehende Regeln bleiben erhalten).
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  _old jsonb;
  _new jsonb;
  _key text;
  _storage_keys text[] := ARRAY[
    'extra_storage_steps',
    'storage_addon_stripe_customer_id',
    'storage_addon_stripe_subscription_id',
    'storage_addon_status'
  ];
  _is_system boolean := (auth.role() = 'service_role' OR current_user IN ('postgres', 'service_role'));
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF _is_system THEN
      RETURN NEW;
    END IF;
    _new := to_jsonb(NEW);
    FOREACH _key IN ARRAY _storage_keys LOOP
      IF (_key = 'extra_storage_steps' AND coalesce(_new ->> _key, '0') <> '0')
        OR (_key <> 'extra_storage_steps' AND coalesce(_new ->> _key, '') <> '')
      THEN
        RAISE EXCEPTION 'Speicher-Add-on kann nur das CreaHQ-System ändern.';
      END IF;
    END LOOP;
    RETURN NEW;
  END IF;

  _old := to_jsonb(OLD);
  _new := to_jsonb(NEW);

  -- Add-on-Felder: kein direkter Schreibzugriff für Nutzer oder Admins.
  IF NOT _is_system THEN
    FOREACH _key IN ARRAY _storage_keys LOOP
      IF (_new -> _key) IS DISTINCT FROM (_old -> _key) THEN
        RAISE EXCEPTION 'Speicher-Add-on kann nur das CreaHQ-System ändern.';
      END IF;
    END LOOP;
  END IF;

  IF NEW.is_pro IS DISTINCT FROM OLD.is_pro
    OR NEW.pro_expires_at IS DISTINCT FROM OLD.pro_expires_at
    OR NEW.is_verified IS DISTINCT FROM OLD.is_verified
    OR NEW.banned IS DISTINCT FROM OLD.banned
    OR NEW.suspended_until IS DISTINCT FROM OLD.suspended_until
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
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
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_privilege_changes();

-- 2. Rollen-Guard: Admin- und Founder-Rollen nur für Founder bzw. das System.
CREATE OR REPLACE FUNCTION public.guard_user_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  _actor uuid := auth.uid();
  _is_system boolean := (auth.role() = 'service_role' OR current_user IN ('postgres', 'service_role'));
  _is_founder boolean;
BEGIN
  IF _is_system THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  _is_founder := public.has_role(_actor, 'founder'::public.app_role);

  IF TG_OP = 'DELETE' THEN
    IF OLD.role IN ('admin', 'founder') AND NOT _is_founder THEN
      RAISE EXCEPTION 'Nur Founder dürfen Admin- oder Founder-Rollen entziehen.';
    END IF;
    RETURN OLD;
  END IF;

  -- INSERT oder UPDATE
  IF NEW.role IN ('admin', 'founder') THEN
    IF (
      TG_OP = 'INSERT'
      OR OLD.role IS DISTINCT FROM NEW.role
      OR OLD.user_id IS DISTINCT FROM NEW.user_id
    ) AND NOT _is_founder THEN
      RAISE EXCEPTION 'Nur Founder dürfen Admin- oder Founder-Rollen vergeben.';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id AND NOT _is_founder THEN
    RAISE EXCEPTION 'Nur Founder dürfen Rollen-Zuordnungen ändern.';
  END IF;

  IF TG_OP = 'UPDATE'
    AND NEW.role IS DISTINCT FROM OLD.role
    AND OLD.role IN ('admin', 'founder')
    AND NOT _is_founder
  THEN
    RAISE EXCEPTION 'Nur Founder dürfen Admin- oder Founder-Rollen ändern.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_user_role_escalation ON public.user_roles;
CREATE TRIGGER guard_user_role_escalation
BEFORE INSERT OR UPDATE OR DELETE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.guard_user_role_escalation();
