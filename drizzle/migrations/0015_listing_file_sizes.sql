UPDATE public.listing_files lf
SET size_bytes = (o.metadata->>'size')::bigint
FROM storage.objects o
WHERE lf.size_bytes IS NULL
  AND o.bucket_id = 'listing-files'
  AND o.name = lf.file_path
  AND (o.metadata->>'size') ~ '^[0-9]+$';

CREATE OR REPLACE FUNCTION public.public_listing_file_info(_listing_id uuid)
RETURNS TABLE(file_name text, size_bytes bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT f.file_name,
  COALESCE(f.size_bytes, (SELECT CASE WHEN (o.metadata->>'size') ~ '^[0-9]+$' THEN (o.metadata->>'size')::bigint END FROM storage.objects o WHERE o.bucket_id='listing-files' AND o.name=f.file_path LIMIT 1))
 FROM public.listing_files f JOIN public.listings l ON l.id=f.listing_id
 WHERE f.listing_id=_listing_id AND l.status='published' AND l.moderation_status='approved' $$;
GRANT EXECUTE ON FUNCTION public.public_listing_file_info(uuid) TO anon, authenticated;