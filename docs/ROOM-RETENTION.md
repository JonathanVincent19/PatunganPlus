# Masa berlaku Room dan operasi lokal

## Pengembangan

Gunakan Docker dan Supabase CLI. Di Mac dengan profil Colima khusus proyek, jalankan dari root repository di shell yang sama.

```sh
colima start patungan --activate=false --memory 4 --disk 24 --cpu 2 --runtime docker
export DOCKER_HOST="unix://$HOME/.colima/patungan/docker.sock"
supabase start -x studio,postgres-meta,imgproxy,edge-runtime,vector,logflare,mailpit,supavisor
npm run dev
```

Untuk Docker biasa gunakan `supabase start` lalu `npm run dev`. Startup pertama menerapkan migrasi 0001–0005. Pada volume lama, periksa dan terapkan migrasi lokal yang masih tertunda sebelum mengaktifkan retensi.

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
- Foto yang terhubung ikut masa berlaku Room. Pembersihan foto yatim saat upload tetap berlaku.

## Rollout ke lingkungan bersama

1. Dengan otorisasi baca, jalankan `supabase/operations/room-baseline.sql`. Catat hasil agregat harian dan bandingkan dengan kuota provider. Verifikasi pemulihan database dan file Storage secara terpisah.
2. Setelah ada otorisasi rilis, terapkan migrasi 0004 di waktu sepi, lalu rilis aplikasi dan verifikasi aktivitas termasuk tab lama. Pembuatan indeks di dalam transaksi perlu waktu sesuai ukuran tabel. Periksa timeout dan ulangi migrasi jika transaksi dibatalkan.
3. Setelah migrasi 0005 diterapkan dan semua server memakai versi baru, jalankan `supabase/operations/start-retention.sql`. Ulangi per 500 Room hingga tidak ada `expires_at IS NULL` lagi. Baris yang sedang dikunci bisa terlewat sementara. Periksa tanggal di UI dan uji perpanjangan.
4. Di runner privat, pasang `RETENTION_SUPABASE_URL` dan `RETENTION_SERVICE_ROLE_KEY` sebagai environment untuk target yang disetujui. Jadwalkan `npm run rooms:cleanup -- --include-bills` secara berkala, misalnya tiap jam. Perintah ini hanya simulasi. Catat JSON dan alarm saat exit code bukan nol. `candidates` adalah jumlah semua kandidat dalam cakupan, sedangkan byte, file dan riwayat dihitung pada batch pertama maksimal 10 Room.
5. Tunggu masa tenggang dan persetujuan eksplisit penghapusan. Untuk mengaktifkan, runner memerlukan `RETENTION_ALLOW_DELETE_ORIGIN` yang sama persis dengan origin target dan flag `--apply`. Awali tanpa `--include-bills` agar hanya Room kosong diproses. Perluas setelah jumlah dan hasil cleanup sesuai. Batasi satu job aktif per target.
6. Hentikan jadwal dan cabut izin origin untuk menjeda batch berikutnya. Periksa `failed`, `skipped` dan `retries`. Jika Storage gagal, penanda `cleanup_started_at` tetap tersimpan. Perbaiki penyebabnya dan ulangi job dengan cakupan yang sama. Folder diperiksa kembali sebelum data relasional dihapus. Jangan membuka kembali Room yang sebagian fotonya sudah dihapus. Hentikan rollout jika terjadi kegagalan berulang pada batch tertua.

Jadwal, kredensial runner, aktivasi kebijakan dan izin penghapusan dikelola terpisah dari deploy aplikasi.
