---
name: financial-math-tdd
description: >-
  Panduan step-by-step Test-Driven Development (TDD) untuk membangun, mengubah,
  dan memverifikasi pure financial engine di src/lib/engine/ (integer-only IDR,
  Largest Remainder Method, pembagian proporsional pajak/service/diskon,
  virtual unclaimed bucket, dan greedy debt simplification) menggunakan Vitest.
  Aktifkan skill ini setiap kali menulis atau mengaudit logika matematika uang.
---

# Financial Math TDD Workflow (`src/lib/engine/`)

Gunakan skill ini saat mengerjakan Tahap 1 atau setiap kali melakukan perubahan pada kalkulasi tagihan, pembulatan Rupiah, atau penyederhanaan utang (*debt simplification*).

---

## 1. Struktur Modul Target (`src/lib/engine/`)

Seluruh file di folder ini wajib **100% pure TypeScript** (tanpa import React, Next.js, Supabase, atau I/O):

```text
src/lib/engine/
├── types.ts                  # Type aliases (Rupiah) & input/output interfaces
├── errors.ts                 # FinancialEngineError (domain error validasi)
├── allocate.ts               # allocateProportional() — Largest Remainder (BigInt)
├── bill-split.ts             # calculateBillSplit() — per struk + bucket __UNCLAIMED__
├── settlement.ts             # calculateRoomBalances() & simplifyDebts()
├── whatsapp.ts               # formatWhatsAppSummary() — memakai BRAND_CONFIG
├── index.ts                  # Public barrel export
└── __tests__/
    ├── allocate.test.ts
    ├── bill-split.test.ts
    ├── settlement.test.ts
    └── whatsapp.test.ts
```

---

## 2. Siklus Kerja TDD (Red -> Green -> Refactor)

Ikuti urutan ini secara ketat — **jangan menulis implementasi sebelum test gagal dibuat**:

### Langkah 1: Definisikan Kontrak Tipe & Error (`types.ts`, `errors.ts`)
1. Definisikan `export type Rupiah = number;` dan helper guard:
   - `assertSafeInteger(value, fieldName)`
   - `assertNonNegativeInteger(value, fieldName)`
   - `assertPositiveInteger(value, fieldName)`
2. Definisikan seluruh interface input/output sesuai spesifikasi di `docs/ARCHITECTURE.md` Bagian 5.

### Langkah 2: RED — Tulis Test Gagal untuk `allocateProportional`
1. Buat `src/lib/engine/__tests__/allocate.test.ts` yang mencakup pembagian positif, negatif (diskon/pembulatan negatif), nol, bobot nol, angka besar, determinisme urutan array, dan input ilegal (float/NaN/negatif).
2. Jalankan `npx vitest run src/lib/engine/__tests__/allocate.test.ts` dan pastikan test gagal karena fungsi belum diimplementasikan.

### Langkah 3: GREEN — Implementasikan `allocateProportional` (Zero-Float)
Implementasikan algoritma **Largest Remainder Method** murni integer:
1. Validasi `total` (safe integer) dan setiap entry `{ id, weight }` (`weight` safe integer `>= 0`, `id` unik).
2. Jika `entries.length === 0`: lempar error bila `total !== 0`, kembalikan `{}` bila `total === 0`.
3. Hitung `totalWeight = sum(BigInt(e.weight))`. Jika `totalWeight === 0n`:
   - Jika `total === 0`, kembalikan `0` untuk semua `id`.
   - Jika `total !== 0`, lempar `FinancialEngineError("Total weight cannot be zero for non-zero allocation")`.
4. Simpan `isNegative = total < 0`, gunakan `absTotal = BigInt(Math.abs(total))`.
5. Untuk setiap entry:
   - `numerator = absTotal * BigInt(e.weight)`
   - `quotient = numerator / totalWeight`
   - `remainder = numerator % totalWeight`
6. `leftover = absTotal - sum(quotient)` (dijamin `0n <= leftover < BigInt(entries.length)`).
7. Urutkan indeks secara deterministik:
   - `remainder` menurun (`b.remainder > a.remainder ? 1 : -1`)
   - Tie-break 1: `weight` menurun (`b.weight - a.weight`)
   - Tie-break 2: `id` menaik (`a.id < b.id ? -1 : a.id > b.id ? 1 : 0`)
8. Tambahkan `1n` ke `quotient` untuk `Number(leftover)` kandidat teratas.
9. Konversi ke `number` dengan pengecekan `Number.isSafeInteger`; terapkan tanda minus jika `isNegative` dan normalisasi `-0` menjadi `0`.
10. Jalankan test hingga **100% hijau**.

### Langkah 4: RED -> GREEN untuk `calculateBillSplit`
1. Tulis `src/lib/engine/__tests__/bill-split.test.ts` yang memverifikasi:
   - Split item dengan multi-klaim `shareCount`.
   - Bucket virtual `__UNCLAIMED__` ketika ada item belum diklaim.
   - Alokasi proporsional untuk `taxAmount`, `serviceCharge`, `-discountAmount`, dan `roundingAdjustment`.
   - Invariant `sum(participants.total) + unclaimedTotal === bill.grandTotal`.
   - Penanganan khusus saat `subtotal === 0` (mis. semua item gratis Rp 0) dan `grandTotal === 0` (voucher 100%).
2. Implementasikan `calculateBillSplit()` di `src/lib/engine/bill-split.ts`:
   - Validasi `discountAmount <= subtotal + taxAmount + serviceCharge`, `grandTotal === subtotal + taxAmount + serviceCharge - discountAmount + roundingAdjustment`, dan `grandTotal >= 0`.
   - Untuk tiap item:
     - Jika `claims.length === 0`: tambahkan `item.totalPrice` ke `unclaimedSubtotal` dan catat `item.id` ke `unclaimedItemIds`.
     - Jika `claims.length > 0`: panggil `allocateProportional(item.totalPrice, claims.map(c => ({ id: c.participantId, weight: c.shareCount })))`.
   - Susun daftar bobot proporsional dari subtotal per peserta + bucket `__UNCLAIMED__` (jika `unclaimedSubtotal > 0`).
   - Alokasikan `taxAmount`, `serviceCharge`, `discountAmount` (sebagai nilai positif lalu dikurangkan, atau negatif), dan `roundingAdjustment` menggunakan `allocateProportional`.
   - Catatan khusus diskon besar / item gratis: bila `sum(weights) === 0` dan `grandTotal === 0`, seluruh alokasi komponen = `0`.
3. Jalankan test hingga **100% hijau**.

### Langkah 5: RED -> GREEN untuk `calculateRoomBalances` & `simplifyDebts`
1. Tulis `src/lib/engine/__tests__/settlement.test.ts` untuk single-bill, multi-bill, circular debt, offset 2 arah, sponsor non-makan, partially claimed room, dan 5+ peserta kompleks.
2. Implementasikan `calculateRoomBalances()` dan `simplifyDebts()` di `src/lib/engine/settlement.ts`:
   - Jalankan `calculateBillSplit()` untuk setiap bill di Room.
   - Akumulasi per peserta: `totalPaid`, `unclaimedByPayer`, `effectivePaid = totalPaid - unclaimedByPayer`, `totalOwed`, `netBalance = effectivePaid - totalOwed`.
   - Verifikasi invariant internal: `sum(netBalance) === 0`.
   - Jalankan algoritma greedy:
     - Loop selama masih ada kreditur (`> 0`) dan debitur (`> 0`):
       - Pilih kreditur terbesar (tie-break `participantId` asc) dan debitur terbesar (tie-break `participantId` asc).
       - `transferAmount = Math.min(creditor.remaining, debtor.remaining)`.
       - Push `{ fromParticipantId: debtor.id, toParticipantId: creditor.id, amount: transferAmount }`.
       - Kurangi saldo keduanya dan buang yang mencapai `0`.
3. Jalankan test hingga **100% hijau**.

### Langkah 6: REFACTOR & VERIFIKASI COVERAGE
1. Refactor duplikasi tanpa mengubah perilaku.
2. Jalankan seluruh suite + laporan coverage:
   ```bash
   npx vitest run --coverage src/lib/engine
   ```
3. Pastikan **0 gagal**, **0 skip**, dan **coverage >= 95%** (target 100% untuk `allocate.ts`, `bill-split.ts`, `settlement.ts`).

---

## 3. Daftar 20 Edge Cases Wajib Uji (Minimum 15)

Setiap skenario di bawah ini **wajib** memiliki test case eksplisit di `src/lib/engine/__tests__/`:

| # | Skenario Edge Case | Ekspektasi & Invariant Wajib |
| :-: | :--- | :--- |
| 1 | **Single bill, single participant** | 100% subtotal + pajak + service dibebankan ke 1 peserta; 0 transfer bila ia pembayarnya. |
| 2 | **Split Rp 10.000 dibagi 3 sama rata** | Hasil `[3334, 3333, 3333]` (deterministik berdasar ID); total persis `10000` (selisih Rp 0). |
| 3 | **Split Rp 100.000 dibagi 7 sama rata** | Hasil 4 orang `14286` dan 3 orang `14285`; total persis `100000`. |
| 4 | **Split item berbobot (`shareCount`)** | Item Rp 100.000 diklaim A (`shareCount: 2`) dan B (`shareCount: 1`) -> A `66667`, B `33333`. |
| 5 | **Item bundle promo (harga tidak habis dibagi qty)** | `qty: 3, totalPrice: 20000` diklaim 3 orang -> engine memakai `totalPrice` (`6667, 6667, 6666`), bukan `unitPrice * qty`. |
| 6 | **Pajak PB1 (10%) + Service Charge (5%) proporsional** | Konsumsi tak seimbang (mis. 70/30 atau 33/33/34) -> jumlah akhir seluruh peserta === `grandTotal`. |
| 7 | **Pajak majemuk restoran ID (PB1 atas subtotal + service)** | Nilai integer `taxAmount` dan `serviceCharge` dari struk tetap terdistribusi dengan selisih Rp 0. |
| 8 | **Diskon nominal proporsional** | `discountAmount: 25000` mengurangi tagihan proporsional; tidak menghasilkan `-0` atau selisih Rp 1. |
| 9 | **Kombinasi pajak + service + diskon + pembulatan POS (`-3` / `+4`)** | `roundingAdjustment` negatif maupun positif terdistribusi utuh; `sum === grandTotal`. |
| 10 | **Diskon 100% / voucher penuh atau melebihi subtotal (`grandTotal === 0`)** | `discountAmount` di-cap maks `subtotal + taxAmount + serviceCharge` (nilai melebihi batas ditolak di engine dengan `FinancialEngineError`); saat `grandTotal === 0`, semua peserta memiliki `total === 0`, tidak error pembagian nol, 0 transfer. |
| 11 | **Item gratis Rp 0 (complimentary)** | Item `totalPrice: 0` yang diklaim peserta tidak menyebabkan `NaN` atau division by zero. |
| 12 | **Peserta pasif (klaim 0 item)** | Hadir di room tapi tidak makan -> `totalOwed === 0`, tidak kena alokasi pajak/service/diskon. |
| 13 | **Pembayar yang tidak ikut makan (sponsor/penalang murni)** | `totalPaid = 200000`, `totalOwed = 0`, `netBalance = +200000`; seluruh peserta lain transfer ke dia. |
| 14 | **Struk diklaim sebagian (*partially claimed*)** | Bucket `__UNCLAIMED__` menyerap pajak/service/diskon proporsional; `sum(participants) + unclaimedTotal === grandTotal`; `isFullyClaimed === false`. |
| 15 | **Struk belum diklaim sama sekali (0 klaim)** | Tidak crash / `NaN`; `unclaimedTotal === grandTotal`; semua peserta `total === 0`; 0 transfer. |
| 16 | **Circular debt cancellation (A->B->C->A)** | 3 struk dengan total sama dan pembayar bergiliran -> `transfers` kosong (`[]`), 0 transaksi. |
| 17 | **Two-way offset (A dan B saling talang)** | A bayar Rp 100.000 (split A,B) + B bayar Rp 60.000 (split A,B) -> hanya 1 transfer: B ke A Rp 20.000. |
| 18 | **Multi-bill kompleks 5 peserta, 3 pembayar** | Jumlah transfer `<= 4` (`N - 1`), semua `amount > 0`, tidak ada self-transfer, saldo akhir seluruh peserta tepat `0`. |
| 19 | **Nominal besar IDR (uji anti-overflow BigInt)** | Struk Rp 50.000.000 dibagi 20 peserta dengan bobot acak -> tidak kehilangan presisi; selisih Rp 0. |
| 20 | **Determinisme & validasi guard input ilegal** | Mengacak urutan array peserta/item/klaim menghasilkan angka identik; input float (`1000.5`), negatif, `NaN`, `Infinity`, atau `shareCount: 0` melempar `FinancialEngineError`. |

---

## 4. Checklist Verifikasi Sebelum Selesai

- [ ] Tidak ada operasi pembagian floating-point (`/`) terhadap tipe `number` untuk uang di seluruh `src/lib/engine/`.
- [ ] Seluruh 20 edge cases di atas ada di file test dan lulus (`npx vitest run`).
- [ ] Laporan coverage `src/lib/engine/` memenuhi >= 95% (target 100%).
- [ ] `npm run typecheck` lolos tanpa error TypeScript strict.
