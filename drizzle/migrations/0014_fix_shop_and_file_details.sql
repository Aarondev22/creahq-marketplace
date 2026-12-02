GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO anon, authenticated;
CREATE OR REPLACE FUNCTION public.public_listing_file_info(_listing_id uuid)
RETURNS TABLE(file_name text, size_bytes bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT f.file_name, f.size_bytes FROM public.listing_files f JOIN public.listings l ON l.id=f.listing_id
 WHERE f.listing_id=_listing_id AND l.status='published' AND l.moderation_status='approved' $$;
GRANT EXECUTE ON FUNCTION public.public_listing_file_info(uuid) TO anon, authenticated;