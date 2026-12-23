-- Gesamtlimit pro digitalem Produkt: Free 75 MB, Pro 1 GB (alle Dateien zusammen).
UPDATE storage.buckets
SET file_size_limit = 1073741824
WHERE id = 'listing-files';
