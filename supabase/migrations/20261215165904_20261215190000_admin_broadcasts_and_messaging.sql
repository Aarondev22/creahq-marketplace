/*
# Admin-Post: Massen-Nachrichten an Nutzergruppen

1. Neue Tabelle
- `admin_broadcasts`
  - `id` (uuid, primary key)
  - `title` (text, not null) – Betreff der Massen-Nachricht
  - `body` (text, not null) – Inhalt der Massen-Nachricht
  - `audience` (text, not null) – Zielgruppe: "all" | "seller" | "pro" | "verified"
  - `recipient_count` (integer, not null) – wie viele Nutzer erreicht wurden
  - `sent_by` (uuid, not null) – Admin, der den Versand ausgelöst hat
  - `created_at` (timestamptz, default now())

2. Sicherheit
- RLS aktiviert, keine Policies: niemand kann über den Data API-Zugriff lesen oder
  schreiben (deny-by-default). Das Admin-Panel liest und schreibt ausschließlich
  serverseitig mit der Service-Rolle.
- Grants nur für `service_role` (INSERT + SELECT), da die Server-Funktionen damit laufen.
- Zusätzlich sichert die Migration das INSERT-Grant auf `notifications` für
  `service_role` ab, falls es fehlt – Massen-Nachrichten landen dort pro Nutzer.

3. Hinweise
- Einzel-Nachrichten an Nutzer laufen über die bestehenden `conversations`/`messages`-
  Tabellen und brauchen kein neues Schema.
- Die Migration ist idempotent aufgebaut.
*/

CREATE TABLE IF NOT EXISTS admin_broadcasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL,
  audience text NOT NULL CHECK (audience IN ('all', 'seller', 'pro', 'verified')),
  recipient_count integer NOT NULL DEFAULT 0,
  sent_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE admin_broadcasts ENABLE ROW LEVEL SECURITY;

GRANT INSERT, SELECT ON admin_broadcasts TO service_role;
GRANT INSERT ON notifications TO service_role;
