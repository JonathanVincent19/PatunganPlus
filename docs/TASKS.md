# Roadmap & Checklist Tugas Atomik — Patungan+

Dokumen ini memecah implementasi MVP menjadi **5 tahap berurutan** dengan *atomic tasks* kecil dan **Verification Gate** ketat di setiap akhir tahap.

> **Aturan Eksekusi:** Kerjakan tugas secara berurutan. Jangan melompat ke tahap berikutnya sebelum seluruh item pada **Gate Verification** tahap berjalan lulus 100%.

---

## Tahap 1: Scaffolding Next.js + Pure Math & Settlement Engine + Vitest

**Tujuan:** Menyiapkan fondasi proyek Next.js strict TypeScript, konfigurasi merek terpusat, dan *financial engine* murni yang 100% teruji sebelum menyentuh database atau UI.

- [x] **1.1** Inisialisasi proyek Next.js (App Router, TypeScript, Tailwind CSS, ESLint, `src/` directory, alias `@/*`) dan setel `serverActions.bodySizeLimit: '4mb'` di `next.config.ts`.
- [x] **1.2** Perketat `tsconfig.json` (`strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`) dan tambahkan script `typecheck` di `package.json`.
- [x] **1.3** Setup shadcn/ui (tema *warm neutral* + aksen emerald & amber, utilitas `cn`, font dengan dukungan `tabular-nums`).
- [x] **1.4** Install dependensi inti Tahap 1: `zod`, `vitest`, `@vitest/coverage-v8`, `server-only`, `nanoid`, `lucide-react`.
- [x] **1.5** Buat `vitest.config.ts` dengan alias `@/*` dan konfigurasi coverage untuk `src/lib/engine/**`.
- [x] **1.6** Buat `src/config/brand.ts` (`BRAND_CONFIG`) sebagai sumber tunggal nama merek, tagline, metadata, dan footer WhatsApp.
- [x] **1.7** Buat helper formatter `src/lib/formatters/currency.ts` (`formatRupiah`) dan `src/lib/formatters/slug.ts` (`generateRoomSlug`) + unit test dasar.
- [x] **1.8** Ikuti skill `.agents/skills/financial-math-tdd/SKILL.md`: buat `src/lib/engine/types.ts` dan `src/lib/engine/errors.ts` (integer guards).
- [x] **1.9** TDD Red->Green `src/lib/engine/allocate.ts` (`allocateProportional` berbasis `BigInt` Largest Remainder Method) + `allocate.test.ts`.
- [x] **1.10** TDD Red->Green `src/lib/engine/bill-split.ts` (`calculateBillSplit` dengan multi-claim `shareCount`, bucket `__UNCLAIMED__`, dan guard discount cap `discountAmount <= subtotal + taxAmount + serviceCharge`) + `bill-split.test.ts`.
- [x] **1.11** TDD Red->Green `src/lib/engine/settlement.ts` (`calculateRoomBalances` & greedy `simplifyDebts`) + `settlement.test.ts`.
- [x] **1.12** Pastikan minimal **20 edge cases wajib** dari skill `financial-math-tdd` seluruhnya tercakup di test suite.

### Gate Verification Tahap 1 (WAJIB HIJAU 100% SEBELUM TAHAP 2)
- [x] `npm run test` lulus 100% (0 failed, 0 skipped).
- [x] `npx vitest run --coverage src/lib/engine` mencapai coverage >= 95% (target 100% di `allocate.ts`, `bill-split.ts`, `settlement.ts`).
- [x] `npm run typecheck` dan `npm run lint` lolos tanpa error.

---

## Tahap 2: Migrasi Supabase + Guest Room & CRUD Struk Manual

**Tujuan:** Menghubungkan aplikasi ke Supabase PostgreSQL dengan RLS aman, membuat alur Guest Room (`/room/[slug]`), manajemen peserta, dan input struk manual lengkap.

- [x] **2.1** Install `@supabase/supabase-js` dan buat `src/lib/env.ts` (validasi env server & public dengan Zod).
- [x] **2.2** Buat file migrasi `supabase/migrations/0001_initial_schema.sql` sesuai `docs/ARCHITECTURE.md` (6 tabel inti, constraints integer `BIGINT` termasuk `chk_bills_discount_cap`, index, RLS deny-all untuk `anon`/`authenticated`, serta PostgreSQL RPC `save_bill_atomic` yang mempertahankan `item_claims` saat edit).
- [x] **2.3** Jalankan migrasi di proyek Supabase & buat Private Storage Bucket `receipts`.
- [x] **2.4** Buat `src/lib/supabase/admin.ts` (`import 'server-only'`, `service_role`) dan `src/lib/supabase/browser.ts` (khusus Realtime Broadcast).
- [x] **2.5** Buat skema Zod domain di `src/lib/validators/`: `room.ts`, `participant.ts`, `bill.ts` (termasuk cap `discountAmount <= subtotal + taxAmount + serviceCharge`), `claim.ts`, `settlement.ts`.
- [x] **2.6** Buat query loader server-side `src/lib/supabase/room-queries.ts` (`getRoomSnapshotBySlug` tanpa generate Signed URL) beserta helper guard anti-IDOR (`assertRoomOwnership`).
- [x] **2.7** Buat Server Actions:
  - `src/actions/room.ts` (`createRoomAction`)
  - `src/actions/participant.ts` (`upsertParticipantAction`, `deleteParticipantAction`)
  - `src/actions/bill.ts` (`saveBillAction` via RPC `save_bill_atomic`, `deleteBillAction`, `getReceiptSignedUrlAction` on-demand)
- [x] **2.8** Bangun halaman utama `src/app/page.tsx`: hero ringkas memakai `BRAND_CONFIG` + form cepat buat Room (judul + daftar peserta awal + info rekening opsional).
- [x] **2.9** Bangun halaman `src/app/room/[slug]/page.tsx` (Server Component + `not-found.tsx` custom) yang memuat snapshot Room dan menampilkan tab **Struk**, **Peserta**, dan **Ringkasan**.
- [x] **2.10** Bangun komponen Form Input Struk Manual (`src/components/bill/bill-editor-form.tsx`): pilih pembayar, tambah/edit/hapus item (nama, qty, harga satuan/total), input PB1/pajak, service charge, diskon, pembulatan POS, dan kalkulasi Grand Total otomatis.
- [x] **2.11** Bangun komponen manajemen peserta di dalam Room (`src/components/room/participants-sheet.tsx`) untuk tambah/edit rekening & hapus peserta secara aman.

### Gate Verification Tahap 2
- [ ] Buat Room baru -> redirect ke `/room/[slug]` -> tambah/edit/hapus peserta -> tambah 2 struk manual dengan pembayar berbeda -> refresh halaman -> seluruh data persisten.
- [x] Verifikasi keamanan: request langsung `GET /rest/v1/participants` memakai `anon` key ditolak oleh RLS (0 rows / permission denied).
- [x] `npm run typecheck`, `npm run lint`, dan `npm run test` lulus 100%.

---

## Tahap 3: Integrasi Gemini OCR Struk + Form Verifikasi

**Tujuan:** Menambahkan kemampuan scan/upload foto struk Indonesia memakai `@google/genai` (Structured JSON Output) yang masuk ke Form Verifikasi interaktif dengan deteksi selisih subtotal.

- [x] **3.1** Install `@google/genai` (dan `zod-to-json-schema` bila versi Zod < v4).
- [x] **3.2** Ikuti skill `.agents/skills/gemini-receipt-ocr/SKILL.md`: buat `src/lib/validators/ocr.ts` (`ocrLineItemSchema`, `geminiReceiptRawSchema`).
- [x] **3.3** Buat `src/lib/ocr/prompt.ts` (prompt khusus struk Indonesia: titik ribuan, PB1/PPN/SC/Diskon/Pembulatan, abaikan Tunai/QRIS/Kembalian, anti-halusinasi struk buram).
- [x] **3.4** Buat `src/lib/ocr/reconcile.ts` (`reconcileOcrResult`) + unit test Vitest `src/lib/ocr/__tests__/reconcile.test.ts` (uji cocok 100%, selisih subtotal, selisih grand total, `subtotal === null`, `isReceipt === false`).
- [x] **3.5** Buat `src/lib/ocr/gemini-client.ts` (`import 'server-only'`) yang membaca model dari env `GEMINI_OCR_MODEL` (fallback `"gemini-2.5-flash"`, tanpa hardcode) dengan `responseMimeType: "application/json"` + `responseJsonSchema` + timeout guard (25s).
- [x] **3.6** Buat Route Handler `src/app/api/ocr/route.ts`: validasi `roomSlug`, validasi MIME/size `<= 4 MB` (aman di bawah limit 4.5 MB Vercel Serverless), panggil Gemini, validasi Zod, jalankan `reconcileOcrResult`, dan kembalikan respons terstandar.
- [x] **3.7** Buat helper kompresi gambar browser `src/lib/utils/compress-image.ts` (resize `<= 1600px`, JPEG ~0.82) untuk hemat kuota mobile.
- [x] **3.8** Bangun komponen `src/components/bill/receipt-upload-sheet.tsx` dengan pilihan kamera/galeri, skeleton loader progresif, fallback 1 ketuk ke input manual jika gagal, dan upload foto struk `<= 4 MB` ke Private Storage Bucket `receipts` (via Route Handler terpisah atau Server Action dengan `bodySizeLimit: '4mb'`) saat user menekan "Simpan Struk".
- [x] **3.9** Hubungkan hasil OCR ke `BillEditorForm` dengan **Banner Peringatan Selisih Subtotal / Grand Total** (warna amber, menampilkan nominal selisih & peringatan baris buram dari Gemini) + tombol **"Lihat Foto Struk"** yang memanggil `getReceiptSignedUrlAction` secara *on-demand*.

### Gate Verification Tahap 3
- [x] Unit test `reconcile.test.ts` dan seluruh test engine lulus 100%.
- [ ] Uji end-to-end dengan foto struk Indonesia nyata (PB1 + service + diskon): hasil muncul di form review, peringatan selisih tampil akurat bila ada mismatch, user bisa edit lalu simpan.
- [ ] Uji error handling dengan gambar non-struk -> muncul pesan ramah & tombol coba ulang / manual.
- [x] Verifikasi `GEMINI_API_KEY` tidak bocor ke client bundle (`npm run build`).

---

## Tahap 4: Supabase Realtime Multiplayer + Mobile-First UI Polish

**Tujuan:** Mewujudkan pengalaman klaim item *real-time* yang mulus dengan satu jempol di layar HP serta umpan balik visual instan.

- [x] **4.1** Buat Route Handler `src/app/api/rooms/[slug]/state/route.ts` (`Cache-Control: no-store`, tanpa generasi Signed URL) untuk resync snapshot Room.
- [x] **4.2** Buat helper broadcast server-side `src/lib/supabase/broadcast.ts` (`broadcastRoomUpdate(roomId, kind, senderClientId)`) dan pasangkan di seluruh Server Actions mutasi (`participant`, `bill`, `claim`, `settlement`).
- [x] **4.3** Buat Server Action `src/actions/claim.ts` (`setItemClaimAction`: upsert `share_count >= 1` atau delete saat `0`, dengan verifikasi `room_id` & teruskan `senderClientId`).
- [x] **4.4** Buat custom hook `src/hooks/use-room-realtime.ts` dengan `senderClientId` unik per browser tab yang berlangganan ke Supabase Broadcast `room:${roomId}`, mengabaikan event dari tab sendiri (mencegah Optimistic UI flicker), menerapkan **debounce ~300ms** saat resync `/state`, menampilkan status koneksi (online/reconnecting), dan melakukan resync otomatis saat reconnect atau tab kembali aktif.
- [x] **4.5** Buat komponen pemilih identitas aktif (`src/components/room/identity-bar.tsx`) yang persisten di `localStorage` per `slug`, dengan Bottom Sheet *"Pilih namamu dulu"* jika user langsung mengetuk item.
- [x] **4.6** Bangun kartu klaim item interaktif (`src/components/bill/claimable-item-card.tsx`):
  - Target sentuh `>= 44px`, Optimistic UI instan (< 100ms perceived latency) dengan rollback jika gagal.
  - Tap 1x untuk klaim, kontrol `- / +` untuk `share_count` split porsi.
  - Tampilan avatar/inisial semua pengklaim & nominal porsi masing-masing (`tabular-nums`).
- [x] **4.7** Bangun banner peringatan **Item Belum Diklaim** (`src/components/bill/unclaimed-warning-banner.tsx`) dengan tombol scroll ke item terkait.
- [x] **4.8** Bangun **Multi-Bill Switcher** & **Sticky Bottom Action Bar** (menampilkan *"Total Tagihanmu Saat Ini"* secara live + tombol aksi utama dalam *thumb-zone* dengan `env(safe-area-inset-bottom)`).
- [x] **4.9** Audit & polish UI mobile-first sesuai `.agents/rules/ui-mobile-first.md` di viewport `360px`, `390px`, dan desktop (`max-w-lg`).

### Gate Verification Tahap 4
- [ ] Uji 2 browser/tab berdampingan pada `/room/[slug]` yang sama: klaim item di Tab A langsung muncul di Tab B dalam `< 1 detik`; tambah struk di Tab B langsung muncul di Tab A.
- [x] Uji split 1 item oleh 2–3 orang dengan `share_count` berbeda -> total seluruh peserta + unclaimed selalu sama persis dengan Grand Total struk.
- [x] Audit viewport `360px`: tidak ada horizontal overflow tak sengaja, semua tombol/kartu interaktif `>= 44px`, semua angka sejajar dengan `tabular-nums`.

---

## Tahap 5: Generator Ringkasan WhatsApp + Settlement Status + Deployment & README

**Tujuan:** Menyelesaikan fitur settlement (toggle "Sudah Bayar", salin teks WhatsApp), menyiapkan deployment produksi Vercel, dan menulis README studi kasus berkualitas portofolio.

- [x] **5.1** Buat Server Action `src/actions/settlement.ts` (`toggleSettlementPaidAction`) untuk upsert status `is_paid` + snapshot `amount` di tabel `settlements` + Realtime Broadcast.
- [x] **5.2** TDD `src/lib/engine/whatsapp.ts` (`formatWhatsAppSummary` memakai `BRAND_CONFIG`) + unit test `src/lib/engine/__tests__/whatsapp.test.ts` (skenario single-bill, multi-bill mediator, rekening kosong vs terisi, peringatan item belum diklaim).
- [x] **5.3** Bangun tab Ringkasan & Settlement (`src/components/settlement/settlement-view.tsx`):
  - Rincian per peserta (subtotal, pajak, service, diskon, total konsumsi, total bayar, saldo bersih).
  - Badge aktif otomatis **"Mode Expense Mediator"** saat `>= 2` pembayar unik.
  - Kartu instruksi transfer minimal lengkap dengan tombol salin nomor rekening, toggle **"Sudah Bayar"**, dan deteksi **"Nominal Berubah"**.
  - Tombol **"Salin untuk WhatsApp"** + feedback toast konfirmasi.
- [x] **5.4** Lengkapi metadata SEO & OpenGraph dinamis di `src/app/layout.tsx` dan `src/app/room/[slug]/page.tsx` memakai `BRAND_CONFIG` agar preview link di grup WhatsApp terlihat rapi dan informatif.
- [x] **5.5** Tulis `README.md` studi kasus produk & arsitektur (masalah, konsep One-Link Room, arsitektur keamanan Guest Mode, integer-only Largest Remainder engine, cara setup lokal & env, panduan ganti merek di `src/config/brand.ts`).
- [x] **5.6** Jalankan pemeriksaan produksi penuh: `npm run typecheck`, `npm run lint`, `npm run test`, dan `npm run build`.
- [ ] **5.7** Siapkan Deployment Checklist Vercel (set seluruh env vars di Vercel Dashboard, hubungkan produksi Supabase, uji end-to-end di perangkat HP sungguhan via URL produksi).

### Gate Verification Tahap 5 (MVP Siap Rilis)
- [ ] Seluruh Acceptance Criteria (`AC-1.1` hingga `AC-5.4`) di `docs/PRD.md` terverifikasi lulus.
- [ ] Teks salinan WhatsApp diuji tempel langsung di WhatsApp (format bold, bullet, nominal Rupiah, rekening, dan link Room rapi terbaca).
- [ ] `npm run build` sukses bersih dan aplikasi berjalan mulus di URL Vercel tanpa error console/server.
