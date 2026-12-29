-- Automatische Moderations-Strafen: Shop-Warnungen mit 24h-Frist und Beleidigungs-Verwarnungen.
-- Nicht destruktiv: bestehende Daten und Spalten bleiben erhalten.

CREATE TABLE IF NOT EXISTS public.moderation_warnings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind = ANY (ARRAY['shop_content','insult'])),
  status text NOT NULL DEFAULT 'active' CHECK (status = ANY (ARRAY['active','resolved','blocked','expired'])),
  report_id uuid REFERENCES public.reports(id) ON DELETE SET NULL,
  reason text,
  note text,
  deadline_at timestamptz,
  content_hash text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS moderation_warnings_user_kind_idx
  ON public.moderation_warnings (user_id, kind, status);
CREATE INDEX IF NOT EXISTS moderation_warnings_status_deadline_idx
  ON public.moderation_warnings (status, deadline_at);

GRANT SELECT ON public.moderation_warnings TO authenticated;
GRANT ALL ON public.moderation_warnings TO service_role;
ALTER TABLE public.moderation_warnings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "moderation_warnings_select_own" ON public.moderation_warnings;
CREATE POLICY "moderation_warnings_select_own" ON public.moderation_warnings
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "moderation_warnings_service_all" ON public.moderation_warnings;
CREATE POLICY "moderation_warnings_service_all" ON public.moderation_warnings
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);
