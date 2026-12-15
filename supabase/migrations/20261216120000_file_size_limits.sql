-- Gesamtlimit pro digitalem Produkt: Free 200 MB, Pro 1,5 GB (alle Dateien zusammen).
-- Storage-Bucket-Limit so setzen, dass einzelne Dateien bis zur Pro-Gesamtgrenze möglich sind.
UPDATE storage.buckets
SET file_size_limit = 1610612736
WHERE id = 'listing-files';
