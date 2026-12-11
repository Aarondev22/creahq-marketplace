ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS shop_imprint text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_shop_imprint_length'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_shop_imprint_length
      CHECK (shop_imprint IS NULL OR char_length(shop_imprint) <= 2000);
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
