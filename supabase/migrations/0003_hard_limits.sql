-- ============================================================================
-- Patungan+ Hard Limits Migration (0003_hard_limits.sql)
-- ============================================================================
-- Batas keras di level database sebagai lapisan kedua di belakang validasi aplikasi
-- (src/lib/validators/limits.ts). Angka di sini harus sama dengan file tersebut.
--
--   Nominal per kolom (item, pajak, service, diskon)  <= Rp 100.000.000
--   Pembulatan                                        +/- Rp 100.000
--   Grand total per struk                             <= Rp 1.000.000.000
--   Peserta per room                                  <= 50
--   Struk per room                                    <= 100
--   Item per struk                                    <= 200
--
-- CHECK constraint dibuat NOT VALID: baris lama tidak dipindai, tetapi insert dan update
-- baru langsung diperiksa. Setelah memastikan tidak ada baris lama yang melanggar, jalankan
-- ALTER TABLE ... VALIDATE CONSTRAINT <nama>; untuk menegakkannya pada seluruh data.
-- Migrasi ini aman dijalankan ulang.
-- ============================================================================

-- 1. CHECK nominal -----------------------------------------------------------
ALTER TABLE public.bills DROP CONSTRAINT IF EXISTS chk_bills_amount_limits;
ALTER TABLE public.bills
  ADD CONSTRAINT chk_bills_amount_limits CHECK (
    subtotal <= 1200000000
    AND tax_amount <= 100000000
    AND service_charge <= 100000000
    AND discount_amount <= 100000000
    AND rounding_adjustment BETWEEN -100000 AND 100000
    AND grand_total <= 1000000000
  ) NOT VALID;

ALTER TABLE public.bill_items DROP CONSTRAINT IF EXISTS chk_bill_items_amount_limits;
ALTER TABLE public.bill_items
  ADD CONSTRAINT chk_bill_items_amount_limits CHECK (
    unit_price <= 100000000
    AND total_price <= 100000000
    AND quantity <= 999
  ) NOT VALID;

-- 2. Path foto struk harus <room.id>/<uuid>.<ext> -----------------------------
ALTER TABLE public.bills DROP CONSTRAINT IF EXISTS chk_bills_receipt_path_format;
ALTER TABLE public.bills
  ADD CONSTRAINT chk_bills_receipt_path_format CHECK (
    receipt_image_path IS NULL
    OR receipt_image_path ~ (
      '^' || room_id::text
      || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|heic|heif)$'
    )
  ) NOT VALID;

-- 3. Batas jumlah baris, dikunci per room agar tidak bisa dilewati request paralel ----
CREATE OR REPLACE FUNCTION public.enforce_room_row_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_limit INTEGER := TG_ARGV[0]::INTEGER;
  v_count INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended('room_limit:' || TG_TABLE_NAME || ':' || NEW.room_id::text, 0)
  );
  EXECUTE format('SELECT count(*) FROM public.%I WHERE room_id = $1', TG_TABLE_NAME)
    INTO v_count
    USING NEW.room_id;
  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'ROOM_LIMIT_REACHED:%', TG_TABLE_NAME
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_bill_item_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended('bill_item_limit:' || NEW.bill_id::text, 0)
  );
  SELECT count(*) INTO v_count FROM public.bill_items WHERE bill_id = NEW.bill_id;
  IF v_count >= 200 THEN
    RAISE EXCEPTION 'BILL_ITEM_LIMIT_REACHED'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_participants_limit ON public.participants;
CREATE TRIGGER trg_participants_limit
  BEFORE INSERT ON public.participants
  FOR EACH ROW EXECUTE FUNCTION public.enforce_room_row_limit(50);

DROP TRIGGER IF EXISTS trg_bills_limit ON public.bills;
CREATE TRIGGER trg_bills_limit
  BEFORE INSERT ON public.bills
  FOR EACH ROW EXECUTE FUNCTION public.enforce_room_row_limit(100);

DROP TRIGGER IF EXISTS trg_bill_items_limit ON public.bill_items;
CREATE TRIGGER trg_bill_items_limit
  BEFORE INSERT ON public.bill_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_bill_item_limit();

-- 4. save_bill_atomic: tolak ID item kembar ------------------------------------
-- CREATE OR REPLACE mempertahankan GRANT/REVOKE yang sudah ada dari migrasi 0001.
CREATE OR REPLACE FUNCTION public.save_bill_atomic(
  p_room_id UUID,
  p_bill_id UUID,
  p_paid_by_participant_id UUID,
  p_title TEXT,
  p_receipt_image_path TEXT,
  p_subtotal BIGINT,
  p_tax_amount BIGINT,
  p_service_charge BIGINT,
  p_discount_amount BIGINT,
  p_rounding_adjustment BIGINT,
  p_grand_total BIGINT,
  p_items JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_bill_id UUID;
  v_keep_ids UUID[];
  v_item JSONB;
  v_items_sum BIGINT;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) < 1 THEN
    RAISE EXCEPTION 'BILL_ITEMS_REQUIRED';
  END IF;
  -- Tolak ID item kembar: dua entri dengan ID sama meng-update baris yang sama dua kali
  -- sehingga jumlah baris tidak lagi cocok dengan subtotal.
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_items) AS elem
    WHERE elem->>'id' IS NOT NULL AND elem->>'id' <> ''
    GROUP BY lower(elem->>'id')
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_ITEM_IDS';
  END IF;

  -- Validasi pembayar sah di room ini
  IF NOT EXISTS (
    SELECT 1 FROM public.participants
    WHERE id = p_paid_by_participant_id AND room_id = p_room_id
  ) THEN
    RAISE EXCEPTION 'PAYER_NOT_IN_ROOM';
  END IF;

  -- Validasi jumlah total_price item === p_subtotal
  SELECT COALESCE(SUM((elem->>'total_price')::BIGINT), 0)
  INTO v_items_sum
  FROM jsonb_array_elements(p_items) AS elem;

  IF v_items_sum <> p_subtotal THEN
    RAISE EXCEPTION 'SUBTOTAL_MISMATCH';
  END IF;

  IF p_bill_id IS NULL THEN
    INSERT INTO public.bills (
      room_id, paid_by_participant_id, title, receipt_image_path,
      subtotal, tax_amount, service_charge, discount_amount,
      rounding_adjustment, grand_total
    )
    VALUES (
      p_room_id, p_paid_by_participant_id, p_title, p_receipt_image_path,
      p_subtotal, p_tax_amount, p_service_charge, p_discount_amount,
      p_rounding_adjustment, p_grand_total
    )
    RETURNING id INTO v_bill_id;
  ELSE
    UPDATE public.bills
    SET
      paid_by_participant_id = p_paid_by_participant_id,
      title = p_title,
      receipt_image_path = COALESCE(p_receipt_image_path, receipt_image_path),
      subtotal = p_subtotal,
      tax_amount = p_tax_amount,
      service_charge = p_service_charge,
      discount_amount = p_discount_amount,
      rounding_adjustment = p_rounding_adjustment,
      grand_total = p_grand_total
    WHERE id = p_bill_id AND room_id = p_room_id
    RETURNING id INTO v_bill_id;

    IF v_bill_id IS NULL THEN
      RAISE EXCEPTION 'BILL_NOT_FOUND_IN_ROOM';
    END IF;

    -- Kumpulkan ID item yang dipertahankan agar klaim peserta tetap utuh
    SELECT COALESCE(array_agg((elem->>'id')::UUID), '{}'::UUID[])
    INTO v_keep_ids
    FROM jsonb_array_elements(p_items) AS elem
    WHERE elem->>'id' IS NOT NULL AND elem->>'id' <> '';

    -- Hapus HANYA item yang memang dihapus user
    DELETE FROM public.bill_items
    WHERE bill_id = v_bill_id
      AND room_id = p_room_id
      AND NOT (id = ANY(v_keep_ids));
  END IF;

  -- Update item lama by id (jika edit) atau insert item baru
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF p_bill_id IS NOT NULL AND v_item->>'id' IS NOT NULL AND v_item->>'id' <> '' THEN
      UPDATE public.bill_items
      SET
        name = v_item->>'name',
        quantity = (v_item->>'quantity')::INTEGER,
        unit_price = (v_item->>'unit_price')::BIGINT,
        total_price = (v_item->>'total_price')::BIGINT,
        sort_order = (v_item->>'sort_order')::INTEGER
      WHERE id = (v_item->>'id')::UUID
        AND bill_id = v_bill_id
        AND room_id = p_room_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'BILL_ITEM_NOT_FOUND_IN_BILL';
      END IF;
    ELSE
      INSERT INTO public.bill_items (
        bill_id, room_id, name, quantity, unit_price, total_price, sort_order
      )
      VALUES (
        v_bill_id,
        p_room_id,
        v_item->>'name',
        (v_item->>'quantity')::INTEGER,
        (v_item->>'unit_price')::BIGINT,
        (v_item->>'total_price')::BIGINT,
        (v_item->>'sort_order')::INTEGER
      );
    END IF;
  END LOOP;

  RETURN v_bill_id;
END;
$$;
