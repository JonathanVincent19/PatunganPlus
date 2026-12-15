---
trigger: glob
globs: "src/app/**/*.tsx, src/components/**/*.tsx, src/app/**/*.css"
description: >-
  Panduan UX mobile-first satu jempol untuk layar HP, target sentuh minimal 44px,
  bottom action bar, feedback instan saat klaim item, tipografi angka tabular,
  dan prinsip desain tajam non-generik.
---

# Mobile-First UI & UX Rules

## 1. Ergonomi Satu Jempol (Mobile-First First-Class)

- Desain pertama untuk lebar viewport **360px–430px** (layar HP modern), lalu perlebar secara rapi menjadi container terpusat (`max-w-lg mx-auto`) di layar desktop.
- **Target Sentuh Minimum 44px:** Setiap elemen interaktif (tombol, kartu item menu yang diketuk untuk klaim, chip pemilih peserta, toggle "Sudah Bayar", stepper porsi `+/-`) wajib memiliki area sentuh minimal `44px x 44px` (`min-h-11 min-w-11`).
- **Sticky Bottom Action Bar:** Aksi utama kontekstual (seperti "Tambah Struk", "Lanjut ke Ringkasan", "Salin untuk WhatsApp") ditempatkan di bottom bar lengket dalam *thumb zone* dengan memperhitungkan safe-area HP (`pb-[env(safe-area-inset-bottom)]`).
- **Hindari Horizontal Scroll Tak Sengaja:** Gunakan `overflow-x-hidden` pada root container dan hanya izinkan scroll horizontal eksplisit pada bar chip peserta (`overflow-x-auto scrollbar-none`).

## 2. Interaksi Real-Time Item Claiming

- **Feedback Instan (< 100ms Perceived Latency):**
  - Saat peserta mengetuk kartu item untuk mengklaim atau melepas klaim, terapkan **Optimistic UI** segera (perubahan warna border/background, badge avatar inisial muncul, subtotal pribadi di bottom bar langsung berubah) sebelum round-trip Server Action selesai.
  - Jika Server Action gagal, lakukan rollback state secara mulus dan tampilkan toast error ringkas.
- **Identitas Aktif Selalu Jelas:**
  - Peserta wajib mudah melihat "Saya sedang mengklaim sebagai: **[Nama]**" di bagian atas sticky header (disimpan di `localStorage` per `roomSlug` agar tidak perlu pilih ulang saat refresh).
  - Jika belum memilih identitas, mengetuk item akan membuka bottom sheet "Pilih namamu dulu" (satu ketuk langsung lanjut klaim).
- **Split Porsi (`share_count`) Tanpa Rumit:**
  - Ketuk 1x pada item = klaim 1 porsi (`share_count = 1`); ketuk lagi atau tekan kontrol `- / +` untuk menyesuaikan porsi (mis. pesan 2 porsi atau hapus klaim).
  - Tampilkan avatar/inisial semua peserta yang ikut mengklaim item tersebut dan nominal per porsi secara transparan.
- **Peringatan Item Belum Diklaim:**
  - Tampilkan banner peringatan amber yang jelas beserta jumlah & nominal item yang belum diklaim siapa pun, dengan tombol lompat ke item tersebut.

## 3. Tipografi Finansial & Kejelasan Angka

- **Tabular Numerals Wajib:** Semua nominal Rupiah, kuantitas, subtotal, dan persentase wajib memakai `tabular-nums` (`font-variant-numeric: tabular-nums`) agar deretan angka sejajar vertikal dan nyaman dipindai cepat.
- **Format Rupiah Konsisten:** Selalu gunakan helper `@/lib/formatters/currency` (`Rp 45.000`, tanpa `,00`).
- **Hierarki Visual Ringkas:** Utamakan keterbacaan angka penting (Total Tagihan Saya, Nominal Transfer, Status Lunas) di atas elemen dekoratif.

## 4. Hindari Desain Generik AI

- **Dilarang** memakai estetika klise AI: gradasi ungu-biru neon menyala, kartu berbayangan gelap berlebihan (*heavy drop-shadow*), ikon emoji generik berlebihan di setiap judul, atau animasi melayang yang memperlambat interaksi.
- **Arah Visual Produk:**
  - Bersih, hangat, taktil seperti nota modern / aplikasi finansial ritel yang ramah (*warm neutral surface*, kontras teks tinggi WCAG AA, satu warna aksen primer yang tegas seperti emerald/teal untuk status konfirmasi/lunas, serta amber hangat untuk peringatan item belum diklaim atau selisih subtotal OCR).
  - Gunakan **Bottom Sheet / Drawer** (bukan modal desktop kaku di tengah layar) untuk form tambah peserta, edit item cepat, dan konfirmasi hapus di layar HP.
  - Sediakan **Skeleton Loader** yang proporsional saat memproses OCR Gemini (disertai teks progres informatif seperti *"Membaca item & harga dari struk..."*) agar pengguna tahu proses AI sedang berjalan.
