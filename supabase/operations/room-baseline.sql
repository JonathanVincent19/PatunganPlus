-- Agregat saja. Bisa dijalankan sebelum migrasi 0004.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';
SELECT now() AS measured_at, pg_database_size(current_database()) AS database_bytes,
  count(*) AS rooms,
  count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM public.bills b WHERE b.room_id = r.id)) AS empty_rooms,
  count(*) FILTER (WHERE created_at >= now() - interval '24 hours') AS created_last_24h
FROM public.rooms r;
SELECT count(*) AS receipt_files, coalesce(sum((metadata->>'size')::bigint),0) AS receipt_bytes,
  count(*) FILTER (WHERE created_at >= now() - interval '24 hours') AS uploaded_last_24h
FROM storage.objects WHERE bucket_id = 'receipts';
COMMIT;
