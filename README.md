<div align="center">

<img src="public/brand/logomark.png" alt="Logo Patungan+" width="120" />

# Patungan+

**Satu Link, Beres Tanpa Drama.**

Foto struk, bagikan link ke grup WhatsApp, tiap orang tap pesanannya sendiri.
Pajak, service, diskon, dan utang-piutang dihitung otomatis sampai rupiah terakhir.

![Next.js](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%7C%20Realtime%20%7C%20Storage-3FCF8E?logo=supabase&logoColor=white)
![Gemini](https://img.shields.io/badge/Google_Gemini-OCR-8E75B2?logo=googlegemini&logoColor=white)
![Vitest](https://img.shields.io/badge/tested_with-Vitest-6E9F18?logo=vitest&logoColor=white)

</div>

---

## Kenapa Patungan+

Saat makan atau nongkrong bareng, hitungan biasanya jadi drama:

- **Satu struk, banyak item.** Ada PB1, service charge, voucher, dan pembulatan kasir. Dibagi manual hampir pasti ada selisih.
- **Pembayarnya beda-beda.** Budi bayar makan, Sari bayar kopi, Dimas bayar parkir. Transfer antar teman jadi saling silang.
- **Disuruh daftar akun.** Teman malas install aplikasi, jadi pesanan tidak pernah terisi.

Patungan+ memakai satu tautan Room tanpa login. Satu orang memindai struk, semua orang membuka link yang sama, dan aplikasi menyederhanakan jumlah transfer seminimal mungkin.

## Cara Kerja

```mermaid
flowchart LR
    A["Foto struk"] --> B["OCR Gemini<br/>+ review manual"]
    B --> C["Room dibuat<br/>/room/slug"]
    C --> D["Bagikan link<br/>ke grup WhatsApp"]
    D --> E["Tiap orang tap<br/>pesanannya (real-time)"]
    E --> F["Expense Mediator<br/>menyederhanakan transfer"]
    F --> G["Salin ringkasan<br/>ke WhatsApp"]
```

## Fitur

| Fitur | Penjelasan |
|---|---|
| **One-Link Guest Room** | Buat room dengan judul dan daftar peserta, tanpa login. Info rekening atau e-wallet bersifat opsional. |
| **AI Receipt OCR** | Memindai struk Indonesia lewat Google Gemini (Structured JSON). Titik ribuan, PB1/PPN, service, dan diskon dikenali. Hasilnya diperiksa dulu di formulir sebelum disimpan. |
| **Peringatan selisih** | Jika jumlah item tidak cocok dengan subtotal atau grand total di struk, pengguna diberi tahu sebelum menyimpan. |
| **Klaim item real-time** | Tap sekali untuk memilih item, atau atur porsi dengan `-` / `+`. UI optimistik, sinkron lewat Supabase Realtime Broadcast. |
| **Item belum diklaim** | Item tanpa pemilik tetap menyerap bagian pajak, service, dan diskon, sehingga tagihan orang lain tidak membengkak. |
| **Expense Mediator** | Aktif otomatis jika ada dua pembayar atau lebih. Utang-piutang disederhanakan menjadi paling banyak `N - 1` transfer. |
| **Status "Sudah Bayar"** | Tersimpan di database. Jika klaim atau struk berubah setelah ditandai lunas, muncul label "Nominal berubah". |
| **Ringkasan WhatsApp + OpenGraph** | Teks rangkuman siap tempel, dan kartu pratinjau dinamis untuk tautan room. |
| **Demo interaktif** | `/demo` memungkinkan mencoba semua alur secara lokal tanpa menyentuh database. |

## Di Balik Layar

### Mesin keuangan murni (`src/lib/engine/`)

- Semua nominal Rupiah adalah **integer aman**: `BIGINT` di PostgreSQL dan `number` safe integer di TypeScript. Tidak ada floating-point.
- Pajak, service, diskon, pembulatan, dan split item berbobot dibagi dengan **Largest Remainder Method** berbasis `BigInt`. Urutan penentu seri bersifat deterministik (sisa terbesar, lalu bobot, lalu id).
- Diskon dibatasi `subtotal + pajak + service`, jadi voucher 100% (grand total Rp 0) tetap aman.
- Mesin ini diuji dengan Vitest. Cakupan kode mesin di atas 99% (`npm run test:coverage`).

### Keamanan Guest Mode

- **RLS deny-all** untuk `anon` dan `authenticated` di enam tabel. Kunci `anon` di browser hanya dipakai untuk berlangganan channel Realtime.
- **Semua mutasi lewat server.** Server Action dan Route Handler memvalidasi input dengan Zod, lalu memeriksa bahwa peserta, struk, dan item benar-benar milik room tersebut.
- **Simpan struk atomik.** RPC `save_bill_atomic` menyimpan struk dan item dalam satu transaksi dan mempertahankan klaim peserta saat struk diedit.
- **Foto struk privat.** Disimpan di bucket `receipts` dan dibuka lewat Signed URL 15 menit. Path foto harus berbentuk `<room.id>/<uuid>.<ext>`.
- **Batas dan rate limit.** Nominal, jumlah struk, peserta, item, dan foto per room dibatasi di aplikasi ([`limits.ts`](src/lib/validators/limits.ts)) dan di database ([`0003_hard_limits.sql`](supabase/migrations/0003_hard_limits.sql)). Server Action dan endpoint publik memakai rate limit per IP dan per room.

Model ancaman lengkap ada di [THREAT-MODEL.md](THREAT-MODEL.md).

## Tech Stack

| Lapisan | Teknologi |
|---|---|
| Framework | Next.js 15 (App Router, Server Actions), React 19 |
| Bahasa | TypeScript |
| UI | Tailwind CSS 4, class-variance-authority, lucide-react |
| Data | Supabase PostgreSQL, Storage privat, Realtime Broadcast |
| AI | Google Gemini lewat `@google/genai` |
| Validasi | Zod 4 |
| Pengujian | Vitest |

## Mulai Cepat

Gunakan Node.js 22.12 atau lebih baru, Docker dan Supabase CLI. Ikuti [panduan lokal dan retensi](docs/ROOM-RETENTION.md) untuk profil Colima di Mac, aktivasi masa berlaku dan simulasi cleanup.

```bash
git clone https://github.com/JonathanVincent19/PatunganPlus.git
cd PatunganPlus
npm install
supabase start
npm run dev
```

Buka <http://localhost:3000>, atau <http://localhost:3000/demo> untuk mencoba tanpa database.

### Environment variables

Untuk development, `npm run dev` mengambil konfigurasi Supabase lokal langsung dari CLI. Untuk OCR lokal, set `LOCAL_GEMINI_API_KEY` khusus pengembangan di shell. Tabel berikut berlaku untuk deployment.

| Variabel | Wajib | Keterangan |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | Tidak | URL aplikasi tanpa garis miring di akhir. Default `http://localhost:3000`. |
| `NEXT_PUBLIC_BRAND_NAME` | Tidak | Mengganti nama merek tanpa mengubah kode. Default `Patungan+`. |
| `NEXT_PUBLIC_SUPABASE_URL` | Ya | Supabase Project Settings, API. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Ya | Supabase Project Settings, API. |
| `SUPABASE_SERVICE_ROLE_KEY` | Ya | Rahasia server. Jangan diberi prefix `NEXT_PUBLIC_`. |
| `GEMINI_API_KEY` | Untuk OCR | Rahasia server. Tanpa ini, input struk tetap bisa dilakukan manual. |
| `GEMINI_OCR_MODEL` | Tidak | Default `gemini-3.5-flash-lite`. |

## Skrip

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Server pengembangan |
| `npm run build` / `npm start` | Build dan jalankan produksi |
| `npm run typecheck` | Pemeriksaan tipe TypeScript |
| `npm run lint` | ESLint |
| `npm test` | Seluruh test Vitest, termasuk uji migrasi database (PGlite) |
| `npm run test:coverage` | Test dengan laporan cakupan |

## Struktur Proyek

```text
src/
├── actions/            Server Actions (room, peserta, struk, klaim, pelunasan)
├── app/                Halaman App Router dan Route Handlers (/api/ocr, /api/rooms/...)
├── components/         UI room, form struk, settlement, dan komponen dasar
├── hooks/              Sinkronisasi real-time
├── lib/
│   ├── engine/         Mesin keuangan murni (alokasi, split, settlement, WhatsApp)
│   ├── ocr/            Klien Gemini dan rekonsiliasi hasil OCR
│   ├── security/       Rate limit dan batas ukuran request
│   ├── supabase/       Klien, query room, penyimpanan struk
│   └── validators/     Skema Zod dan batas operasional
supabase/migrations/    Skema database, RLS, dan RPC
docs/                   PRD, arsitektur, dan daftar tugas
```

## Deploy ke Vercel

1. Impor repositori ini ke Vercel.
2. Isi semua environment variable di atas (`NEXT_PUBLIC_APP_URL` memakai domain produksi).
3. Pastikan migrasi dan bucket `receipts` sudah ada di proyek Supabase produksi.
4. Setelah deploy, coba di HP: buat room, pindai struk, buka link yang sama di dua perangkat, lalu salin ringkasan ke WhatsApp.

Catatan: rate limiter bersifat in-memory per instance, jadi batasnya tidak dibagi antar instance serverless. Untuk lalu lintas besar, pindahkan ke penyimpanan bersama seperti Redis.

## Dokumentasi

- [PRD](docs/PRD.md): kebutuhan produk
- [Arsitektur](docs/ARCHITECTURE.md): alur data, kontrak API, dan spesifikasi mesin keuangan
- [Model ancaman](THREAT-MODEL.md): batas kepercayaan dan invarian keamanan
- [Daftar tugas](docs/TASKS.md)

## Mengganti Nama Merek

Nama `Patungan+` terpusat di [`src/config/brand.ts`](src/config/brand.ts). Isi `NEXT_PUBLIC_BRAND_NAME` untuk mengganti tanpa mengubah kode, atau ubah nilai default, tagline, dan teks footer WhatsApp di file itu.

### Edit struk dan pemisahan item

- `/demo/struk/sebelum-lunas` mencontohkan lima peserta yang sudah memilih satu baris bersama. Coba **Pisahkan satu untuk saya** untuk melihat pembagian 4 + 1.
- `/demo/struk/setelah-lunas` mencontohkan empat transfer yang sudah lunas. Edit **Service charge (Rp)** menjadi **50000** untuk melihat konfirmasi dan pemberitahuan. Kedua demo menyimpan perubahan di browser.

Fitur untuk Room tersimpan memerlukan migrasi `0007_bill_edit_review.sql`. Pemisahan dan edit memeriksa revisi Room sebelum menyimpan. Pemberitahuan menampilkan pembayaran yang terdampak oleh perubahan terakhir yang memerlukan peninjauan.

### Struk Indonesia dan pembayar tambahan

- Pilih 1–4 foto **satu struk** dari galeri, berurutan dari atas ke bawah. Batas gabungan setelah kompresi 4 MB. Cek baris sambungan di pratinjau. Lampiran disimpan sebagai satu gambar privat.
- Periksa harga paket, isi paket, tambahan berbayar, pajak yang sudah termasuk, ongkir neto dan voucher pembayaran. Selisih terhadap total tercetak atau total yang tidak terbaca memerlukan konfirmasi sebelum simpan. Nominal tetap Rupiah utuh.
- **Atur pajak & biaya** mengatur dasar pajak dan service per item. **Bagi semua** membuka pilihan peserta. Aksi massal biaya bersama hanya menawarkan baris yang belum diklaim.
- **DP atau pembayar lain** mencatat kontribusi tambahan. Pembayar utama menanggung sisanya. Host bisa menggabungkan nama tamu yang tidak mempunyai rekening atau pembayaran jika Room belum memiliki transfer lunas maupun pemberitahuan perubahan pembayaran.
- Terapkan migrasi berurutan hingga `0008_receipt_details.sql` sebelum merilis fitur lengkap. Di database lama, editor tetap memakai kemampuan versi lama. Lihat [arsitektur](docs/ARCHITECTURE.md#12-alur-verifikasi-ocr-struk) untuk aturan hitung dan kompatibilitas.
