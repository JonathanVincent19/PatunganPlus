# System Architecture & Technical Blueprint — Patungan+

Dokumen ini menjadi acuan tunggal (*single source of truth*) untuk struktur data, keamanan Supabase Guest Mode, kontrak API, spesifikasi *pure financial engine*, dan konfigurasi merek terpusat.

---

## 1. Gambaran Arsitektur & Diagram Alur Data

### 1.1 End-to-End Request, Mutation & Realtime Flow

```mermaid
flowchart TD
    User["Pengguna Mobile / Desktop Browser"]
    RSC["Next.js App Router (Server Component /room/slug)"]
    ClientUI["Interactive Room Client (Optimistic UI)"]
    Actions["Next.js Server Actions (Zod Validation + Room Guard)"]
    OcrApi["Route Handler POST /api/ocr"]
    Gemini["Google Gemini API (@google/genai, Structured JSON)"]
    SupaAdmin["Supabase Admin Client (service_role, Server-Only)"]
    SupaDB["Supabase PostgreSQL (6 Core Tables, RLS Deny-All Anon)"]
    SupaStorage["Supabase Storage (Private Bucket: receipts)"]
    Realtime["Supabase Realtime Broadcast (Channel: room:roomId)"]
    Engine["Pure Financial Engine (src/lib/engine)"]

    User -->|"1. Buka /room/[slug]"| RSC
    RSC -->|"2. Query scoped by slug"| SupaAdmin
    SupaAdmin -->|"1b. Query scoped by slug"| SupaDB
    RSC -->|"3. Initial snapshot props (tanpa Signed URL)"| ClientUI
    ClientUI -->|"4. Kalkulasi tagihan & debt live"| Engine
    ClientUI -->|"4b. On-demand Lihat Foto Struk"| SupaStorage

    User -->|"5. Foto / upload struk (<=4MB)"| OcrApi
    OcrApi -->|"6. Validasi MIME/size + Gemini OCR (env GEMINI_OCR_MODEL)"| Gemini
    Gemini -->|"7. Structured JSON + Zod + Reconcile"| OcrApi
    OcrApi -->|"8. Draf + mismatch warnings"| ClientUI

    User -->|"9. Simpan struk (RPC) / Klaim item / Toggle lunas"| ClientUI
    ClientUI -->|"10. Mutasi tervalidasi (+ senderClientId)"| Actions
    Actions --> SupaAdmin
    Actions -->|"11. Broadcast event room:roomId"| Realtime
    Realtime -->|"12. Push update (abaikan sender sendiri, debounce ~300ms)"| ClientUI
```

### 1.2 Alur Verifikasi OCR Struk

Aturan setelah migrasi `0008_receipt_details.sql` melengkapi skema awal di bawah.

- `normalizeReceipt` memulihkan format angka IDR, membedakan harga nol dan nominal tidak terbaca, serta memisahkan ongkir neto. Gemini mencocokkan sambungan beberapa foto. Nama menu yang sama bisa dibeli lebih dari sekali. Periksa sambungan secara manual.
- `reconcileOcrResult` mulai dari jumlah total baris, bukan Net Sales. Pertahankan rumus awal bila sudah cocok. Hanya keluarkan komponen yang sudah termasuk bila satu kombinasi menghasilkan total persis dan didukung subtotal atau label. Nilai tercetak tersedia selama verifikasi. Simpan hanya angka efektif. Contoh Rp177.000 sama dengan Net Sales Rp160.853 ditambah PB1 Rp15.454 dan PPN Rp693.
- Nominal PB1 dan service dialokasikan dari baris yang ikut masing-masing biaya. `shared_fee` dikecualikan dari keduanya. Diskon mengurangi gross menu dahulu. Kelebihan voucher penuh baru mengurangi biaya bersama. Klaim berbobot, pembulatan Rupiah dan porsi belum diklaim tetap memakai largest remainder. Pembagian rata biaya bersama membutuhkan pilihan peserta.
- `bill_payments` hanya menyimpan kontribusi tambahan yang positif. Sisa positif milik pembayar utama. Kredit untuk item belum diklaim ditahan proporsional terhadap kontribusi tiap pembayar. `save_bill_details` membungkus `save_bill_atomic` untuk tambah atau `edit_bill_checked` untuk edit. Catatan paket dan atribut item tersimpan bersama DP. `bill_edit_history` menyimpan hingga sembilan pemberitahuan sebelumnya selain yang terkini, khusus perubahan yang memengaruhi transfer lunas.
- `merge_guest_claims` memeriksa revisi dan keanggotaan kedua ID di Room, menjumlahkan bobot hingga 99, lalu menghapus identitas sumber dalam transaksi yang sama. Sumber tanpa rekening, DP atau struk dibayar saja yang boleh digabung. Transfer lunas atau pemberitahuan revisi memblokir aksi. Host tetap status lokal UI. Akses server mengikuti model tautan tamu.
- Sebelum rilis, uji hasil Gemini dengan struk fisik dan tangkapan layar, edit dan cek via dua browser pada Supabase terisolasi, lalu cocokkan rincian WhatsApp. Tes lokal dengan respons model simulasi hanya memeriksa pemrosesan keluaran.

```mermaid
sequenceDiagram
    participant U as Browser (HP)
    participant API as POST /api/ocr
    participant G as Gemini
    participant R as reconcileOcrResult()
    participant UI as Form Verifikasi Struk
    participant SA as Server Action saveBill()

    U->>U: Kompres 1–4 foto dan buat satu lampiran lokal
    U->>API: multipart/form-data (image, roomSlug)
    API->>API: Cek Room, magic bytes tiap foto dan batas gabungan 4 MB
    API->>G: generateContent(model: env GEMINI_OCR_MODEL, responseJsonSchema)
    G-->>API: JSON String
    API->>API: JSON.parse + normalizeReceipt + validasi Zod
    API->>R: Cek sum(items) vs subtotal & computedGrandTotal vs grandTotal
    R-->>API: Draft + validation flags + warnings
    API-->>UI: 200 OK (Draft TIDAK disimpan ke DB)
    UI->>U: Tampilkan form editable + peringatan amber jika ada selisih
    U->>UI: Pilih pembayar, koreksi item/pajak jika perlu, klik Simpan
    UI->>SA: Submit payload tervalidasi Zod
    SA-->>U: Simpan ke bills & bill_items + Broadcast ke Room
```

### 1.3 Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    ROOMS ||--o{ PARTICIPANTS : has
    ROOMS ||--o{ BILLS : contains
    ROOMS ||--o{ SETTLEMENTS : tracks
    PARTICIPANTS ||--o{ BILLS : pays
    BILLS ||--o{ BILL_ITEMS : contains
    BILL_ITEMS ||--o{ ITEM_CLAIMS : claimed_by
    PARTICIPANTS ||--o{ ITEM_CLAIMS : makes
    PARTICIPANTS ||--o{ SETTLEMENTS : sends
    PARTICIPANTS ||--o{ SETTLEMENTS : receives

    ROOMS {
        uuid id PK
        text slug UK
        text title
        timestamptz created_at
        timestamptz updated_at
    }
    PARTICIPANTS {
        uuid id PK
        uuid room_id FK
        text name
        text payment_method
        text payment_account
        text avatar_color
        timestamptz created_at
    }
    BILLS {
        uuid id PK
        uuid room_id FK
        uuid paid_by_participant_id FK
        text title
        text receipt_image_path
        bigint subtotal
        bigint tax_amount
        bigint service_charge
        bigint discount_amount
        bigint rounding_adjustment
        bigint grand_total
        timestamptz created_at
        timestamptz updated_at
    }
    BILL_ITEMS {
        uuid id PK
        uuid bill_id FK
        uuid room_id FK
        text name
        integer quantity
        bigint unit_price
        bigint total_price
        integer sort_order
        timestamptz created_at
    }
    ITEM_CLAIMS {
        uuid id PK
        uuid bill_item_id FK
        uuid participant_id FK
        uuid room_id FK
        integer share_count
        timestamptz created_at
    }
    SETTLEMENTS {
        uuid id PK
        uuid room_id FK
        uuid from_participant_id FK
        uuid to_participant_id FK
        bigint amount
        boolean is_paid
        timestamptz paid_at
        timestamptz updated_at
    }
```

---

## 2. Konfigurasi Merek Terpusat (`src/config/brand.ts`)

Agar nama merek sementara (`Patungan+`) dapat diganti kapan saja tanpa berburu string di banyak file, buat `src/config/brand.ts` pada Tahap 1:

```ts
export const BRAND_CONFIG = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME?.trim() || "Patungan+",
  tagline: "Satu Link untuk Split-Bill & Bereskan Utang Nongkrong",
  shortDescription:
    "Scan struk pakai AI, klaim menu bareng secara live, dan dapatkan instruksi transfer paling ringkas tanpa perlu login.",
  locale: "id-ID",
  currency: "IDR",
  whatsappFooter: (brandName: string) => `Dihitung otomatis dengan ${brandName}`,
} as const;
```

---

## 3. Skema Database PostgreSQL & Strategi RLS Supabase

### 3.1 SQL Migrasi Awal (`supabase/migrations/0001_initial_schema.sql`)

Seluruh nominal uang menggunakan `BIGINT` (integer 64-bit, anti-float & bebas overflow untuk Rupiah besar) disertai `CHECK` constraint agar integritas angka dijaga hingga level database.

```sql
-- Aktifkan ekstensi UUID jika belum aktif
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper trigger updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. ROOMS
CREATE TABLE public.rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_rooms_updated_at
  BEFORE UPDATE ON public.rooms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. PARTICIPANTS
CREATE TABLE public.participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 40),
  payment_method TEXT CHECK (payment_method IS NULL OR char_length(trim(payment_method)) <= 30),
  payment_account TEXT CHECK (payment_account IS NULL OR char_length(trim(payment_account)) <= 60),
  avatar_color TEXT NOT NULL DEFAULT 'emerald',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_participants_room_id ON public.participants(room_id);

-- 3. BILLS
CREATE TABLE public.bills (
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

CREATE INDEX idx_bills_room_id ON public.bills(room_id);
CREATE INDEX idx_bills_paid_by ON public.bills(paid_by_participant_id);

CREATE TRIGGER trg_bills_updated_at
  BEFORE UPDATE ON public.bills
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. BILL_ITEMS
CREATE TABLE public.bill_items (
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

CREATE INDEX idx_bill_items_bill_id ON public.bill_items(bill_id);
CREATE INDEX idx_bill_items_room_id ON public.bill_items(room_id);

-- 5. ITEM_CLAIMS
CREATE TABLE public.item_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_item_id UUID NOT NULL REFERENCES public.bill_items(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  share_count INTEGER NOT NULL DEFAULT 1 CHECK (share_count >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_item_claims_item_participant UNIQUE (bill_item_id, participant_id)
);

CREATE INDEX idx_item_claims_bill_item_id ON public.item_claims(bill_item_id);
CREATE INDEX idx_item_claims_participant_id ON public.item_claims(participant_id);
CREATE INDEX idx_item_claims_room_id ON public.item_claims(room_id);

-- 6. SETTLEMENTS
CREATE TABLE public.settlements (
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

CREATE INDEX idx_settlements_room_id ON public.settlements(room_id);

CREATE TRIGGER trg_settlements_updated_at
  BEFORE UPDATE ON public.settlements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================
-- ROW LEVEL SECURITY (RLS): DENY-ALL UNTUK ANON & AUTHENTICATED
-- ============================================================
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;

-- Cabut hak akses langsung dari role publik (hanya service_role di server Next.js yang boleh akses)
REVOKE ALL ON TABLE
  public.rooms,
  public.participants,
  public.bills,
  public.bill_items,
  public.item_claims,
  public.settlements
FROM anon, authenticated;

-- ============================================================
-- POSTGRESQL RPC: ATOMIC SAVE BILL & PRESERVE ITEM CLAIMS ON EDIT
-- ============================================================
-- Menjalankan insert/update `bills` + diff update `bill_items` dalam 1 transaksi SQL.
-- Saat edit struk:
--   1. Item lama yang masih ada (berdasarkan `id`) di-UPDATE tanpa menghapus `item_claims`.
--   2. Item baru (tanpa `id`) di-INSERT.
--   3. Hanya item yang eksplisit dihapus user (tidak ada di payload `p_items`) yang di-DELETE.
CREATE OR REPLACE FUNCTION public.save_bill_atomic(
  p_room_id UUID,
  p_bill_id UUID, -- NULL untuk struk baru, UUID untuk edit struk
  p_paid_by_participant_id UUID,
  p_title TEXT,
  p_receipt_image_path TEXT,
  p_subtotal BIGINT,
  p_tax_amount BIGINT,
  p_service_charge BIGINT,
  p_discount_amount BIGINT,
  p_rounding_adjustment BIGINT,
  p_grand_total BIGINT,
  p_items JSONB -- Array of { id?: uuid, name, quantity, unit_price, total_price, sort_order }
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
BEGIN
  -- Pastikan pembayar adalah peserta sah di room ini
  IF NOT EXISTS (
    SELECT 1 FROM public.participants
    WHERE id = p_paid_by_participant_id AND room_id = p_room_id
  ) THEN
    RAISE EXCEPTION 'PAYER_NOT_IN_ROOM';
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

    -- Hapus HANYA item yang memang dihapus oleh user
    DELETE FROM public.bill_items
    WHERE bill_id = v_bill_id
      AND room_id = p_room_id
      AND NOT (id = ANY(v_keep_ids));
  END IF;

  -- Upsert / insert tiap item sesuai urutan
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF v_item->>'id' IS NOT NULL AND v_item->>'id' <> '' THEN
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
```

### 3.2 ADR — Strategi RLS Guest Mode & Supabase Realtime

**Masalah:** Pada Guest Mode (tanpa login/`auth.uid()`), jika kita membuka `SELECT USING (true)` untuk role `anon` agar `postgres_changes` bekerja di browser, siapa pun yang menyalin `NEXT_PUBLIC_SUPABASE_ANON_KEY` dapat memanggil `GET /rest/v1/participants?select=*` dan mengunduh nomor rekening / nomor e-wallet (`payment_account`) seluruh pengguna lintas Room.

**Keputusan Arsitektur (Dipilih untuk MVP):**
1. **Strict Deny-All RLS (`anon` & `authenticated` dicabut aksesnya):** Seluruh 6 tabel mengaktifkan RLS tanpa policy terbuka. Tidak ada data yang bocor melalui Supabase PostgREST API publik.
2. **Server-Scoped Access via Next.js:** Seluruh pembacaan snapshot Room (di Server Component `/room/[slug]` dan `GET /api/rooms/[slug]/state`) serta seluruh mutasi (di Server Actions `src/actions/`) menggunakan `supabaseAdmin` (`service_role`, server-only) setelah memvalidasi `slug` + kepemilikan `room_id` untuk mencegah IDOR lintas Room.
3. **High-Entropy Slug & Room ID:** `slug` dibuat dengan `nanoid` URL-safe (`>= 10` karakter acak, ~60-bit entropy) sehingga tidak dapat ditebak secara sekuensial.
4. **Live Sync via Supabase Realtime Broadcast (dengan Broadcast Hygiene):**
   - Client di `/room/[slug]` menghasilkan `senderClientId` unik per tab browser (di memori / `sessionStorage`) dan berlangganan ke channel `room:${roomId}` (UUIDv4 122-bit yang hanya diketahui pengunjung `slug` valid).
   - Setiap Server Action yang sukses memutasi DB langsung memancarkan pesan Broadcast ringan (`event: "room_updated"`, payload `{ kind: "claim" | "bill" | "participant" | "settlement", updatedAt, senderClientId }`) ke `room:${roomId}` via REST Broadcast API Supabase.
   - **Anti-Flicker & Debounce:** Tab pengirim yang menerima event dengan `payload.senderClientId === localClientId` **mengabaikan event tersebut** agar tidak memicu refetch `/state` atas mutasinya sendiri (mencegah Optimistic UI flicker). Untuk event dari peserta lain, client menerapkan **debounce ~300ms** sebelum memanggil `GET /api/rooms/[slug]/state` agar burst klik klaim tidak membanjiri server.
5. **Private Storage & On-Demand Signed URL untuk Foto Struk:**
   - Bucket `receipts` disetel **Private**. Upload dilakukan lewat Route Handler khusus atau Server Action dengan `serverActions.bodySizeLimit: '4mb'` (batas ketat **<= 4 MB** agar aman di bawah limit 4.5 MB Vercel Serverless).
   - **On-Demand Signed URL:** `GET /api/rooms/[slug]/state` dan SSR awal **TIDAK** membuat Signed URL untuk seluruh struk; keduanya hanya mengembalikan flag `hasReceiptImage: boolean`. Signed URL berdurasi 15 menit hanya dibuat *on-demand* melalui action/endpoint terpisah saat user mengklik **"Lihat Foto Struk"**.

*(Alternatif yang ditolak untuk MVP: `postgres_changes` dengan `anon SELECT` terbuka karena risiko kebocoran massal `payment_account`, atau Custom JWT Guest Token per-slug yang menambah kompleksitas signing/refresh tanpa manfaat tambahan di MVP.)*

### 3.3 Penanganan Desinkronisasi Status "Sudah Bayar" (`settlements`)

Karena nominal transfer dihitung dinamis dari klaim & struk terbaru:
- Baris `settlements` menyimpan snapshot `amount` pada saat user menekan **"Sudah Bayar"** (`is_paid = true, paid_at = now()`).
- Saat UI menampilkan hasil `simplifyDebts()`:
  - Cocokkan pasangan `(fromParticipantId, toParticipantId)` dengan baris di `settlements`.
  - Jika `is_paid === true && settlement.amount === computedTransfer.amount` -> tampilkan status **"Sudah Bayar"** (hijau).
  - Jika `is_paid === true && settlement.amount !== computedTransfer.amount` -> tampilkan status **"Nominal Berubah (Sebelumnya Lunas Rp X)"** (amber) dengan aksi konfirmasi ulang atau tandai belum bayar.

---

## 4. Spesifikasi Kontrak API & Server Actions

### 4.1 Route Handler: `POST /api/ocr`

- **Tujuan:** Mengekstrak struk belanja Indonesia menjadi draf terstruktur tanpa menyimpan ke DB, menggunakan model Gemini yang dikonfigurasi lewat env `GEMINI_OCR_MODEL` (fallback default `"gemini-2.5-flash"`, dilarang hardcode nama model di kode).
- **Request:** `Content-Type: multipart/form-data`
  - `image`: 1–4 nilai `File` dengan nama field yang sama, batas ukuran gabungan (MIME `image/jpeg | image/png | image/webp | image/heic | image/heif`; maks **4 MB** agar aman di bawah batas 4.5 MB Vercel Serverless)
  - `roomSlug`: `string` (wajib; diverifikasi keberadaannya di `rooms` untuk mencegah penyalahgunaan endpoint terbuka)
- **Response `200 OK`:**
  ```json
  {
    "ok": true,
    "data": {
      "draft": {
        "merchantName": "Kopi Kenangan Grand Indonesia",
        "receiptDate": "2026-12-14",
        "items": [
          {
            "name": "Kopi Kenangan Mantan Regular",
            "quantity": 2,
            "unitPrice": 22000,
            "totalPrice": 44000
          }
        ],
        "subtotal": 44000,
        "taxAmount": 4400,
        "serviceCharge": 0,
        "discountAmount": 5000,
        "roundingAdjustment": 0,
        "grandTotal": 43400
      },
      "validation": {
        "computedItemsSubtotal": 44000,
        "receiptSubtotal": 44000,
        "subtotalDelta": 0,
        "hasSubtotalMismatch": false,
        "computedGrandTotal": 43400,
        "receiptGrandTotal": 43400,
        "grandTotalDelta": 0,
        "hasGrandTotalMismatch": false,
        "confidence": "high",
        "warnings": []
      }
    }
  }
  ```
- **Response Error (Konsisten):**
  ```json
  {
    "ok": false,
    "code": "INVALID_FILE | ROOM_NOT_FOUND | NOT_A_RECEIPT | OCR_UNAVAILABLE | OCR_PARSE_FAILED",
    "error": "Pesan ramah dalam Bahasa Indonesia"
  }
  ```

### 4.2 Route Handler: `GET /api/rooms/[slug]/state`

- **Tujuan:** Mengambil snapshot terbaru Room (peserta, bills + items + claims, settlements, dan flag `hasReceiptImage`) saat client menerima sinyal Realtime Broadcast dari peserta lain atau reconnect dari offline. **Tidak** melakukan generasi Storage Signed URL agar respon tetap cepat dan hemat kuota Storage API.
- **Response `200 OK`:** `{ ok: true, data: RoomSnapshot }` (dengan header `Cache-Control: no-store`).

### 4.3 On-Demand Receipt Signed URL & Upload Limits

- **On-Demand Signed URL (`getReceiptSignedUrlAction` atau `GET /api/rooms/[slug]/bills/[billId]/receipt-url`):**
  - Memverifikasi `billId` milik `roomSlug`, lalu membuat Signed URL berdurasi 15 menit hanya ketika pengguna mengklik **"Lihat Foto Struk"**.
- **Upload Foto Struk & Konfigurasi Next.js (`next.config.ts`):**
  - Setel `experimental.serverActions.bodySizeLimit = '4mb'` (atau `serverActions.bodySizeLimit = '4mb'` sesuai versi Next.js) **dan/atau** pisahkan upload foto struk ke Route Handler `POST /api/rooms/[slug]/receipts` dengan batas server `<= 4 MB` agar tidak membentur limit default 1 MB Server Actions maupun limit 4.5 MB Vercel Serverless.

### 4.4 Daftar Next.js Server Actions (`src/actions/`)

Semua Server Action menerima input tervalidasi Zod (termasuk `senderClientId` untuk mutasi Room), memverifikasi `roomSlug` / kepemilikan `room_id`, dan memicu Realtime Broadcast ke `room:${roomId}`:

| Action | File | Fungsi Utama |
| :--- | :--- | :--- |
| `createRoomAction` | `src/actions/room.ts` | Buat Room baru + batch peserta awal -> return `{ slug }` |
| `upsertParticipantAction` | `src/actions/participant.ts` | Tambah atau ubah nama / metode & nomor rekening peserta |
| `deleteParticipantAction` | `src/actions/participant.ts` | Hapus peserta (tolak jika masih menjadi pembayar suatu struk) |
| `saveBillAction` | `src/actions/bill.ts` | Memanggil RPC PostgreSQL `save_bill_atomic` agar insert/update `bills` + `bill_items` atomik dalam 1 transaksi SQL dan menjaga `item_claims` tetap utuh saat edit (validasi `discountAmount <= subtotal + taxAmount + serviceCharge` & rumus `grandTotal`) |
| `deleteBillAction` | `src/actions/bill.ts` | Hapus struk (cascade `bill_items` & `item_claims`) |
| `getReceiptSignedUrlAction` | `src/actions/bill.ts` | Buat Signed URL foto struk (15 menit) secara *on-demand* saat tombol "Lihat Foto Struk" diklik |
| `setItemClaimAction` | `src/actions/claim.ts` | Upsert `item_claims` (`share_count >= 1`) atau delete jika `shareCount === 0` |
| `toggleSettlementPaidAction` | `src/actions/settlement.ts` | Upsert status `is_paid` + snapshot `amount` di tabel `settlements` |

---

## 5. Spesifikasi Pure Financial Engine (`src/lib/engine/`)

Seluruh fungsi di bawah ini adalah **pure functions** (tanpa side-effect, tanpa float, deterministik, 100% diuji Vitest).

### 5.1 Tipe Data Inti (`src/lib/engine/types.ts`)

```ts
/** Nominal Rupiah (IDR) wajib integer aman (Number.isSafeInteger). */
export type Rupiah = number;

export interface WeightedEntry {
  id: string;
  weight: number; // Integer >= 0
}

export interface EngineParticipant {
  id: string;
  name: string;
  paymentMethod?: string | null;
  paymentAccount?: string | null;
}

export interface EngineItemClaim {
  participantId: string;
  shareCount: number; // Integer >= 1
}

export interface EngineBillItem {
  id: string;
  name: string;
  quantity: number; // Integer >= 1
  totalPrice: Rupiah; // Sumber kebenaran harga baris (integer >= 0)
  claims: EngineItemClaim[];
}

export interface EngineBill {
  id: string;
  title: string;
  paidByParticipantId: string;
  subtotal: Rupiah;
  taxAmount: Rupiah;
  serviceCharge: Rupiah;
  discountAmount: Rupiah;
  roundingAdjustment: Rupiah; // Boleh negatif atau positif
  grandTotal: Rupiah;
  items: EngineBillItem[];
}

export interface ParticipantBillBreakdown {
  participantId: string;
  itemsSubtotal: Rupiah;
  taxShare: Rupiah;
  serviceShare: Rupiah;
  discountShare: Rupiah; // Nilai positif yang dikurangkan
  roundingShare: Rupiah; // Boleh negatif atau positif
  total: Rupiah; // itemsSubtotal + taxShare + serviceShare - discountShare + roundingShare
}

export interface BillSplitResult {
  billId: string;
  grandTotal: Rupiah;
  participantBreakdowns: Record<string, ParticipantBillBreakdown>;
  unclaimedSubtotal: Rupiah;
  unclaimedTax: Rupiah;
  unclaimedService: Rupiah;
  unclaimedDiscount: Rupiah;
  unclaimedRounding: Rupiah;
  unclaimedTotal: Rupiah;
  unclaimedItemIds: string[];
  isFullyClaimed: boolean;
}

export interface ParticipantBalanceSummary {
  participantId: string;
  totalPaid: Rupiah;
  unclaimedPaidAmount: Rupiah;
  effectivePaid: Rupiah; // totalPaid - unclaimedPaidAmount
  totalOwed: Rupiah;
  netBalance: Rupiah; // effectivePaid - totalOwed (+ kreditur, - debitur)
}

export interface SimplifiedTransfer {
  fromParticipantId: string;
  toParticipantId: string;
  amount: Rupiah; // Integer > 0
}

export interface RoomSettlementResult {
  billResults: BillSplitResult[];
  participantBalances: ParticipantBalanceSummary[];
  transfers: SimplifiedTransfer[];
  totalRoomSpend: Rupiah;
  totalUnclaimed: Rupiah;
  isComplete: boolean;
  isExpenseMediatorActive: boolean; // true jika >= 2 pembayar unik pada struk di room
}
```

### 5.2 Spesifikasi Fungsi Murni

1. **`allocateProportional(total: Rupiah, entries: WeightedEntry[]): Record<string, Rupiah>`** (`allocate.ts`)
   - Membagi integer `total` (positif, nol, atau negatif) menggunakan **Largest Remainder Method** berbasis `BigInt` murni integer.
   - Tie-breaker deterministik: `remainder desc -> weight desc -> id asc`.
   - Kompleksitas: `O(N log N)`.
   - Invariant: `sum(Object.values(result)) === total`.

2. **`calculateBillSplit(bill: EngineBill, participantIds: string[]): BillSplitResult`** (`bill-split.ts`)
   - Memvalidasi integritas angka struk:
     - Semua nominal adalah integer aman (`subtotal`, `taxAmount`, `serviceCharge`, `discountAmount`, `grandTotal >= 0`).
     - **Discount Cap Guard:** `discountAmount <= subtotal + taxAmount + serviceCharge` (di-cap pada boundary form/validator dan ditolak di engine bila dilanggar) agar promo/voucher 100% menghasilkan `grandTotal === 0` tanpa nilai negatif atau *division-by-zero*.
     - Rumus exact: `grandTotal === subtotal + taxAmount + serviceCharge - discountAmount + roundingAdjustment` dan `sum(items.totalPrice) === subtotal`.
   - Membagi tiap item ke pengklaimnya via `allocateProportional(item.totalPrice, claimWeights)`, atau ke bucket virtual `__UNCLAIMED__` bila `claims.length === 0`.
   - Membagi `taxAmount`, `serviceCharge`, `discountAmount`, dan `roundingAdjustment` secara proporsional ke seluruh peserta yang punya bobot + `__UNCLAIMED__`.
   - Invariant: `sum(participantBreakdowns[id].total) + unclaimedTotal === bill.grandTotal`.

3. **`calculateRoomBalances(participants: EngineParticipant[], bills: EngineBill[]): RoomSettlementResult`** (`settlement.ts`)
   - Menjalankan `calculateBillSplit` untuk setiap struk, menggabungkan `totalPaid`, `unclaimedPaidAmount`, `effectivePaid`, `totalOwed`, dan `netBalance` per peserta.
   - Memanggil `simplifyDebts(participantBalances)` untuk mendapatkan daftar transfer minimal.
   - Invariant: `sum(participantBalances.map(p => p.netBalance)) === 0`.

4. **`simplifyDebts(balances: ParticipantBalanceSummary[]): SimplifiedTransfer[]`** (`settlement.ts`)
   - Memvalidasi `sum(netBalance) === 0`.
   - Memisahkan kreditur (`netBalance > 0`) dan debitur (`netBalance < 0`), memasangkan nominal terbesar secara greedy dengan tie-breaker deterministik (`participantId asc`) hingga seluruh saldo menjadi `0`.
   - Kompleksitas: `O(N^2 log N)` untuk jumlah peserta grup (biasanya `N <= 50`, eksekusi `< 1ms`).
   - Invariant: `transfers.length <= max(0, nonZeroParticipants - 1)` dan menerapkan semua transfer menihilkan seluruh `netBalance`.

5. **`formatWhatsAppSummary(input: WhatsAppSummaryInput): string`** (`whatsapp.ts`)
   - Pure function yang menghasilkan string teks terformat rapi untuk disalin ke WhatsApp.
   - Menggunakan `BRAND_CONFIG` untuk footer atribusi, mencantumkan peringatan jika `totalUnclaimed > 0`, daftar instruksi transfer + info rekening/e-wallet penerima, serta link Room.
