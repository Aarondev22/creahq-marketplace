-- Anliegen und Wichtigkeit für Kontaktnachrichten (Tarif-Anfragen = wichtig).
ALTER TABLE public.contact_messages
  ADD COLUMN IF NOT EXISTS topic text,
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal';

ALTER TABLE public.contact_messages
  DROP CONSTRAINT IF EXISTS contact_messages_priority_check;
ALTER TABLE public.contact_messages
  ADD CONSTRAINT contact_messages_priority_check CHECK (priority IN ('normal', 'high'));
