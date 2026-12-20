alter table public.listings
  add column if not exists moderation_at timestamptz;

comment on column public.listings.moderation_at is
  'Zeitpunkt der letzten Moderationsentscheidung (Freigabe, Sperre, Pause oder Archivierung).';
