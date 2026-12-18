BEGIN;
SET LOCAL lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.begin_room_cleanup(p_room_id uuid, p_empty_only boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM 1 FROM public.rooms
  WHERE id = p_room_id AND expires_at <= statement_timestamp()
    AND (upload_hold_until IS NULL OR upload_hold_until <= statement_timestamp())
    AND (p_empty_only IS FALSE OR (short_retention AND NOT ever_had_bill AND NOT EXISTS
      (SELECT 1 FROM public.bills WHERE room_id = p_room_id)))
  FOR NO KEY UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.rooms SET cleanup_started_at = coalesce(cleanup_started_at, clock_timestamp())
    WHERE id = p_room_id;
  RETURN true;
END;
$$;

COMMIT;
