# Masa berlaku Room dan operasi lokal

## Pengembangan

Gunakan Docker dan Supabase CLI. Di Mac dengan profil Colima khusus proyek, jalankan dari root repository di shell yang sama.

```sh
colima start patungan --activate=false --memory 4 --disk 24 --cpu 2 --runtime docker
export DOCKER_HOST="unix://$HOME/.colima/patungan/docker.sock"
supabase start -x studio,postgres-meta,imgproxy,edge-runtime,vector,logflare,mailpit,supavisor
npm run dev
```

Untuk Docker biasa gunakan `supabase start` lalu `npm run dev`. Startup pertama menerapkan migrasi 0001–0006. Pada volume lama, periksa dan terapkan migrasi lokal yang masih tertunda sebelum mengaktifkan retensi.

`npm run dev` mengambil URL dan kunci melalui CLI untuk proyek lokal. Alamat yang diterima hanya `http://127.0.0.1:54321`. Profil Colima patungan diprioritaskan jika socket tersedia. Untuk OCR, berikan `LOCAL_GEMINI_API_KEY` pengembangan melalui environment shell. Tanpa kunci ini gunakan input manual. Hindari membagikan output `supabase status` atau kunci lokal.

Perintah langsung seperti `next dev`, build dan server produksi menggunakan environment Next.js masing-masing. Hentikan dev server lama sebelum berpindah. Di Vercel, konfigurasi Preview harus menunjuk ke project staging terpisah sebelum uji tulis.

Untuk aktivasi di Docker lokal dan simulasi berikutnya gunakan perintah ini.

```sh
docker exec -i supabase_db_patungan-local psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres < supabase/operations/start-retention.sql
npm run rooms:cleanup -- --local --include-bills
```

Flag `--local` memakai Supabase lokal. Untuk menghentikan layanan lokal jalankan `supabase stop` pada Docker host yang sama, lalu `colima stop patungan` bila memakai profil di atas.

## Kebijakan

- Sebelum aktivasi, deadline kosong. Aktivitas dicatat sejak migrasi 0004.
- Room yang sudah ada pada saat aktivasi mendapat minimal 30 hari sejak diproses. Riwayat struk yang sudah dihapus sebelum migrasi tidak tersedia. Saat aktivasi, struk yang masih ada ikut menentukan riwayat.
- Room baru mendapat 24 jam sejak aktivitas terakhir. Setelah pernah ada struk, periode menjadi 30 hari, termasuk setelah struk terakhir dihapus.
- Perubahan peserta, struk, item, klaim, pembayaran dan tombol Perpanjang Room memperbarui masa berlaku. Membuka halaman dan sinkronisasi bersifat pasif. Upload mendapat perlindungan satu jam untuk menyelesaikan penyimpanan.
- Waktu di UI menggunakan WIB. Setelah tenggat, Room masih dapat diperpanjang sampai proses cleanup menandai Room. Setelah ditandai, Room tertutup untuk aktivitas baru termasuk saat menunggu retry.
- Jika Room dengan kebijakan awal 24 jam dihapus sistem tanpa pernah memiliki struk, tautannya menampilkan alasan dan tombol Buat room baru selama 30 hari. Worker menyimpan hash slug dan waktu penghapusan saja, lalu membersihkan penanda yang lewat 30 hari.
- Kartu perpanjangan muncul mulai 6 jam sebelum tenggat jika Room belum pernah memiliki struk, dan mulai 24 jam sebelum tenggat jika pernah memiliki struk. Setelah perpanjangan berhasil, kartu hilang sampai jendela peringatan berikutnya.
- Foto yang terhubung ikut masa berlaku Room. Pembersihan foto yatim saat upload tetap berlaku.

## Operasi produksi

- Terapkan migrasi sesuai urutan. Gunakan `room-baseline.sql` untuk statistik kapasitas dan `start-retention.sql` hanya untuk aktivasi awal. Script aktivasi memproses maksimal 500 Room tanpa tenggat per eksekusi.
- Supabase Cron menjalankan `patungan-room-cleanup` setiap hari pukul 03.15 WIB. SQL jadwal ada di `supabase/operations/schedule-room-cleanup.sql`. Edge Function `room-cleanup` memproses maksimal 10 Room kedaluwarsa per panggilan, mencakup kebijakan 24 jam dan 30 hari.
- Worker CLI dan Edge Function memakai implementasi yang sama. Worker CLI default hanya menyimulasikan Room kebijakan 24 jam yang belum punya struk. Flag `--include-bills` menyertakan kebijakan 30 hari. CLI membutuhkan `RETENTION_SUPABASE_URL` dan `RETENTION_SERVICE_ROLE_KEY` untuk target jarak jauh. Penghapusan manual juga membutuhkan `--apply` dan `RETENTION_ALLOW_DELETE_ORIGIN` yang cocok dengan origin target.
- Job menggunakan secret khusus dari Supabase Vault dengan nama `patungan_room_cleanup_secret`. Nilai yang sama dipasang sebagai `ROOM_CLEANUP_SECRET` di environment Edge Function. Isi secret tidak masuk SQL jadwal, log, atau repository. Panggilan tanpa secret yang tepat mendapat HTTP 401.
- Cek hasil worker di Logs Edge Function. `cron.job_run_details` mencatat status pengiriman job, sedangkan respons HTTP dan log fungsi menunjukkan apakah pembersihan berhasil. Jika Storage gagal, `cleanup_started_at` tetap tersimpan dan percobaan berikutnya akan melanjutkan. Folder diperiksa kembali sebelum data relasional dihapus.
- Untuk jeda penghapusan, nonaktifkan atau batalkan jadwal `patungan-room-cleanup`. Ini menghentikan batch berikutnya. Kemampuan memulihkan backup database dan file Storage perlu diverifikasi secara terpisah.
- Job `patungan-room-cleanup-preview` menghitung kandidat kebijakan 24 jam setiap jam dan menyimpan angka agregat selama 14 hari di `public.room_cleanup_previews`. Job simulasi tidak menjalankan worker.
