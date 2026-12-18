-- Null berarti kebijakan belum diumumkan. Aktivasi terpisah di supabase/operations.
BEGIN;
SET LOCAL lock_timeout = '3s';

ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS last_activity_at timestamptz,
  ADD COLUMN IF NOT EXISTS ever_had_bill boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS upload_hold_until timestamptz,
  ADD COLUMN IF NOT EXISTS cleanup_started_at timestamptz;
ALTER TABLE public.rooms ALTER COLUMN last_activity_at SET DEFAULT now();

CREATE INDEX IF NOT EXISTS rooms_expiration_idx ON public.rooms (expires_at, id)
  WHERE expires_at IS NOT NULL;

-- Satu baris Room menjadi titik sinkronisasi antara mutasi dan cleanup.
CREATE OR REPLACE FUNCTION public.record_room_activity(p_room_id uuid, p_bill boolean DEFAULT false)
RETURNS timestamptz LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  deadline timestamptz;
BEGIN
  UPDATE public.rooms
  SET last_activity_at = greatest(last_activity_at, statement_timestamp()),
      ever_had_bill = ever_had_bill OR p_bill,
      expires_at = CASE WHEN expires_at IS NOT NULL THEN
        greatest(expires_at, statement_timestamp() +
          CASE WHEN ever_had_bill OR p_bill THEN interval '720 hours' ELSE interval '24 hours' END)
      END
  WHERE id = p_room_id AND cleanup_started_at IS NULL
  RETURNING expires_at INTO deadline;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_UNAVAILABLE';
  END IF;
  RETURN deadline;
END;
$$;

CREATE OR REPLACE FUNCTION public.touch_room_on_change()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  target uuid;
BEGIN
  target := CASE WHEN TG_OP = 'DELETE' THEN OLD.room_id ELSE NEW.room_id END;
  -- Saat ON DELETE CASCADE induk sudah dihapus oleh transaksi ini.
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM public.rooms WHERE id = target) THEN
    RETURN NULL;
  END IF;
  PERFORM public.record_room_activity(target, TG_TABLE_NAME = 'bills');
  RETURN NULL;
END;
$$;

DO $$
DECLARE
  child text;
BEGIN
  FOREACH child IN ARRAY ARRAY['participants','bills','bill_items','item_claims','settlements'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_record_activity ON public.%I', child);
    EXECUTE format('CREATE TRIGGER trg_record_activity AFTER INSERT OR UPDATE OR DELETE
      ON public.%I FOR EACH ROW EXECUTE FUNCTION public.touch_room_on_change()', child);
  END LOOP;
END;
$$;

-- Beri waktu untuk upload dan simpan struk tanpa mencatatnya sebagai transaksi.
CREATE OR REPLACE FUNCTION public.hold_room_for_upload(p_room_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  UPDATE public.rooms SET upload_hold_until = clock_timestamp() + interval '1 hour'
    WHERE id = p_room_id AND cleanup_started_at IS NULL;
  RETURN FOUND;
END;
$$;

-- Daftar simulasi bisa kedaluwarsa. Cek ulang di bawah lock, lewati Room yang sibuk.
CREATE OR REPLACE FUNCTION public.begin_room_cleanup(p_room_id uuid, p_empty_only boolean)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM 1 FROM public.rooms
  WHERE id = p_room_id AND expires_at <= statement_timestamp()
    AND (upload_hold_until IS NULL OR upload_hold_until <= statement_timestamp())
    AND (p_empty_only IS FALSE OR (NOT ever_had_bill AND NOT EXISTS
      (SELECT 1 FROM public.bills WHERE room_id = p_room_id)))
  FOR NO KEY UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.rooms SET cleanup_started_at = coalesce(cleanup_started_at, clock_timestamp())
    WHERE id = p_room_id;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_room_activity(uuid,boolean),
  public.hold_room_for_upload(uuid),
  public.touch_room_on_change(), public.begin_room_cleanup(uuid,boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_room_activity(uuid,boolean),
  public.hold_room_for_upload(uuid),
  public.begin_room_cleanup(uuid,boolean) TO service_role;
COMMIT;
