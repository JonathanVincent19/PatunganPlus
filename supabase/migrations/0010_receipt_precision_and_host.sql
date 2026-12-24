BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- Jangan menebak pembuat Room lama dari urutan beberapa INSERT serentak.
ALTER TABLE public.participants ADD CONSTRAINT participants_room_pair UNIQUE(room_id, id);
ALTER TABLE public.rooms
  ADD COLUMN host_participant_id uuid,
  ADD COLUMN host_key_hash text,
  ADD CONSTRAINT room_host_pair CHECK ((host_participant_id IS NULL) = (host_key_hash IS NULL)),
  ADD CONSTRAINT room_host_fk FOREIGN KEY (id, host_participant_id)
    REFERENCES public.participants(room_id, id) DEFERRABLE INITIALLY DEFERRED;

CREATE FUNCTION public.create_room_with_host(p_slug text, p_title text, p_participants jsonb, p_host_hash text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_room uuid;
  v_host uuid := (p_participants->0->>'id')::uuid;
BEGIN
  IF v_host IS NULL OR p_host_hash IS NULL OR length(p_host_hash) <> 64 THEN
    RAISE EXCEPTION 'INVALID_HOST';
  END IF;
  INSERT INTO public.rooms(slug, title, host_participant_id, host_key_hash)
    VALUES(p_slug, p_title, v_host, p_host_hash) RETURNING id INTO v_room;
  INSERT INTO public.participants(id, room_id, name, payment_method, payment_account, avatar_color)
    SELECT (p->>'id')::uuid, v_room, p->>'name', p->>'payment_method', p->>'payment_account', p->>'avatar_color'
    FROM jsonb_array_elements(p_participants) p;
  RETURN v_room;
END;
$$;
REVOKE ALL ON FUNCTION public.create_room_with_host(text,text,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_room_with_host(text,text,jsonb,text) TO service_role;

ALTER TABLE public.bills ADD COLUMN charges_sen jsonb;
ALTER TABLE public.bill_items
  ADD COLUMN unit_price_sen bigint CHECK(unit_price_sen BETWEEN 0 AND 10000000000),
  ADD COLUMN total_price_sen bigint CHECK(total_price_sen BETWEEN 0 AND 10000000000),
  ADD CONSTRAINT item_sen_pair CHECK((unit_price_sen IS NULL) = (total_price_sen IS NULL));

CREATE OR REPLACE FUNCTION public.save_bill_details(
  p_room_id uuid, p_bill_id uuid, p_revision uuid, p_bill jsonb, p_items jsonb,
  p_claims jsonb, p_notice jsonb, p_payments jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
  v_group jsonb;
  v_item_id uuid;
  v_total bigint := (p_bill->>'grand_total')::bigint;
  v_payer uuid := (p_bill->>'payer')::uuid;
  v_previous jsonb;
BEGIN
  SELECT bill_edit_notice INTO v_previous FROM public.rooms
    WHERE id = p_room_id AND cleanup_started_at IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'BILL_EDIT_CONFLICT'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.participants WHERE id = v_payer AND room_id = p_room_id)
    OR jsonb_array_length(p_payments) > 49 OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'INVALID_BILL';
  END IF;
  IF p_bill_id IS NULL THEN
    SELECT public.save_bill_atomic(p_room_id, NULL, v_payer, p_bill->>'title', p_bill->>'receipt',
      (p_bill->>'subtotal')::bigint, (p_bill->>'tax')::bigint, (p_bill->>'service')::bigint,
      (p_bill->>'discount')::bigint, (p_bill->>'rounding')::bigint, v_total, p_items) INTO v_id;

    -- Klaim dari editor baru belum punya ID sebelum item disimpan.
    FOR v_group IN SELECT value FROM jsonb_array_elements(p_claims) LOOP
      SELECT id INTO STRICT v_item_id FROM public.bill_items
        WHERE room_id = p_room_id AND bill_id = v_id AND sort_order = (v_group->>'position')::integer;
      INSERT INTO public.item_claims(room_id, bill_item_id, participant_id, share_count)
        SELECT p_room_id, v_item_id, p.id, (chosen->>'shareCount')::integer
        FROM jsonb_array_elements(v_group->'owners') AS chosen
        JOIN public.participants p ON p.room_id = p_room_id AND p.id = (chosen->>'participantId')::uuid;
      IF (SELECT count(*) FROM public.item_claims WHERE bill_item_id = v_item_id)
          <> jsonb_array_length(v_group->'owners') THEN
        RAISE EXCEPTION 'INVALID_CLAIMS';
      END IF;
    END LOOP;
  ELSE
    SELECT public.edit_bill_checked(p_room_id,p_bill_id,p_revision,p_bill,p_items,p_claims,p_notice) INTO v_id;
    IF p_notice IS NOT NULL AND v_previous IS NOT NULL THEN
      UPDATE public.rooms SET bill_edit_history =
        (jsonb_build_array(v_previous) || bill_edit_history) - 9 WHERE id = p_room_id;
    END IF;
  END IF;

  UPDATE public.bills SET charges_sen = p_bill->'sen' WHERE id = v_id AND room_id = p_room_id;
  UPDATE public.bill_items i SET
    unit_price_sen = (j->>'unit_price_sen')::bigint,
    total_price_sen = (j->>'total_price_sen')::bigint,
    notes = nullif(j->>'notes', ''),
    is_taxable = coalesce((j->>'is_taxable')::boolean,true),
    has_service = coalesce((j->>'has_service')::boolean,true),
    shared_fee = coalesce((j->>'shared_fee')::boolean,false)
  FROM jsonb_array_elements(p_items) j
  WHERE i.bill_id = v_id AND i.room_id = p_room_id AND i.sort_order = (j->>'sort_order')::int;

  IF p_bill ? 'sen' AND (
    SELECT round((sum(coalesce(total_price_sen, total_price * 100)) +
      (p_bill->'sen'->>'taxAmount')::bigint + (p_bill->'sen'->>'serviceCharge')::bigint -
      (p_bill->'sen'->>'discountAmount')::bigint + (p_bill->'sen'->>'roundingAdjustment')::bigint) / 100)
    FROM public.bill_items WHERE bill_id = v_id
  ) IS DISTINCT FROM v_total THEN
    RAISE EXCEPTION 'INVALID_SEN';
  END IF;

  DELETE FROM public.bill_payments WHERE bill_id = v_id;
  INSERT INTO public.bill_payments(bill_id,participant_id,amount)
    SELECT v_id, p.id, (j->>'amount')::bigint FROM jsonb_array_elements(p_payments) j
    JOIN public.participants p ON p.id = (j->>'participantId')::uuid
      AND p.room_id = p_room_id AND p.id <> v_payer;
  IF (SELECT count(*) FROM public.bill_payments WHERE bill_id = v_id) <> jsonb_array_length(p_payments)
    OR (SELECT sum(amount) FROM public.bill_payments WHERE bill_id = v_id) >= v_total THEN
    RAISE EXCEPTION 'INVALID_PAYMENTS';
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_bill_details(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_bill_details(uuid,uuid,uuid,jsonb,jsonb,jsonb,jsonb,jsonb)
  TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
