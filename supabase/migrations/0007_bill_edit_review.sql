BEGIN;

-- Trigger aktivitas yang sudah ada menyentuh Room setiap kali data peserta,
-- struk, klaim, atau pembayaran berubah.
ALTER TABLE public.rooms ADD COLUMN bill_edit_revision uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN bill_edit_notice jsonb;

CREATE FUNCTION public.refresh_bill_edit_revision()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.bill_edit_revision := gen_random_uuid();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_refresh_bill_edit_revision BEFORE UPDATE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.refresh_bill_edit_revision();

-- Posisi akhir item digunakan untuk mencari ID baru sebelum menyimpan klaim.
CREATE FUNCTION public.edit_bill_checked(
  p_room_id uuid, p_bill_id uuid, p_revision uuid,
  p_bill jsonb, p_items jsonb, p_claims jsonb DEFAULT '[]', p_notice jsonb DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_revision uuid;
  v_title text;
  v_bill_id uuid;
  v_item_id uuid;
  v_group jsonb;
BEGIN
  SELECT bill_edit_revision INTO v_revision FROM public.rooms
    WHERE id = p_room_id AND cleanup_started_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND OR p_revision IS DISTINCT FROM v_revision THEN
    RAISE EXCEPTION 'BILL_EDIT_CONFLICT';
  END IF;

  IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'BILL_ITEM_LIMIT';
  END IF;

  SELECT title INTO v_title FROM public.bills WHERE room_id = p_room_id AND id = p_bill_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'BILL_EDIT_CONFLICT'; END IF;

  SELECT public.save_bill_atomic(
    p_room_id, p_bill_id, (p_bill->>'payer')::uuid, p_bill->>'title', p_bill->>'receipt',
    (p_bill->>'subtotal')::bigint, (p_bill->>'tax')::bigint, (p_bill->>'service')::bigint,
    (p_bill->>'discount')::bigint, (p_bill->>'rounding')::bigint, (p_bill->>'grand_total')::bigint,
    p_items
  ) INTO v_bill_id;

  FOR v_group IN SELECT value FROM jsonb_array_elements(p_claims) LOOP
    SELECT id INTO STRICT v_item_id FROM public.bill_items
      WHERE room_id = p_room_id AND bill_id = v_bill_id
        AND sort_order = (v_group->>'position')::integer;

    DELETE FROM public.item_claims WHERE room_id = p_room_id AND bill_item_id = v_item_id;
    INSERT INTO public.item_claims(room_id, bill_item_id, participant_id, share_count)
      SELECT p_room_id, v_item_id, p.id, (chosen->>'shareCount')::integer
      FROM jsonb_array_elements(v_group->'owners') AS chosen
      JOIN public.participants p ON p.room_id = p_room_id AND p.id = (chosen->>'participantId')::uuid;
    IF (SELECT count(*) FROM public.item_claims WHERE room_id = p_room_id AND bill_item_id = v_item_id)
        <> jsonb_array_length(v_group->'owners') THEN
      RAISE EXCEPTION 'INVALID_SPLIT_OWNERS';
    END IF;
  END LOOP;

  IF p_notice IS NOT NULL THEN
    UPDATE public.rooms SET bill_edit_notice = jsonb_build_object(
      'id', gen_random_uuid(), 'title', v_title, 'createdAt', now(), 'transfers', p_notice
    ) WHERE id = p_room_id;
  END IF;
  RETURN v_bill_id;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_bill_edit_revision() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.edit_bill_checked(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.edit_bill_checked(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb)
  TO service_role;
-- Gunakan lock yang sama agar status lunas tidak tersimpan dari ringkasan lama.
CREATE FUNCTION public.mark_payment_checked(
  p_room_id uuid, p_revision uuid, p_from uuid, p_to uuid, p_amount bigint, p_paid boolean
)
RETURNS public.settlements LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_revision uuid;
  v_record public.settlements;
BEGIN
  SELECT bill_edit_revision INTO v_revision FROM public.rooms
    WHERE id = p_room_id AND cleanup_started_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND OR p_revision IS DISTINCT FROM v_revision THEN
    RAISE EXCEPTION 'BILL_EDIT_CONFLICT';
  END IF;

  IF (SELECT count(*) FROM public.participants WHERE room_id = p_room_id AND id IN (p_from, p_to)) <> 2 THEN
    RAISE EXCEPTION 'INVALID_SETTLEMENT_PARTICIPANTS';
  END IF;

  INSERT INTO public.settlements (room_id, from_participant_id, to_participant_id, amount, is_paid, paid_at)
    VALUES (p_room_id, p_from, p_to, p_amount, p_paid, CASE WHEN p_paid THEN now() END)
  ON CONFLICT (room_id, from_participant_id, to_participant_id)
    DO UPDATE SET amount = excluded.amount, is_paid = excluded.is_paid, paid_at = excluded.paid_at
  RETURNING * INTO v_record;
  RETURN v_record;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_payment_checked(uuid,uuid,uuid,uuid,bigint,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_payment_checked(uuid,uuid,uuid,uuid,bigint,boolean) TO service_role;

COMMIT;
