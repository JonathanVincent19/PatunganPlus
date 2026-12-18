-- Hanya pencatatan angka agregat. Job tidak memiliki langkah penghapusan Room atau Storage.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

CREATE TABLE IF NOT EXISTS public.room_cleanup_previews (
  measured_at timestamptz PRIMARY KEY DEFAULT now(),
  eligible_rooms bigint NOT NULL
);
ALTER TABLE public.room_cleanup_previews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.room_cleanup_previews FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_room_cleanup_preview()
RETURNS bigint LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  candidates bigint;
BEGIN
  SELECT count(*) INTO candidates FROM public.rooms r
  WHERE r.short_retention
    AND NOT r.ever_had_bill
    AND NOT EXISTS (SELECT 1 FROM public.bills b WHERE b.room_id = r.id)
    AND r.expires_at <= statement_timestamp()
    AND (r.upload_hold_until IS NULL OR r.upload_hold_until <= statement_timestamp());

  INSERT INTO public.room_cleanup_previews (eligible_rooms) VALUES (candidates);
  DELETE FROM public.room_cleanup_previews WHERE measured_at < now() - interval '14 days';
  RETURN candidates;
END;
$$;
REVOKE ALL ON FUNCTION public.record_room_cleanup_preview() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('patungan-room-cleanup-preview', '0 * * * *',
  'SELECT public.record_room_cleanup_preview()');
SELECT public.record_room_cleanup_preview() AS eligible_rooms;
COMMIT;
