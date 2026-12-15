# Patungan+

> *Satu Link, Beres Tanpa Drama.*

Aplikasi web kolaboratif **mobile-first** berkonsep **One-Link Room** (Guest Mode tanpa wajib login) yang menggabungkan **AI Receipt OCR Split-Bill** dan **Automatic Expense Mediator (Debt Simplification)** untuk kebutuhan patungan makan atau nongkrong di Indonesia.

---

## Masalah yang Diselesaikan

Saat makan atau nongkrong bareng:
1. **Satu struk panjang** punya banyak item, pajak PB1, service charge, diskon/voucher, dan pembulatan kasir — menghitung porsi per orang secara manual rawan selisih.
2. **Beberapa struk dengan pembayar berbeda** (mis. Budi bayar makan, Sari bayar kopi, Dimas bayar parkir) membuat transfer antar teman saling bersilang.
3. **Wajib daftar akun / install aplikasi** membuat teman grup malas ikut mengisi pesanan.

**Patungan+** menyelesaikannya lewat **1 tautan Room (`/room/[slug]`)**: cukup foto struk, bagikan link ke grup WhatsApp, tiap orang tap pesanannya sendiri secara *real-time*, dan aplikasi otomatis menyederhanakan jumlah transfer seminimal mungkin.

---

## Fitur Utama MVP

- **One-Link Guest Room (`/room/[slug]`):** Buat room dengan judul, daftar peserta, dan info rekening/e-wallet opsional tanpa login.
- **Demo Interaktif (`/demo`):** Coba tap pesanan, split porsi, tandai lunas, dan lihat kalkulasi otomatis secara lokal tanpa menyentuh database.
- **AI Receipt OCR + Form Review Manual (`POST /api/ocr`):** Memindai foto struk Indonesia via `@google/genai` (*Structured JSON Output*), mendeteksi titik ribuan, PB1/PPN, service charge, diskon, serta memberi peringatan jika hasil penjumlahan item tidak cocok dengan subtotal/grand total sebelum disimpan.
- **Real-Time Item Claiming:** Tap 1x untuk memilih item atau atur porsi (`- / +` `share_count`), dengan Optimistic UI instan dan sinkronisasi live via Supabase Realtime Broadcast (termasuk `senderClientId` untuk mencegah flicker di tab pengirim).
- **Virtual Bucket `__UNCLAIMED__`:** Item yang belum diklaim siapa pun tetap menyerap proporsi pajak/service/diskon sehingga tagihan peserta lain tidak ikut membengkak.
- **Mode Expense Mediator:** Aktif otomatis saat terdapat `>= 2` pembayar berbeda di Room yang sama, menyederhanakan utang-piutang (*greedy matching*) menjadi transaksi seminimal mungkin (`<= N - 1`).
- **Status Transfer & Deteksi Nominal Berubah:** Toggle **"Sudah Bayar"** persisten di PostgreSQL (`settlements`), otomatis menandai **"Nominal berubah"** jika jumlah klaim/struk diubah setelah sebelumnya ditandai lunas.
- **Salin untuk WhatsApp & Dynamic OpenGraph Card:** Menghasilkan teks ringkasan rapi siap tempel ke grup WhatsApp, plus pratinjau OpenGraph dinamis (`/room/[slug]/opengraph-image`).

---

## Arsitektur & Keputusan Teknis

### 1. Pure Financial Engine (`src/lib/engine/`) — Integer-Only & Zero-Discrepancy
- Seluruh nominal Rupiah (IDR) disimpan dan dihitung sebagai **safe integer** (`BIGINT` di PostgreSQL, `number` safe integer di TypeScript — **nol** floating-point).
- Pembagian proporsional pajak, service charge, diskon, pembulatan POS, serta split item berbobot memakai **Largest Remainder Method berbasis `BigInt`** (`allocateProportional`) dengan tie-breaker deterministik (`remainder desc -> weight desc -> id asc`).
- Aturan *Discount Cap*: `discount_amount <= subtotal + tax_amount + service_charge` sehingga promo/voucher 100% (`grand_total = 0`) tetap aman tanpa nilai negatif atau *division-by-zero*.
- Dijaga oleh suite unit test Vitest (`src/lib/engine/__tests__/`) dengan **coverage >= 99%**.

### 2. Keamanan Guest Mode (Anti-Scraping & Anti-IDOR)
- **RLS Deny-All untuk `anon` & `authenticated`:** Seluruh 6 tabel (`rooms`, `participants`, `bills`, `bill_items`, `item_claims`, `settlements`) mengaktifkan Row Level Security dengan `REVOKE ALL FROM anon, authenticated`. Kunci `anon` di browser hanya dipakai untuk berlangganan channel Realtime Broadcast (`room:${roomId}`).
- **Validasi Server & Ownership Guard:** Semua mutasi melewati Next.js Server Actions / Route Handlers dengan validasi **Zod** dan pengecekan `assertParticipantInRoom` / `assertBillItemInRoom` / `assertBillInRoom`.
- **Atomic Bill Save (`save_bill_atomic`):** PostgreSQL RPC menjaga insert/update `bills` dan `bill_items` atomik dalam 1 transaksi serta mempertahankan `item_claims` peserta saat struk diedit.
- **Private Receipt Storage:** Foto struk disimpan di bucket privat `receipts` (batas server `<= 4 MB`) dan hanya diakses lewat Signed URL berdurasi 15 menit secara *on-demand*.

---

## Konfigurasi Merek Terpusat (`src/config/brand.ts`)

Nama merek `Patungan+` bersifat sementara dan seluruh referensinya terpusat di [src/config/brand.ts](file:///Users/jonathanvincent/Patungan+/src/config/brand.ts). Untuk mengganti merek:

1. **Tanpa ubah kode:** Setel environment variable `NEXT_PUBLIC_BRAND_NAME="NamaBaru"` di `.env.local` atau Vercel.
2. **Permanen di kode:** Ubah default fallback, `tagline`, `shortDescription`, dan `whatsappFooter` di `src/config/brand.ts`.

---

## Setup Lokal

### Prasyarat
- Node.js `>= 20` & `npm`
- Akun proyek **Supabase** + **Google Gemini API Key**

### Langkah Instalasi

```bash
# 1. Install dependensi
npm install

# 2. Salin template environment variables
cp .env.example .env.local
```

Isi `.env.local`:
- `NEXT_PUBLIC_APP_URL` — `http://localhost:3000` (lokal) atau domain produksi Vercel.
- `NEXT_PUBLIC_BRAND_NAME` — opsional (default `"Patungan+"`).
- `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY` — dari Supabase Project Settings -> API.
- `SUPABASE_SERVICE_ROLE_KEY` — server-only secret dari Supabase Project Settings -> API.
- `GEMINI_API_KEY` — dari Google AI Studio (`https://aistudio.google.com/apikey`).
- `GEMINI_OCR_MODEL` — model Gemini OCR (default `"gemini-2.5-flash"`, mis. `"gemini-3.5-flash-lite"`).

### Migrasi Database & Storage Supabase
1. Jalankan SQL di [supabase/migrations/0001_initial_schema.sql](file:///Users/jonathanvincent/Patungan+/supabase/migrations/0001_initial_schema.sql) lewat **Supabase SQL Editor** (membuat 6 tabel, constraint `BIGINT`, RLS deny-all, dan fungsi RPC `save_bill_atomic`).
2. Pastikan Private Storage Bucket bernama `receipts` tersedia (`public = false`, batas file `4 MB` / `4194304` bytes).

### Menjalankan Server & Pengujian

```bash
# Jalankan development server
npm run dev

# Verifikasi kualitas kode & test suite
npm run typecheck
npm run lint
npm run test
npm run test:coverage
```

---

## Deployment Checklist (Vercel)

1. Push repositori ke GitHub/GitLab dan impor proyek ke **Vercel**.
2. Setel seluruh Environment Variables di **Vercel Project Settings -> Environment Variables**:
   - `NEXT_PUBLIC_APP_URL` = `https://<domain-produksi-kamu>` *(wajib tanpa trailing slash agar metadata OpenGraph & link akurat)*
   - `NEXT_PUBLIC_BRAND_NAME` = nama merek pilihanmu
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(pastikan tidak memakai prefix `NEXT_PUBLIC_`)*
   - `GEMINI_API_KEY` *(server-only)*
   - `GEMINI_OCR_MODEL`
3. Pastikan migrasi `0001_initial_schema.sql` dan private bucket `receipts` sudah aktif di proyek Supabase produksi.
4. Deploy lalu uji end-to-end di browser HP sungguhan:
   - Buat Room baru -> tambah/edit rekening di tab **Peserta**.
   - Foto struk Indonesia nyata via `/api/ocr` -> tinjau di Form Verifikasi -> simpan.
   - Buka tautan Room yang sama di 2 perangkat berbeda -> pastikan klaim item & status **Lunas** tersinkronisasi live.
   - Uji **Salin untuk WhatsApp** dan tempel ke chat WhatsApp (cek format bold, nominal, rekening, serta kartu OpenGraph preview).
