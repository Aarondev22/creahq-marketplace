-- Feld „Kompatibel mit“ für digitale Produkte (z. B. Blender 4.x+, Photoshop, Figma).
alter table public.listings
  add column if not exists compatibility text;

comment on column public.listings.compatibility is 'Vom Verkäufer angegebene Kompatibilität, z. B. Blender 4.x+, Photoshop.';
