# Standar produksi animasi Patungan+

Baca panduan ini sebelum menulis konsep, merancang adegan atau merender video. **Kualitas karya di `marketing/video-gpt/` adalah standar minimum.** Eksplorasi bebas pada teknik, durasi, gaya gambar, tokoh, setting, humor, ritme dan cara bercerita. Pertahankan keterbacaan, kedalaman, ekspresi, kesinambungan cerita dan ketelitian audio setidaknya setara dengan contoh terbaik.

## Acuan yang harus dilihat

| Acuan lokal | Yang diperiksa |
| --- | --- |
| `marketing/video-gpt/Kedai-VO-03.mp4` dan `Preview-Kedai.jpg` | Reaksi Dito dan Naya, kilas balik “Semenit tadi…”, gerak kamera dari meja ke ponsel, UI asli dan penutup yang kembali ke pembuka |
| `marketing/video-gpt/kedai/` | `film.js` mengatur kamera dan waktu. Pelajari `cast.js`, `terrace.js`, `studio.js`, `inserts.js`, `ui.jsx`, `capture.mjs`, dan `mix.mjs` untuk akting, set, UI dan potongan VO |
| `marketing/video-gpt/bapak-tung-struk/render/Bapak-Tung-Struk-v2.mp4` dan `previews/Storyboard-v2.jpg` di proyek itu | Bapak Tung memandu fakta lewat aksi. Kamera berpindah skala, analogi reseptor muncul di tengah, lalu kembali ke meja. Periksa sinkronisasi VO tambahan dan ambang loop |
| `marketing/video-gpt/bapak-tung-struk/README.md` | Alur render v1/v2, sumber fakta, struktur adegan dan dependensi lokal |

Pada mesin pengembangan awal, `marketing/` dikecualikan melalui `.git/info/exclude`. Clone lain mungkin tidak membawanya. Periksa ketersediaan master, sumber, audio dan alat. Bila tidak ada, minta salinan atau akses yang diperlukan untuk mencocokkan detail. Sebutkan jika perbandingan visual langsung belum dilakukan. Jangan menambahkan berkas media ke Git tanpa arahan.

## Cara bekerja

1. **Cerita.** Tetapkan satu keresahan yang dikenali penonton Indonesia. Buka dengan aksi atau dialog yang menimbulkan pertanyaan, tunjukkan konsekuensi, beri momen penemuan dan penutup yang menjawab pembuka. Produk masuk saat fungsinya dibutuhkan. Gunakan bahasa Indonesia lisan yang enak diucapkan. Jaga naskah yang sudah disetujui.
2. **Storyboard berbasis waktu.** Catat durasi tiap beat, VO, ekspresi, posisi tokoh dan properti, framing, fokus, gerak kamera, transisi, audio, teks layar dan UI. Ukur dari WAV final, pertahankan jeda komedi dan konsonan. VO tambahan boleh disisipkan pada jeda atau dengan menggeser timeline. Simpan audio asli dan versi lama.
3. **Gerak dan ruang.** Pada animasi 2.5D, buat foreground, panggung aksi dan latar dengan kedalaman nyata. Gunakan parallax, bayangan kontak, arah cahaya yang konsisten, perubahan fokus, dolly, orbit, tilt atau hold sesuai perhatian penonton. Jaga pijakan, genggaman, perspektif, interaksi objek dan arah tatapan. Periksa kedipan, napas, pose, reaksi lawan bicara dan sinkron bibir. Hindari rangkaian slide yang hanya diberi zoom.
4. **Identitas.** Acuan kedai memakai warna hangat jenuh, outline tegas, cel-shading beberapa tingkat dan tokoh orisinal. Gaya lain boleh digunakan untuk memperkuat ide. Gunakan logo asli di `public/brand/`, data fiktif, UI dari komponen atau tangkapan lokal terbaru, nominal IDR dan urutan interaksi yang benar. Pastikan alamat situs dan status fitur sesuai kondisi saat produksi. Teaser Phase 2 harus sesuai brief terbaru.
5. **Audio dan teks.** Dahulukan kejernihan dialog, turunkan musik di bawah VO, selaraskan efek dengan aksi. Cek tanpa suara. Subtitle kontras, singkat dan berada di area aman dari kontrol Reels/TikTok, wajah, harga dan tombol penting. Bila teks menyatu di video, berikan SRT terpisah tanpa membakarnya dua kali.
6. **Loop.** Untuk video pendek, rencanakan sambungan akhir–awal sejak storyboard. Cocokkan arah kamera, posisi objek, dialog, musik dan ambience. Tonton minimal dua putaran. Jika brief menuntut ending tuntas, pertahankan ending tersebut.
7. **Fakta dan izin.** Verifikasi klaim edukasi pada sumber tepercaya, simpan tautan untuk caption. Bedakan ilustrasi dan temuan ilmiah. Hindari membuat klaim manfaat kesehatan produk. Gunakan aset yang diizinkan dan hilangkan data pribadi.

## Berkas dan pemeriksaan akhir

- Gunakan subfolder baru per proyek di `marketing/video-gpt/`, misalnya `<slug>/voice/`, `audio/`, `characters/`, `environments/`, `props/`, `scenes/`, `previews/`, `render/`, skrip dan README. Sesuaikan jika memakai Blender atau alat lain. Pisahkan dari build aplikasi. Dokumentasikan dependensi dan perintah yang benar-benar dipakai.
- Renderer Kedai memakai Chrome lokal, Playwright Core dan FFmpeg dari `marketing/video`, serta esbuild/Three.js dari proyek video Gemini. Dari root, `node marketing/video-gpt/kedai/render.mjs 4.78` untuk sampel dan `node marketing/video-gpt/kedai/render.mjs --film` untuk master. Untuk Bapak Tung v2 jalankan `node render.mjs --v2 --film` lalu `node deliver.mjs --v2` dari folder proyek itu. Perintah master menargetkan berkas lama. Ubah tujuan atau versi sebelum render baru.
- Standar vertikal 9:16, 1080 × 1920, 30 fps, MP4 H.264/AAC atau lebih baik sesuai platform. Periksa frame pembuka, tengah, akhir, setiap cut dan titik VO revisi. Tonton ekspor penuh pada ukuran ponsel dengan dan tanpa suara. Cek clipping, frame hitam, pose menembus objek, teks terpotong, logo, angka, sinkron bibir dan loop.
- Serahkan master, preview ringan, storyboard dari frame aktual, sumber yang dapat dirender ulang, serta subtitle dan caption bila relevan. Catat perubahan, durasi aktual, keterbatasan uji dan jalur berkas. Hentikan proses render atau preview yang tidak dipakai.
