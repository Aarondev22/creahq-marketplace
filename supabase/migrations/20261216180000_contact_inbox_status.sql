-- Kontakt-Postfach: drei Bereiche (neu, im Chat, abgeschlossen).
ALTER TABLE public.contact_messages
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'new';

ALTER TABLE public.contact_messages
  DROP CONSTRAINT IF EXISTS contact_messages_status_check;

ALTER TABLE public.contact_messages
  ADD CONSTRAINT contact_messages_status_check CHECK (status IN ('new', 'chat', 'closed'));

UPDATE public.contact_messages
SET status = CASE
  WHEN handled THEN 'closed'
  WHEN conversation_id IS NOT NULL THEN 'chat'
  ELSE 'new'
END
WHERE status = 'new' AND (handled OR conversation_id IS NOT NULL);
