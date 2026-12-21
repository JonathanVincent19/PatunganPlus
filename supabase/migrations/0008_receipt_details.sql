BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public.rooms ADD COLUMN bill_edit_history jsonb NOT NULL DEFAULT '[]';
ALTER TABLE public.bill_items
  ADD COLUMN notes text CHECK (char_length(notes) <= 240),
  ADD COLUMN is_taxable boolean NOT NULL DEFAULT true,
  ADD COLUMN has_service boolean NOT NULL DEFAULT true,
  ADD COLUMN shared_fee boolean NOT NULL DEFAULT false;

CREATE TABLE public.bill_payments (
  bill_id uuid NOT NULL REFERENCES public.bills(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED,
  amount bigint NOT NULL CHECK (amount BETWEEN 1 AND 1000000000),
  PRIMARY KEY (bill_id, participant_id)
);
CREATE INDEX bill_payments_participant_idx ON public.bill_payments(participant_id);
ALTER TABLE public.bill_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bill_payments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.bill_payments TO service_role;

-- Satu transaksi untuk alur tambah dan edit. Fungsi 0007 tetap menangani konflik dan klaim.
CREATE FUNCTION public.save_bill_details(
  p_room_id uuid, p_bill_id uuid, p_revision uuid, p_bill jsonb, p_items jsonb,
  p_claims jsonb, p_notice jsonb, p_payments jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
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
  ELSE
    SELECT public.edit_bill_checked(p_room_id,p_bill_id,p_revision,p_bill,p_items,p_claims,p_notice) INTO v_id;
    IF p_notice IS NOT NULL AND v_previous IS NOT NULL THEN
      UPDATE public.rooms SET bill_edit_history =
        (jsonb_build_array(v_previous) || bill_edit_history) - 9 WHERE id = p_room_id;
    END IF;
  END IF;

  UPDATE public.bill_items i SET
    notes = nullif(j->>'notes', ''),
    is_taxable = coalesce((j->>'is_taxable')::boolean,true),
    has_service = coalesce((j->>'has_service')::boolean,true),
    shared_fee = coalesce((j->>'shared_fee')::boolean,false)
  FROM jsonb_array_elements(p_items) j
  WHERE i.bill_id = v_id AND i.room_id = p_room_id AND i.sort_order = (j->>'sort_order')::int;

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
-- Gabungkan hanya peserta tanpa rekening, DP, struk dibayar atau riwayat lunas.
CREATE FUNCTION public.merge_guest_claims(p_room_id uuid, p_revision uuid, p_source uuid, p_target uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.rooms WHERE id=p_room_id AND bill_edit_revision=p_revision
    AND cleanup_started_at IS NULL AND bill_edit_notice IS NULL FOR NO KEY UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'BILL_EDIT_CONFLICT'; END IF;
  IF (SELECT count(*) FROM public.participants WHERE room_id=p_room_id AND id IN (p_source,p_target)) <> 2
    OR EXISTS (SELECT 1 FROM public.participants WHERE id=p_source AND
      (payment_method IS NOT NULL OR payment_account IS NOT NULL))
    OR EXISTS (SELECT 1 FROM public.bills WHERE room_id=p_room_id AND paid_by_participant_id=p_source)
    OR EXISTS (SELECT 1 FROM public.bill_payments WHERE participant_id=p_source)
    OR EXISTS (SELECT 1 FROM public.settlements WHERE room_id=p_room_id AND is_paid)
    THEN RAISE EXCEPTION 'MERGE_UNAVAILABLE'; END IF;

  INSERT INTO public.item_claims AS c(room_id,bill_item_id,participant_id,share_count)
    SELECT p_room_id,bill_item_id,p_target,share_count FROM public.item_claims
      WHERE room_id=p_room_id AND participant_id=p_source
    ON CONFLICT (bill_item_id,participant_id) DO UPDATE
      SET share_count = c.share_count + excluded.share_count;
  IF EXISTS (SELECT 1 FROM public.item_claims WHERE room_id=p_room_id AND participant_id=p_target
      AND share_count > 99) THEN RAISE EXCEPTION 'SHARE_LIMIT'; END IF;
  DELETE FROM public.participants WHERE room_id=p_room_id AND id=p_source;
  RETURN p_target;
END;
$$;
REVOKE ALL ON FUNCTION public.merge_guest_claims(uuid,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_guest_claims(uuid,uuid,uuid,uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
