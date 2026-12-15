-- KI-Autopilot für Meldungen und Bestellfälle + Mehrfach-Zielgruppen für Admin-Post.

ALTER TABLE public.reports
  ADD COLUMN IF NOT EXISTS ai_handled boolean NOT NULL DEFAULT false;

ALTER TABLE public.disputes
  ADD COLUMN IF NOT EXISTS ai_handled boolean NOT NULL DEFAULT false;

-- Admin-Post kann jetzt mehrere Zielgruppen gleichzeitig adressieren
-- (z. B. "all,seller" oder "custom" für bestimmte Nutzer).
ALTER TABLE public.admin_broadcasts
  DROP CONSTRAINT IF EXISTS admin_broadcasts_audience_check;
