-- Produkte werden direkt veröffentlicht: alten Moderations-Trigger entfernen
-- und bereits zum Verkauf stehende, aber noch nicht freigegebene Produkte freigeben.
DROP TRIGGER IF EXISTS force_seller_listings_into_moderation ON public.listings;
DROP FUNCTION IF EXISTS public.force_seller_listings_into_moderation();

UPDATE public.listings
SET moderation_status = 'approved',
    moderation_note = NULL
WHERE status = 'published'
  AND moderation_status = 'pending';
