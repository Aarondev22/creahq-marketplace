-- Sofort-Veröffentlichung: alte Trigger entfernen, die neue Produkte wieder auf draft/pending setzen.
drop trigger if exists force_seller_listings_into_moderation on public.listings;
drop function if exists public.force_seller_listings_into_moderation();

drop trigger if exists force_listings_moderation on public.listings;
drop function if exists public.force_listings_moderation();

-- Alte hängende Prüfungen freigeben.
update public.listings
set moderation_status = 'approved', moderation_note = null
where status = 'published' and moderation_status = 'pending';

-- Revisionssichere Widerrufs-Zustimmung je Bestellung.
alter table public.orders add column if not exists download_consent_at timestamptz;
alter table public.orders add column if not exists download_consent_version text;

-- Sicherstellen, dass neue Listings standardmäßig veröffentlicht werden.
alter table public.listings alter column status set default 'published';
alter table public.listings alter column moderation_status set default 'approved';
