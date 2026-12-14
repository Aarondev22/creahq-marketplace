ALTER TABLE public.disputes
  ADD COLUMN IF NOT EXISTS seller_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS disputes_escalated_created_idx
  ON public.disputes (created_at DESC)
  WHERE status = 'investigating';

CREATE UNIQUE INDEX IF NOT EXISTS disputes_active_order_seller_unique
  ON public.disputes (order_id, seller_id, opened_by)
  WHERE seller_id IS NOT NULL
    AND status IN ('open', 'investigating');

DROP POLICY IF EXISTS "disp_buyer_insert" ON public.disputes;
CREATE POLICY "disp_buyer_insert" ON public.disputes
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = opened_by
    AND seller_id IS NOT NULL
    AND conversation_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.orders o
      JOIN public.order_items oi ON oi.order_id = o.id
      WHERE o.id = disputes.order_id
        AND o.buyer_id = auth.uid()
        AND oi.seller_id = disputes.seller_id
    )
    AND EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = disputes.conversation_id
        AND c.buyer_id = auth.uid()
        AND c.seller_id = disputes.seller_id
    )
  );

CREATE OR REPLACE FUNCTION public.buyer_decide_dispute(
  p_dispute_id uuid,
  p_resolved boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.disputes
  SET status = CASE WHEN p_resolved THEN 'resolved_buyer' ELSE 'investigating' END,
      resolved_at = CASE WHEN p_resolved THEN now() ELSE NULL END
  WHERE id = p_dispute_id
    AND opened_by = auth.uid()
    AND status = 'open'
    AND EXISTS (
      SELECT 1
      FROM public.messages m
      WHERE m.conversation_id = disputes.conversation_id
        AND m.sender_id = disputes.seller_id
        AND m.created_at >= disputes.created_at
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dispute not found or no longer awaiting buyer decision';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.buyer_decide_dispute(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buyer_decide_dispute(uuid, boolean) TO authenticated;
