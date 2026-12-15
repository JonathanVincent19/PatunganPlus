---
trigger: always_on
description: >-
  Aturan arsitektur Next.js App Router, batasan Server vs Client Components,
  struktur folder src/, validasi Zod, keamanan Supabase Guest Mode, dan
  konfigurasi branding terpusat di src/config/brand.ts.
---

# Architecture & Stack Rules

## 1. Next.js App Router: Server vs Client Components

- **Server Components by Default:** Semua file di `src/app/` adalah Server Components secara default. Jangan tambahkan `'use client'` pada `layout.tsx` atau `page.tsx`.
- **Dorong `'use client'` ke Daun (Leaf Components):** Hanya tandai komponen sebagai `'use client'` bila membutuhkan state React (`useState`, `useReducer`), event handler DOM, hook browser (`localStorage`, `navigator.clipboard`), atau langganan Supabase Realtime Broadcast.
- **Data Fetching Awal di Server:** Halaman `/room/[slug]` wajib memuat snapshot awal Room, peserta, struk, item, klaim, dan status settlement di Server Component lalu meneruskannya sebagai props serializable ke komponen interaktif client.
- **Mutasi via Server Actions / Route Handlers:**
  - Mutasi CRUD standar (buat room, tambah peserta, simpan struk, toggle klaim, toggle sudah bayar) menggunakan Next.js Server Actions di `src/actions/`.
  - Upload file multipart & pemanggilan Gemini OCR menggunakan Route Handler `POST /api/ocr` (dan upload foto struk terverifikasi di server ke Supabase Private Storage).

## 2. Struktur Folder & Batas Dependensi `src/`

- `src/lib/engine/` **wajib 100% pure TypeScript**:
  - Dilarang mengimpor React, Next.js, Supabase, `fs`, `fetch`, atau `Date.now()` / `Math.random()`.
  - Semua input berupa plain objects/arrays dan output deterministik.
- `src/lib/validators/` menyimpan seluruh skema Zod yang dipakai bersama oleh client form, Server Actions, dan Route Handlers.
- `src/lib/supabase/`:
  - `admin.ts`: menggunakan `SUPABASE_SERVICE_ROLE_KEY`, wajib diawali `import 'server-only';`.
  - `browser.ts`: menggunakan `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY`, dipakai **khusus** untuk Supabase Realtime Broadcast channel (bukan query langsung tabel sensitif).
- `src/config/brand.ts`: satu-satunya tempat menyimpan konfigurasi merek.

## 3. Konfigurasi Merek Terpusat (`src/config/brand.ts`)

- Setiap referensi ke nama aplikasi, tagline, judul metadata SEO, deskripsi OpenGraph, atau footer teks salin WhatsApp **wajib** mengimpor `BRAND_CONFIG` dari `@/config/brand`.
- Dilarang menulis string literal nama proyek (`"Patungan+"`) di file komponen, API, atau test (kecuali test yang memverifikasi integrasi `BRAND_CONFIG`).
- Struktur minimum yang wajib diekspor:
  - `name`: nama merek (default `"Patungan+"`, mendukung override via `NEXT_PUBLIC_BRAND_NAME`)
  - `tagline`: slogan singkat produk
  - `shortDescription`: deskripsi metadata/OG
  - `whatsappFooter`: teks atribusi di bagian bawah ringkasan WhatsApp
  - `roomSlugPrefix`: opsional / helper generator slug URL

## 4. Kontrak Validasi Zod

- **Validasi di Setiap Boundary:**
  1. Payload masuk ke setiap Server Action (`src/actions/*.ts`).
  2. Multipart form & respons JSON Gemini di `POST /api/ocr`.
  3. Environment variables server/client saat boot (`src/lib/env.ts`).
- Gunakan `safeParse()` di Server Actions/API agar error validasi dapat dipetakan menjadi pesan ramah pengguna dalam Bahasa Indonesia tanpa membocorkan stack trace.
- Seluruh nominal uang dalam skema Zod wajib menggunakan `z.number().int().finite()` (dengan `.nonnegative()` untuk harga/pajak/service/diskon, kecuali `roundingAdjustment` yang boleh negatif/positif integer).

## 5. Keamanan Guest Mode & Anti-IDOR

- **Verifikasi Cakupan Room (Room-Scoped Guard):** Setiap Server Action yang menerima `billId`, `billItemId`, atau `participantId` wajib memverifikasi bahwa entitas tersebut benar-benar milik `roomId` yang sesuai dengan `slug` aktif sebelum melakukan `UPDATE` atau `DELETE`.
- **Anti-Scraping:** Jangan pernah membuat endpoint atau query yang mengembalikan daftar seluruh Room atau seluruh peserta lintas Room.
- **Private Receipt Storage:** Foto struk di bucket `receipts` tidak boleh public URL permanen; sajikan melalui Signed URL berdurasi pendek yang dibuat di server.
