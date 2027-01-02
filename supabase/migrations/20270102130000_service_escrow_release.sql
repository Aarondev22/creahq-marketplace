-- 10-Tage-Treuhand für Service-Aufträge: Freigabe der Auszahlung nachvollziehbar speichern.
-- WICHTIG: Diese Migration muss noch in Lovable Cloud eingespielt werden.
-- Nicht-destruktiv: nur eine optionale Spalte und Indizes.

ALTER TABLE public.service_orders
  ADD COLUMN IF NOT EXISTS escrow_released_at timestamptz;

CREATE INDEX IF NOT EXISTS service_orders_escrow_delivered_idx
  ON public.service_orders (status, delivered_at)
  WHERE escrow_released_at IS NULL;

CREATE INDEX IF NOT EXISTS service_orders_escrow_completed_idx
  ON public.service_orders (status, completed_at)
  WHERE escrow_released_at IS NULL;
