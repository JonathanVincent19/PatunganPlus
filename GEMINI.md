# Patungan+ — Panduan & Guardrails Proyek

> **Catatan Merek:** `Patungan+` adalah nama sementara. Seluruh teks merek, tagline, metadata, dan footer bagikan WhatsApp **wajib** merujuk ke `src/config/brand.ts` — dilarang hardcode string merek di komponen, API, atau template.

## 1. Ringkasan Proyek

**Patungan+** adalah aplikasi web kolaboratif **mobile-first** berkonsep **"One-Link Room"** tanpa wajib login (*Guest Mode* via URL `/room/[slug]`) yang menggabungkan:

1. **Split-Bill OCR Struk:** Memindai struk belanja Indonesia via Google Gemini API (Structured JSON Output) lalu membiarkan peserta mengklaim menu masing-masing secara live.
2. **Expense Mediator / Debt Simplification:** Aktif otomatis saat terdapat lebih dari 1 struk dengan pembayar berbeda di Room yang sama, menyederhanakan utang-piutang menjadi instruksi transfer seminimal mungkin.

Referensi lengkap proyek:
- Spesifikasi produk & acceptance criteria: `docs/PRD.md`
- Skema database, RLS, kontrak API, & spesifikasi engine: `docs/ARCHITECTURE.md`
- Checklist eksekusi bertahap (Tahap 1–5): `docs/TASKS.md`

---

## 2. Tech Stack Wajib

| Lapisan | Teknologi | Catatan Kritis |
| :--- | :--- | :--- |
| **Framework** | Next.js (App Router) + React | Gunakan Server Components secara default; `'use client'` hanya untuk interaktivitas |
| **Bahasa** | TypeScript (`strict: true`) | Wajib aktifkan `noUncheckedIndexedAccess: true`; dilarang `any` |
| **Styling & UI** | Tailwind CSS + shadcn/ui | Desain mobile-first satu jempol (*thumb-zone*), target sentuh >= 44px |
| **Database, Realtime, Storage** | Supabase (PostgreSQL, Broadcast Realtime, Private Storage) | RLS deny-all untuk `anon`; seluruh baca/tulis tervalidasi di server |
| **AI OCR Engine** | Google Gemini API via `@google/genai` | Model default `gemini-2.5-flash` dengan `responseMimeType: "application/json"` + `responseJsonSchema` |
| **Validasi & Testing** | Zod + Vitest | Zod di semua boundary input/output; Vitest wajib 100% hijau untuk `src/lib/engine/` |
| **Deployment** | Vercel | Environment variables terpisah antara server-only dan `NEXT_PUBLIC_*` |

---

## 3. Struktur Folder Target

```text
.
├── GEMINI.md                        # Panduan & guardrails utama (file ini)
├── .env.example                     # Template environment variables
├── .agents/
│   ├── rules/                       # Aturan kontekstual Antigravity
│   │   ├── architecture-and-stack.md
│   │   ├── financial-engine.md
│   │   └── ui-mobile-first.md
│   └── skills/                      # Custom workspace skills
│       ├── financial-math-tdd/SKILL.md
│       └── gemini-receipt-ocr/SKILL.md
├── docs/
│   ├── PRD.md                       # Product Requirements Document
│   ├── ARCHITECTURE.md              # Arsitektur, SQL, RLS, API, Engine specs
│   └── TASKS.md                     # Roadmap 5 tahap (atomic checklist)
├── supabase/
│   └── migrations/                  # File migrasi SQL berurutan (0001_...)
└── src/
    ├── app/                         # Next.js App Router (pages, layouts, API routes)
    │   ├── api/
    │   │   ├── ocr/route.ts         # Endpoint OCR Gemini Structured Output
    │   │   └── rooms/[slug]/...     # Route handlers (jika perlu di luar Server Actions)
    │   ├── room/[slug]/             # Halaman utama One-Link Room
    │   ├── layout.tsx
    │   └── page.tsx                 # Landing + form cepat buat Room
    ├── config/
    │   └── brand.ts                 # Single source of truth nama merek & konfigurasi
    ├── components/
    │   ├── ui/                      # Primitif shadcn/ui
    │   ├── room/                    # Komponen domain Room, Peserta, Tab
    │   ├── bill/                    # Upload OCR, Form Verifikasi, Daftar Item
    │   └── settlement/              # Ringkasan Tagihan, Debt Cards, WhatsApp Share
    ├── lib/
    │   ├── engine/                  # Pure functions kalkulasi finansial (NO side effects)
    │   │   ├── types.ts
    │   │   ├── allocate.ts          # Largest Remainder Method (integer-only / BigInt)
    │   │   ├── bill-split.ts        # Kalkulasi per struk + bucket unclaimed
    │   │   ├── settlement.ts        # Net balance & greedy debt simplification
    │   │   ├── whatsapp.ts          # Generator teks ringkasan WhatsApp
    │   │   └── __tests__/           # Unit tests Vitest (target 100% coverage)
    │   ├── ocr/                     # Client Gemini, prompt struk ID, reconciler subtotal
    │   ├── supabase/                # Client browser (Realtime) & admin server-only
    │   ├── validators/              # Skema Zod terpusat (room, bill, claim, ocr)
    │   └── formatters/              # Formatter Rupiah (IDR), tanggal, slug
    └── actions/                     # Next.js Server Actions (mutasi DB + Broadcast)
```

---

## 4. Standar Penamaan & Konvensi Kode

- **File & Folder:** `kebab-case` (`bill-split.ts`, `receipt-review-form.tsx`). Komponen React tetap memakai nama file `kebab-case` dengan export `PascalCase` (`export function ReceiptReviewForm()`).
- **Variabel & Fungsi:** `camelCase`; konstanta global `SCREAMING_SNAKE_CASE` (`BRAND_CONFIG`, `MAX_RECEIPT_BYTES`).
- **Tipe & Interface:** `PascalCase`; gunakan `type Rupiah = number` (didokumentasikan sebagai integer IDR aman) untuk seluruh nominal uang.
- **Database PostgreSQL:** `snake_case` jamak untuk nama tabel (`rooms`, `participants`, `bills`, `bill_items`, `item_claims`, `settlements`), `snake_case` untuk kolom (`paid_by_participant_id`, `share_count`).
- **Server Actions & API:** Semua input divalidasi dengan Zod sebelum menyentuh DB. Return discriminated union `{ ok: true; data: T } | { ok: false; error: string; code?: string }` agar error handling di UI konsisten.
- **Import Path:** Gunakan alias `@/*` yang memetakan ke `src/*`. Hindari relative import lintas domain lebih dari 1 level (`../../`).

---

## 5. Aturan Larangan Keras (Guardrails)

1. **DILARANG FLOAT UNTUK UANG:** Semua nominal Rupiah (IDR) wajib disimpan dan dihitung sebagai **integer** (gunakan `BigInt` untuk perkalian/pembagian antara dan *Largest Remainder Method* murni integer). Dilarang memakai `float`, `toFixed()` untuk pembulatan finansial, atau tipe SQL `NUMERIC/REAL/DOUBLE`.
2. **DILARANG HARDCODE MEREK:** Jangan menulis literal `"Patungan+"` di luar `src/config/brand.ts` (kecuali dokumentasi `docs/`).
3. **DILARANG BOCORKAN SECRET KE CLIENT:** `GEMINI_API_KEY` dan `SUPABASE_SERVICE_ROLE_KEY` hanya boleh diakses di kode server (`src/app/api/`, `src/actions/`, `src/lib/supabase/admin.ts` dengan `import 'server-only'`).
4. **DILARANG PAKAI SDK GEMINI DEPRECATED:** Gunakan `@google/genai`, **bukan** `@google/generative-ai`.
5. **DILARANG AUTO-SAVE HASIL OCR:** Output `/api/ocr` wajib tampil di form review manual terlebih dahulu; user harus meninjau dan menekan simpan secara eksplisit.
6. **DILARANG LEWATI TEST ENGINE:** Jangan melanjutkan dari Tahap 1 ke Tahap 2 sebelum seluruh unit test Vitest di `src/lib/engine/` lulus 100% tanpa skip.
7. **DILARANG SCOPE CREEP FASE 2:** Jangan membangun login akun, multi-mata uang, ekspor PNG/PDF, atau rasio split persentase kustom selama fase MVP.
8. **DILARANG BUKA RLS ANON UNTUK TABEL DATA:** Jangan membuat policy `SELECT/INSERT/UPDATE/DELETE` terbuka (`USING (true)`) untuk role `anon` pada tabel yang memuat data pengguna (termasuk `payment_account`).

---

## 6. Alur Kerja Agent Saat Coding

1. Cek posisi tugas saat ini di `docs/TASKS.md` dan kerjakan secara atomic satu per satu.
2. Aktifkan custom skill `.agents/skills/financial-math-tdd/SKILL.md` sebelum menulis atau mengubah kode di `src/lib/engine/`.
3. Aktifkan custom skill `.agents/skills/gemini-receipt-ocr/SKILL.md` sebelum menulis atau mengubah endpoint `/api/ocr` dan skema OCR.
4. Jalankan `npm run typecheck`, `npm run lint`, dan `npm run test` sebelum menandai sebuah tahap selesai.
