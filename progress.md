# Serah terima Patungan+

Diperbarui 22 Desember 2026. Baca bersama [AGENTS.md](AGENTS.md). Awali sesi dengan `git status -sb` dan `git log -1 --oneline`. Cocokkan status lokal, remote dan deployment bila relevan. Tanggal dan jumlah tes di bawah adalah catatan saat pekerjaan dilakukan.

## Produksi terakhir yang dikonfirmasi

- Versi aplikasi terbaru yang terkonfirmasi adalah `efcb61a` di `main`, [deployment Vercel sukses](https://vercel.com/jonathan-vincents-projects/patungan-plus/7yMeEN8QbB9nM3UU9eDLc9Ciiq9A). Migrasi 0009 sudah diterapkan ke produksi dan backup schema/data sebelum migrasi berhasil. Beberapa migrasi diterapkan manual, sehingga ledger Supabase dapat berbeda dari skema aktual.
- Room tamu via link, identitas Host di browser, klaim realtime, transfer dan WhatsApp. Room baru tanpa struk memiliki masa 24 jam. Setelah pernah ada struk, retensi mengikuti aktivitas 30 hari. Pengingat mendekati tenggat. Lihat [retensi](docs/ROOM-RETENTION.md) dan migrasi 0004–0006.
- Pemisahan item, peringatan saat mengubah pembayaran lunas, OCR Indonesia 1–4 foto, pajak inklusif, paket, promo, biaya bersama, voucher, DP dan penggabungan peserta. Rujuk `src/lib/ocr/`, `src/lib/engine/`, `src/components/bill/` serta migrasi 0007–0008. Contoh McD Pasir Koja berjumlah Rp177.000 termasuk pajak Rp16.147. Struk promo yang pernah ditolak berbeda dan tidak tersedia.
- Belum ada akun pengguna umum dan multi-mata uang. Fokus saat ini IDR. Jangan menganggap teaser video sebagai bukti fitur sudah tersedia.

## Fitur masukan dan admin yang sudah dirilis

- Pengguna menyetujui Masukan di kanan atas, akses Buka room tetap di bawah tombol utama, laporan dari Room dan OCR, serta kotak masukan privat mobile-first. Login pemilik memakai kode email tanpa Google. Telegram untuk pemberitahuan. Tidak ada popup rating.
- Lihat `src/components/feedback/`, `src/app/admin/`, `src/actions/admin-*.ts`, `src/lib/feedback/`, `src/app/api/feedback/`, `src/app/api/cron/feedback/`, `vercel.json` dan migrasi 0009. Gambar dipilih secara manual, diproses ulang dan dibatasi 1 MiB. Retensi gambar 30 hari dan laporan 180 hari. Dashboard mendukung filter, status, prioritas, catatan, duplikat dan hapus spam. Monitoring menyeluruh belum dijadwalkan.
- Notifikasi Telegram diperluas dengan referensi laporan, jenis, kategori, asal laporan, perangkat umum, kode kendala, versi web, indikator lampiran, waktu WIB dan status awal. Teks bebas, kontak, dan gambar tetap tersimpan privat. [Panduan aktivasi](docs/FEEDBACK.md) menjelaskan akun, template kode, SMTP, variabel server, bot dan cron. Jangan mengambil rahasia dari berkas lokal atau chat.

## Pemeriksaan dan kelanjutan

- 23 Desember 2026: perbaikan audit aksesibilitas homepage. Logo memiliki role img dengan accessible name, token teks metadata digelapkan ke #71695F (kontras minimal 4,5:1 pada tiga permukaan utama). Axe-core Chrome melaporkan 32 pemeriksaan lulus dan 0 pelanggaran masing-masing pada lebar 390 dan 1280 px. Typecheck, lint, 206 tes dan build terisolasi lulus. Audit PageSpeed produksi perlu dijalankan ulang setelah rilis.

- `npm run typecheck`, `npm run lint`, `npm run test -- --maxWorkers=2` (206 tes) dan build terisolasi lulus pada commit rilis. Uji Chrome lokal versi sebelumnya lulus memakai Supabase khusus pengujian, akun serta gambar sintetis. Migrasi 0001–0009, kirim laporan, cek akses lampiran, login dengan OTP uji, filter, ubah status, logout, pembersihan 30/180 hari dan pemeriksaan 39 berkas JavaScript klien terhadap nilai server uji. Simulasi error OCR menjaga panel asal saat Escape dan tidak menyertakan foto atau slug otomatis. Server lokal, Supabase uji dan Colima sudah dihentikan.
- `npm run dev:feedback` atau `npm run dev:feedback -- --telegram` menyediakan tes di 127.0.0.1 port 3168. Mailpit di port 55424. Gunakan [petunjuk tes di Mac](docs/FEEDBACK.md). Login dengan OTP lokal, kirim laporan, muat ulang kotak masuk dan logout lulus di Chrome. Volume pengguna terpisah dari uji otomatis. Launcher biasa `npm run dev` tetap tanpa Telegram.
- Pemeriksaan produksi 22 Desember 2026: Vercel dan GitHub status sukses. RLS, hak akses tabel, RPC dan bucket privat terverifikasi. Homepage, demo, admin HTTP 200, slug Room fiktif HTTP 404, lampiran tanpa sesi HTTP 404, cron tanpa secret HTTP 401. Satu laporan sintetis dikirim melalui endpoint publik (HTTP 201), record terkonfirmasi di database. Pemilik mengonfirmasi notifikasi Telegram diterima dan login OTP melalui email asli berhasil. Cron terjadwal pertama masih perlu dipantau, pembersihan telah diuji pada data lokal. Bukti pengiriman foto produksi dan perangkat fisik belum diuji. Laporan sintetis [UJI RILIS] dapat dihapus pemilik dari dashboard.
- Pengguna mengonfirmasi penyimpanan variabel Telegram, email admin, User UID, FEEDBACK_RATE_SECRET dan CRON_SECRET untuk Production, serta pembuatan/pemilihan akun admin di Supabase Auth. Resend menunjukkan auth.patung-an.my.id Verified. Pengguna mengonfirmasi SMTP dan template OTP telah disiapkan. Nilai rahasia tidak diperiksa atau dicatat. Uji pengiriman nyata dilakukan pada tahap rilis.
- [video.md](video.md) memuat standar minimum dari `marketing/video-gpt/`. Master acuan adalah Kedai VO-03 dan Bapak Tung Struk v2. Aset marketing ada secara lokal dan dapat hilang dari clone baru. Tidak ada video baru yang diminta pada tahap ini.

## Cara memperbarui catatan

Setelah satu tahap selesai, perbarui bagian terkait dengan keputusan pengguna, berkas penting, perintah dan hasil tes, batas verifikasi, status rilis dan tindakan selanjutnya. Pindahkan pekerjaan ke produksi hanya setelah ada bukti deployment. Hapus informasi sementara yang sudah usang. Jangan simpan alamat pribadi, tautan Room, OTP, foto atau kunci di sini.
