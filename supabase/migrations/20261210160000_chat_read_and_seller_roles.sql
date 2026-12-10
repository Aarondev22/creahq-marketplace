CREATE OR REPLACE FUNCTION public.mark_conversation_read(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _user_id uuid := auth.uid();
BEGIN
  IF _user_id IS NULL OR NOT public.is_account_active() THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.conversations
    WHERE id = p_conversation_id
      AND (_user_id = buyer_id OR _user_id = seller_id)
  ) THEN
    RAISE EXCEPTION 'Conversation not found or access denied';
  END IF;

  UPDATE public.messages
  SET read_at = now()
  WHERE conversation_id = p_conversation_id
    AND sender_id <> _user_id
    AND read_at IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_conversation_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_conversation_read(uuid) TO authenticated;

INSERT INTO public.user_roles (user_id, role)
SELECT DISTINCT seller_id, 'seller'::public.app_role
FROM public.listings
WHERE seller_id IS NOT NULL
ON CONFLICT DO NOTHING;
