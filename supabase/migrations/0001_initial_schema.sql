-- ============================================================================
-- Patungan+ Initial Schema Migration (0001_initial_schema.sql)
-- ============================================================================
-- Menyiapkan 6 tabel inti, constraints integer BIGINT, RLS deny-all untuk
-- anon/authenticated, RPC atomik save_bill_atomic (preserve item_claims on edit),
-- serta Private Storage Bucket `receipts` (maks 4 MB).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper trigger updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. ROOMS
CREATE TABLE IF NOT EXISTS public.rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_rooms_updated_at ON public.rooms;
CREATE TRIGGER trg_rooms_updated_at
  BEFORE UPDATE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. PARTICIPANTS
CREATE TABLE IF NOT EXISTS public.participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 40),
  payment_method TEXT CHECK (payment_method IS NULL OR char_length(trim(payment_method)) <= 30),
  payment_account TEXT CHECK (payment_account IS NULL OR char_length(trim(payment_account)) <= 60),
  avatar_color TEXT NOT NULL DEFAULT 'emerald',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_participants_room_id ON public.participants(room_id);

-- 3. BILLS
CREATE TABLE IF NOT EXISTS public.bills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  paid_by_participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 80),
  receipt_image_path TEXT,
  subtotal BIGINT NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  tax_amount BIGINT NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  service_charge BIGINT NOT NULL DEFAULT 0 CHECK (service_charge >= 0),
  discount_amount BIGINT NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  rounding_adjustment BIGINT NOT NULL DEFAULT 0,
  grand_total BIGINT NOT NULL DEFAULT 0 CHECK (grand_total >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_bills_discount_cap CHECK (
    discount_amount <= subtotal + tax_amount + service_charge
  ),
  CONSTRAINT chk_bills_grand_total_formula CHECK (
    grand_total = subtotal + tax_amount + service_charge - discount_amount + rounding_adjustment
  )
);

CREATE INDEX IF NOT EXISTS idx_bills_room_id ON public.bills(room_id);
CREATE INDEX IF NOT EXISTS idx_bills_paid_by ON public.bills(paid_by_participant_id);

DROP TRIGGER IF EXISTS trg_bills_updated_at ON public.bills;
CREATE TRIGGER trg_bills_updated_at
  BEFORE UPDATE ON public.bills
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. BILL_ITEMS
CREATE TABLE IF NOT EXISTS public.bill_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id UUID NOT NULL REFERENCES public.bills(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  unit_price BIGINT NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  total_price BIGINT NOT NULL DEFAULT 0 CHECK (total_price >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bill_items_bill_id ON public.bill_items(bill_id);
CREATE INDEX IF NOT EXISTS idx_bill_items_room_id ON public.bill_items(room_id);

-- 5. ITEM_CLAIMS
CREATE TABLE IF NOT EXISTS public.item_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_item_id UUID NOT NULL REFERENCES public.bill_items(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  share_count INTEGER NOT NULL DEFAULT 1 CHECK (share_count >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_item_claims_item_participant UNIQUE (bill_item_id, participant_id)
);

CREATE INDEX IF NOT EXISTS idx_item_claims_bill_item_id ON public.item_claims(bill_item_id);
CREATE INDEX IF NOT EXISTS idx_item_claims_participant_id ON public.item_claims(participant_id);
CREATE INDEX IF NOT EXISTS idx_item_claims_room_id ON public.item_claims(room_id);

-- 6. SETTLEMENTS
CREATE TABLE IF NOT EXISTS public.settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  from_participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  to_participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  amount BIGINT NOT NULL CHECK (amount > 0),
  is_paid BOOLEAN NOT NULL DEFAULT false,
  paid_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_settlements_not_self CHECK (from_participant_id <> to_participant_id),
  CONSTRAINT uq_settlements_room_pair UNIQUE (room_id, from_participant_id, to_participant_id)
);

CREATE INDEX IF NOT EXISTS idx_settlements_room_id ON public.settlements(room_id);

DROP TRIGGER IF EXISTS trg_settlements_updated_at ON public.settlements;
CREATE TRIGGER trg_settlements_updated_at
  BEFORE UPDATE ON public.settlements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS): DENY-ALL UNTUK ANON & AUTHENTICATED
-- ============================================================================
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.rooms,
  public.participants,
  public.bills,
  public.bill_items,
  public.item_claims,
  public.settlements
FROM anon, authenticated;

-- ============================================================================
-- POSTGRESQL RPC: ATOMIC SAVE BILL & PRESERVE ITEM CLAIMS ON EDIT
-- ============================================================================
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

REVOKE ALL ON FUNCTION public.save_bill_atomic(
  UUID, UUID, UUID, TEXT, TEXT, BIGINT, BIGINT, BIGINT, BIGINT, BIGINT, BIGINT, JSONB
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_bill_atomic(
  UUID, UUID, UUID, TEXT, TEXT, BIGINT, BIGINT, BIGINT, BIGINT, BIGINT, BIGINT, JSONB
) TO service_role;

-- ============================================================================
-- PRIVATE STORAGE BUCKET: `receipts` (MAKS 4 MB, PRIVATE)
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'receipts',
      'receipts',
      false,
      4194304,
      ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
    )
    ON CONFLICT (id) DO UPDATE SET
      public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;
END;
$$;
