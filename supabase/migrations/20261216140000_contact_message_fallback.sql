-- Kontaktformular: auch ohne Support-Chat speicherbar (z. B. wenn der Absender selbst der einzige Admin/Founder ist).
DROP POLICY IF EXISTS "anyone can send contact message" ON public.contact_messages;

CREATE POLICY "anyone can send contact message"
  ON public.contact_messages FOR INSERT TO anon, authenticated
  WITH CHECK (
    (sender_id IS NULL AND conversation_id IS NULL)
    OR (
      auth.uid() = sender_id
      AND (
        conversation_id IS NULL
        OR EXISTS (
          SELECT 1
          FROM public.conversations c
          WHERE c.id = conversation_id
            AND c.buyer_id = auth.uid()
        )
      )
    )
  );
