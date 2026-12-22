# Design System Overrides — Patungan+ (Approved Brand Identity: Neo-Classic Smart)

> Dokumen ini mencatat penyelarasan resmi terhadap `MASTER.md` agar 100% selaras dengan **Approved Brand Identity Direction · Opsi B (Neo-Classic Smart)**, kontras WCAG AA, dan prinsip bebas AI slop (`unslop`).

## Creative Direction & Brand Archetype

- **Brand Archetype:** *The Clever Companion* — Teman cerdas nongkrong (*"Santai & akrab, tapi presisi 100% soal angka"*).
- **Product:** Aplikasi web mobile-first satu tautan bagi grup nongkrong/liburan untuk memindai struk dengan AI OCR, mengklaim menu bersama secara live, dan merangkum transfer seminimal mungkin tanpa login.
- **World:** Kertas struk kasir hangat (`#FAF7F2`), tinta gelap tajam (`#1C1A17`), aksen Emerald presisi (`#047857`), dan atmosfer *"struk di meja kafe"* (*Rapi, Hangat, Jenaka, Pasti*) — memadukan wibawa patung neo-klasik dengan kultur tongkrongan modern.
- **Signature Detail:**
  1. Visual pun lockup `[Patung]an+` tanpa karakter pemisah di antara ikon dan teks.
  2. Motif gerigi struk (`.receipt-serrated`), stempel kuitansi (`.stamp-lunas`), angka Rupiah `Inter` `tabular-nums` (`.font-mono-num` dengan `Rp` lebih kecil/ringan via `<RupiahText />`), dan aksen struk `IBM Plex Mono` (`.font-receipt-mono`).

## Token Warna & Tipografi Resmi

| Token | Nilai Hex | Peran |
| :--- | :--- | :--- |
| `--primary` (Emerald Core) | `#047857` (hover `#065F46`) | Tombol aksi utama, status `Lunas`, chip overflow `+N`, saldo positif (kontras putih 5.5:1 WCAG AA) |
| `--emerald-bright` | `#10B981` | Aksen dekoratif latar gelap |
| `--primary-soft` / `--primary-tint` | `#D1FAE5` / `#ECFDF5` | Chip terpilih & latar ringkasan lunas |
| `--warning-accent` (Amber Warning) | `#F59E0B` / teks `#B45309` di `#FEF3C7` | Item belum ada yang pilih & catatan pembulatan transparan |
| `--background` (Kertas Hangat) | `#FAF7F2` | Surface dasar hangat |
| `--card` / `--surface-inset` | `#FFFFFF` / `#F2EEE6` | Permukaan kartu struk & input/baris inset |
| `--border` | `#E7E0D5` | Garis kartu & pemisah |
| `--foreground` / `--ink-secondary` / `--ink-muted` | `#1C1A17` / `#5F5A52` / `#71695F` | Teks utama/angka, teks sekunder, metadata (minimal 4.5:1 pada paper, card dan inset) |
| `--owe` / `--destructive` | `#DC2626` | Saldo negatif & aksi hapus |

- **Tipografi:** `Plus Jakarta Sans` (display/heading `700`/`800` `-0.02em` & body UI `400`/`500`/`600`), `Inter` (`tabular-nums` untuk nominal Rupiah), `IBM Plex Mono` (aksen hasil baca struk OCR & metadata).
- **Avatar Chips Non-Status:** 8 warna pastel non-hijau & non-oranye (Sky, Lilac, Rose, Fuchsia, Cyan, Indigo, Slate, Sand) agar tidak pernah tertukar dengan status `Lunas` atau `Belum ada yang pilih`.
- **Aset Visual Brand:**
  - `public/brand/logomark.png` — Ikon patung neo-klasik berkacamata (dipakai di `<BrandLogo />`).
  - `public/brand/app-icon.png` & `src/app/icon.png` — App icon & favicon Emerald Core.
  - `public/brand/empty-receipt-illustration.png` — Ilustrasi empty state scan struk & halaman 404.
