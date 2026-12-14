ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS shop_imprint text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_shop_imprint_length'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_shop_imprint_length
      CHECK (shop_imprint IS NULL OR char_length(shop_imprint) <= 2000);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_self_reports()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  target_owner uuid;
BEGIN
  IF NEW.target_type = 'shop' THEN
    target_owner := NEW.target_id;
  ELSIF NEW.target_type = 'listing' THEN
    SELECT seller_id INTO target_owner
    FROM public.listings
    WHERE id = NEW.target_id;
  END IF;

  IF target_owner IS NOT NULL AND target_owner = NEW.reporter_id THEN
    RAISE EXCEPTION 'You cannot report your own shop or listing';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS reports_reject_self_report ON public.reports;
CREATE TRIGGER reports_reject_self_report
  BEFORE INSERT ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION public.reject_self_reports();

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS buyer_deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS seller_deleted_at timestamptz;

ALTER TABLE public.conversations
  DROP CONSTRAINT IF EXISTS conversations_buyer_id_seller_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS conversations_listing_participants_unique
  ON public.conversations (buyer_id, seller_id, listing_id)
  WHERE listing_id IS NOT NULL
    AND buyer_deleted_at IS NULL
    AND seller_deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS conversations_shop_participants_unique
  ON public.conversations (buyer_id, seller_id)
  WHERE listing_id IS NULL
    AND buyer_deleted_at IS NULL
    AND seller_deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS conversations_retention_idx
  ON public.conversations (buyer_deleted_at, seller_deleted_at)
  WHERE buyer_deleted_at IS NOT NULL OR seller_deleted_at IS NOT NULL;

ALTER TABLE public.contact_messages
  ADD COLUMN IF NOT EXISTS sender_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL;

DROP POLICY IF EXISTS "anyone can send contact message" ON public.contact_messages;
CREATE POLICY "anyone can send contact message"
  ON public.contact_messages FOR INSERT TO anon, authenticated
  WITH CHECK (
    (sender_id IS NULL AND conversation_id IS NULL)
    OR (
      auth.uid() = sender_id
      AND EXISTS (
        SELECT 1
        FROM public.conversations c
        WHERE c.id = conversation_id
          AND c.buyer_id = auth.uid()
      )
    )
  );

CREATE OR REPLACE FUNCTION public.delete_conversation_for_self(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.conversations
  SET buyer_deleted_at = CASE WHEN buyer_id = auth.uid() THEN now() ELSE buyer_deleted_at END,
      seller_deleted_at = CASE WHEN seller_id = auth.uid() THEN now() ELSE seller_deleted_at END
  WHERE id = p_conversation_id
    AND auth.uid() IN (buyer_id, seller_id);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation not found or access denied';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_conversation_for_self(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.conversations
  SET buyer_deleted_at = CASE
        WHEN buyer_id = auth.uid() AND buyer_deleted_at > now() - interval '30 days' THEN NULL
        ELSE buyer_deleted_at
      END,
      seller_deleted_at = CASE
        WHEN seller_id = auth.uid() AND seller_deleted_at > now() - interval '30 days' THEN NULL
        ELSE seller_deleted_at
      END
  WHERE id = p_conversation_id
    AND auth.uid() IN (buyer_id, seller_id)
    AND (
      (buyer_id = auth.uid() AND buyer_deleted_at IS NOT NULL AND buyer_deleted_at > now() - interval '30 days')
      OR
      (seller_id = auth.uid() AND seller_deleted_at IS NOT NULL AND seller_deleted_at > now() - interval '30 days')
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation is not in your recoverable trash';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_conversation_for_self(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.restore_conversation_for_self(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_conversation_for_self(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_conversation_for_self(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.purge_expired_deleted_conversations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  removed integer;
BEGIN
  DELETE FROM public.conversations
  WHERE buyer_deleted_at IS NOT NULL
    AND seller_deleted_at IS NOT NULL
    AND GREATEST(buyer_deleted_at, seller_deleted_at) <= now() - interval '30 days';
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_deleted_conversations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_deleted_conversations() TO service_role;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-expired-deleted-conversations') THEN
    PERFORM cron.schedule(
      'purge-expired-deleted-conversations',
      '15 3 * * *',
      'SELECT public.purge_expired_deleted_conversations()'
    );
  END IF;
END;
$$;
