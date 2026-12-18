-- Hanya sesudah 0005 dan rilis UI. Ulangi sampai UPDATE 0.
-- Room tanpa expires_at tetap aman selama backfill berlangsung.
ALTER TABLE public.rooms
  ALTER COLUMN expires_at SET DEFAULT (now() + interval '24 hours'),
  ALTER COLUMN short_retention SET DEFAULT true;

WITH batch AS (
  SELECT id FROM public.rooms WHERE expires_at IS NULL
  ORDER BY id LIMIT 500 FOR UPDATE SKIP LOCKED
)
UPDATE public.rooms r
SET expires_at = clock_timestamp() + interval '720 hours',
    ever_had_bill = r.ever_had_bill OR EXISTS (SELECT 1 FROM public.bills b WHERE b.room_id = r.id)
FROM batch WHERE r.id = batch.id;
