# Product Requirements Document (PRD) — Patungan+

> **Catatan Merek:** `Patungan+` adalah nama sementara. Nama merek final belum ditentukan dan seluruh referensi merek dalam kode wajib terpusat di `src/config/brand.ts` agar dapat diganti dalam satu tempat.

---

## 1. Ringkasan Eksekutif & Konsep Produk

**Patungan+** adalah aplikasi web kolaboratif **mobile-first** berkonsep **"One-Link Room"** tanpa wajib login (*Guest Mode*). Cukup dengan satu tautan unik (`/room/[slug]`), sekelompok teman dapat menyelesaikan seluruh urusan patungan dari makan siang singkat hingga liburan akhir pekan dalam satu tempat:

1. **Split-Bill OCR Struk:** Foto struk -> AI membaca item, harga, PB1/PPN, service charge, diskon, dan pembulatan -> peserta tinggal ketuk menu yang mereka pesan secara *real-time*.
2. **Auto Expense Mediator (Debt Simplification):** Jika dalam Room yang sama ada lebih dari 1 struk dengan pembayar berbeda (mis. Budi bayar makan malam, Ani bayar kopi, Citi bayar parkir), aplikasi otomatis menyederhanakan utang-piutang menjadi jumlah transfer paling minimal.

### Nilai Utama Produk
- **Zero-Friction Guest Mode:** Tidak perlu unduh aplikasi, tidak perlu daftar akun, langsung buka link di browser HP dari grup WhatsApp.
- **Akurasi Rupiah 100% (Zero Discrepancy):** Tidak ada lagi selisih Rp 1–Rp 500 akibat pembulatan pajak/diskon manual di kalkulator.
- **Kolaboratif Live:** Mengurangi beban satu orang "bendahara" yang biasanya harus menanyai pesanan semua orang satu per satu.

---

## 2. Target Pengguna & Persona

| Persona | Peran | Kebutuhan Utama |
| :--- | :--- | :--- |
| **Koordinator / Pembayar Utama** | Orang yang menalangi pembayaran di kasir | Foto struk cepat, langsung bagikan 1 link ke grup WA, tidak salah hitung pajak/diskon, mudah melacak siapa yang sudah transfer. |
| **Peserta / Anggota Grup** | Teman makan/hangout yang membuka link dari WA | Pilih nama sendiri tanpa login, ketuk menu yang dipesan dengan satu jempol, langsung tahu total bayar & nomor rekening tujuan. |
| **Multi-Payer (Roadtrip / Nongkrong Maraton)** | Grup yang berpindah 2–4 tempat dengan pembayar bergantian | Menambah beberapa struk di Room yang sama lalu mendapat instruksi transfer paling ringkas tanpa saling transfer bolak-balik. |

---

## 3. User Flows Inti (MVP)

### Flow 1 — Membuat Guest Room & Membagikan Tautan
1. Pengguna membuka halaman utama (`/`).
2. Pengguna mengisi **Judul Room** (mis. *"Bukber Tim Produk"*) dan daftar **Peserta** (minimal 2 orang; untuk tiap peserta dapat mengisi nama + info rekening/e-wallet opsional seperti `BCA 1234567890` atau `GoPay 0812xxxx`).
3. Pengguna menekan **"Buat Room"**.
4. Sistem membuat Room dengan slug unik sulit ditebak (`/room/[slug]`), lalu mengarahkan pengguna ke halaman Room.
5. Pengguna dapat langsung menyalin tautan Room (1 ketuk tombol **"Salin Link"**) untuk dibagikan ke grup WhatsApp, dan dapat menambah/mengedit peserta kapan saja di dalam Room.

### Flow 2 — Menambah Struk (OCR AI atau Input Manual)
1. Di dalam Room, siapa pun menekan **"Tambah Struk"** di bottom action bar.
2. Pengguna memilih mode **Scan Struk (Foto/Galeri)** atau **Isi Manual**.
3. **Jika Scan Struk:**
   - Gambar dikompresi di browser -> dikirim ke `POST /api/ocr` (Gemini Structured JSON Output).
   - Skeleton loader + pesan progres muncul selama proses OCR.
   - Hasil ekstraksi (nama tempat, daftar item, qty, harga, subtotal, PB1/pajak, service charge, diskon, pembulatan, grand total) tampil di **Form Verifikasi Interaktif** (belum disimpan ke database).
   - Jika `sum(items) !== subtotal` atau `computedGrandTotal !== grandTotal`, muncul **banner peringatan amber** yang menyorot nominal selisihnya.
4. Pengguna memilih **Siapa yang Membayar Struk Ini**, meninjau/mengedit baris yang kurang tepat (tambah/hapus/edit item, ubah pajak/diskon), lalu menekan **"Simpan Struk"**.
5. Struk tersimpan, foto asli (jika ada) diunggah ke storage privat, dan seluruh peserta lain yang membuka Room langsung melihat struk baru secara *real-time*.

### Flow 3 — Real-Time Item Claiming (Multiplayer)
1. Peserta membuka `/room/[slug]` di HP.
2. Jika belum memilih identitas, muncul prompt/chip cepat **"Kamu yang mana?"** (pilihan disimpan di `localStorage` perangkat untuk Room tersebut; bisa diganti kapan saja).
3. Peserta melihat daftar item pada struk aktif dan mengetuk item yang dipesannya:
   - **Ketuk 1x:** Mengklaim 1 porsi (`share_count = 1`) dengan feedback visual instan (*Optimistic UI*).
   - **Split Bersama:** Jika lebih dari 1 orang mengetuk item yang sama, biaya item otomatis terbagi proporsional sesuai `share_count` masing-masing (mis. 1:1 untuk bagi rata, atau 2:1 jika satu orang pesan 2 porsi dari baris `3x Es Teh`).
   - **Kontrol Porsi (`- / +`):** Peserta dapat menambah `share_count` atau menurunkan hingga `0` (batal klaim).
4. Perubahan tersinkronisasi live ke seluruh peserta lain melalui Supabase Realtime.
5. Jika masih ada item dengan 0 pengklaim, muncul **banner peringatan item belum diklaim** beserta jumlah item & estimasi nominalnya.

### Flow 4 — Multi-Bill & Auto Expense Mediator
1. Peserta lain menekan **"Tambah Struk"** di Room yang sama dan memilih dirinya sebagai pembayar (mis. struk kafe kedua atau parkir).
2. Navigasi struk (pill/tab per struk) muncul otomatis agar peserta bisa berpindah antar struk untuk mengklaim item di masing-masing struk.
3. Pada tab **Ringkasan / Settlement**, mode **Expense Mediator** aktif otomatis ketika terdapat `>= 2` struk dengan pembayar berbeda:
   - Menampilkan saldo bersih tiap peserta (`Total Bayar - Total Konsumsi`).
   - Menampilkan daftar instruksi transfer paling ringkas (*Debt Simplification*).

### Flow 5 — Settlement, Status "Sudah Bayar", & WhatsApp Share
1. Pengguna membuka tab **Ringkasan**.
2. Sistem menampilkan:
   - Peringatan jelas jika masih ada item yang belum diklaim pada salah satu struk.
   - Rincian tagihan per peserta (subtotal konsumsi, pajak, service, diskon, total).
   - Daftar instruksi transfer minimal (`[Pengirim] -> [Penerima]: Rp XX.XXX`), dilengkapi info rekening/e-wallet penerima + tombol salin nomor rekening jika tersedia.
   - Toggle **"Sudah Bayar"** pada tiap kartu transfer yang tersimpan di database dan tersinkronisasi *real-time*.
3. Pengguna menekan **"Salin untuk WhatsApp"** di sticky bottom bar -> teks ringkasan rapi (format monospaced/bold WhatsApp, rincian transfer, rekening tujuan, tautan Room, dan footer dari `BRAND_CONFIG`) tersalin ke clipboard dengan toast konfirmasi.

---

## 4. Functional Requirements & Acceptance Criteria (MVP)

### Fitur 1: Guest Room & Manajemen Peserta
- **AC-1.1:** Pengguna dapat membuat Room dengan judul (1–80 karakter) dan minimal 2 peserta tanpa autentikasi/login.
- **AC-1.2:** Setiap Room mendapat `slug` URL unik dengan entropi tinggi (minimal 10 karakter acak URL-safe) yang dapat langsung dibuka oleh siapa saja yang memiliki tautan.
- **AC-1.3:** Pengguna dapat menambahkan peserta baru dan memperbarui info pembayaran opsional (`payment_method` & `payment_account`, mis. Bank/E-Wallet + nomor) kapan saja dari dalam Room.
- **AC-1.4:** Mengunjungi `/room/[slug]` yang tidak ada menampilkan halaman `404` ramah dengan tombol membuat Room baru.

### Fitur 2: Input Struk (OCR Gemini + Manual Review)
- **AC-2.1:** Pengguna dapat memilih upload/foto struk (JPEG/PNG/WebP/HEIC, maks **4 MB** di validasi server agar aman di bawah limit 4.5 MB Vercel Serverless) atau langsung mengisi form manual tanpa foto.
- **AC-2.2:** `POST /api/ocr` mengembalikan JSON tervalidasi Zod berisi `items[]`, `subtotal`, `taxAmount`, `serviceCharge`, `discountAmount`, `roundingAdjustment`, `grandTotal`, `confidence`, dan `warnings[]`.
- **AC-2.3:** Hasil OCR **selalu** dibuka di Form Verifikasi yang dapat diedit manual (nama struk, pembayar, tambah/edit/hapus item, pajak, service, diskon, pembulatan) sebelum disimpan.
- **AC-2.4:** Jika `sum(items.totalPrice) !== subtotal` atau `computedGrandTotal !== grandTotal`, UI menampilkan peringatan mencolok beserta besaran selisih Rupiah.
- **AC-2.5:** Jika gambar bukan struk atau Gemini gagal/timeout, pengguna mendapat pesan ramah dalam Bahasa Indonesia serta akses 1 ketuk untuk coba ulang atau beralih ke Input Manual.
- **AC-2.6:** Seluruh nilai uang yang tersimpan di database adalah integer Rupiah (`>= 0`, kecuali `rounding_adjustment` yang boleh negatif/positif integer), dengan aturan cap `discount_amount <= subtotal + tax_amount + service_charge` sehingga `grand_total` tidak pernah negatif.
- **AC-2.7:** Saat mengedit struk yang sudah ada, item yang tidak dihapus pengguna tetap mempertahankan klaim (`item_claims`) peserta yang sudah ada.

### Fitur 3: Real-Time Item Claiming
- **AC-3.1:** Peserta dapat memilih/mengganti identitas aktif di Room; pilihan bertahan saat reload browser (`localStorage` per `slug`).
- **AC-3.2:** Mengetuk item memperbarui klaim secara instan (*Optimistic UI*) dan menampilkan avatar/inisial seluruh pengklaim beserta nilai porsi per orang.
- **AC-3.3:** Satu item dapat diklaim lebih dari 1 peserta (split merata `1:1` maupun berbobot `share_count >= 1`).
- **AC-3.4:** Perubahan klaim, penambahan/edit/hapus struk, peserta, dan status settlement muncul di perangkat peserta lain dalam `< 1 detik` (kondisi jaringan normal) via Supabase Realtime tanpa perlu refresh manual.
- **AC-3.5:** Jika ada `>= 1` item yang belum diklaim pada struk mana pun, banner peringatan tampil jelas di tampilan klaim dan tampilan settlement.

### Fitur 4: Multi-Bill & Expense Mediator
- **AC-4.1:** Siapa pun di Room dapat menambahkan lebih dari 1 struk dengan pembayar berbeda dari daftar peserta Room.
- **AC-4.2:** Setiap struk dihitung secara terpisah dengan pajak/service/diskon/pembulatan proporsional terhadap subtotal masing-masing struk menggunakan *Largest Remainder Method* (selisih Rp 0 terhadap Grand Total struk).
- **AC-4.3:** Untuk Room dengan 1 struk, instruksi transfer menampilkan pembayaran langsung ke pembayar struk; untuk Room dengan `>= 2` struk dan pembayar berbeda, algoritma *Debt Simplification* otomatis mengurangi jumlah transaksi seminimal mungkin (`<= N - 1`).

### Fitur 5: Settlement, Toggle "Sudah Bayar", & WhatsApp Share
- **AC-5.1:** Halaman Ringkasan menampilkan rincian lengkap per peserta (total konsumsi, total yang dibayar, saldo bersih) dan daftar kartu transfer minimal.
- **AC-5.2:** Setiap kartu transfer memiliki toggle **"Sudah Bayar"** yang persisten di database (`settlements`) dan tersinkronisasi live.
- **AC-5.3:** Jika nominal transfer berubah setelah sebelumnya ditandai "Sudah Bayar" (karena ada klaim/struk baru), sistem menandai statusnya sebagai **"Nominal Berubah"** agar tidak terjadi salah paham lunas.
- **AC-5.4:** Tombol **"Salin untuk WhatsApp"** menyalin teks ringkasan terformat rapi (judul Room, total keseluruhan, daftar transfer + info rekening/e-wallet, catatan item belum diklaim jika ada, link Room, dan footer dari `BRAND_CONFIG`).

---

## 5. Edge Cases Produk & UX

| Kategori | Skenario Edge Case | Perilaku yang Diharapkan |
| :--- | :--- | :--- |
| **Klaim Live** | Dua peserta mengetuk item yang sama bersamaan | Database menggunakan `UNIQUE (bill_item_id, participant_id)` dengan upsert idempoten; kedua klaim masuk dan item terbagi adil. |
| **Klaim Live** | Koneksi internet peserta putus sejenak | Menampilkan indikator status koneksi (*"Menyambung ulang..."*) dan melakukan resync state Room otomatis saat kembali online. |
| **Item Belum Diklaim** | Sebagian item belum diklaim saat melihat Ringkasan | Item masuk ke bucket `__UNCLAIMED__` agar pajak peserta lain tidak melambung; banner kuning memperingatkan nominal yang belum diklaim sebelum transfer dilakukan. |
| **OCR Struk** | Foto struk miring, kertas thermal pudar, atau promo bundle | Gemini menurunkan `confidence`, mengisi `warnings`, dan Form Review memudahkan koreksi angka secara langsung. |
| **OCR Struk** | Foto yang diunggah bukan struk | Server menolak dengan kode `NOT_A_RECEIPT` dan UI menawarkan foto ulang atau input manual. |
| **Data Peserta** | Peserta dihapus padahal ia pembayar struk atau sudah mengklaim item | Jika ia pembayar struk, blokir penghapusan dengan pesan jelas (*"Ubah pembayar struk terlebih dahulu"*); jika hanya punya klaim, tampilkan konfirmasi bahwa klaimnya ikut terhapus. |
| **Data Peserta** | Pembayar belum mengisi nomor rekening/e-wallet | Kartu transfer tetap tampil normal dengan CTA ringan *"Tambah info rekening"* tanpa memblokir settlement. |
| **Pembayaran** | Nama peserta mirip atau sama | Izinkan nama bebas, bedakan dengan warna avatar unik + inisial, dan beri peringatan ringan jika ada nama persis sama di satu Room. |
| **Nominal Ekstrem** | Diskon 100% / voucher melebihi subtotal (`grand_total = 0`) | `discount_amount` dibatasi (cap) maksimal sebesar `subtotal + tax_amount + service_charge` sehingga `grand_total = 0` tetap konsisten, semua peserta menunjukkan Rp 0, tidak ada transfer, dan tidak terjadi nilai negatif atau division by zero. |

---

## 6. Non-Functional Requirements

- **Mobile-First Usability:** Optimal di layar `360px–430px`, target sentuh minimal `44px`, seluruh angka menggunakan `tabular-nums`, sticky bottom action bar dalam *thumb-zone*.
- **Kecepatan & Efisiensi:** Initial load halaman Room di SSR `< 1.5s` pada 4G; feedback klaim item `< 100ms` via Optimistic UI.
- **Privasi & Keamanan Guest Mode:** Data rekening peserta dan foto struk tidak boleh bisa di-scrape secara massal lewat Supabase REST API publik (`anon` RLS deny-all; foto struk di Private Storage via Signed URL).
- **Kualitas Kode & Matematika:** 100% pure engine math teruji Vitest tanpa floating-point; TypeScript strict tanpa error.

---

## 7. Non-Goals (Eksplisit Ditunda ke Fase 2)

Fitur-fitur berikut **TIDAK BOLEH** dikerjakan pada fase MVP:
- Registrasi, login akun, OAuth, atau riwayat Room berbasis akun pengguna.
- Multi-mata uang (USD/JPY/SGD) dan konversi kurs otomatis (MVP khusus **IDR integer**).
- Ekspor struk/ringkasan ke format gambar PNG atau dokumen PDF.
- Rasio split persentase kustom (mis. 37.5% vs 62.5%) — MVP cukup split merata atau rasio integer berbasis `share_count`.
- Upload batch banyak struk dalam satu kali scan OCR.
- Integrasi payment gateway / QRIS dinamis otomatis / verifikasi mutasi bank otomatis.
