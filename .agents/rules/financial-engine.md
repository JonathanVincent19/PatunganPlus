---
trigger: glob
globs: "src/lib/engine/**, src/lib/validators/**, src/lib/formatters/**, src/app/api/ocr/**, **/*.test.ts"
description: >-
  Aturan ketat kalkulasi finansial integer-only IDR, pembagian proporsional
  pajak/service/diskon/pembulatan, Largest Remainder Method bebas float,
  debt simplification, dan standar Vitest coverage.
---

# Financial Engine & Math Guardrails

## 1. Integer-Only Rupiah (Zero Float Policy)

- Seluruh nominal Rupiah (IDR) wajib direpresentasikan sebagai **integer** (`type Rupiah = number` dengan invariant `Number.isSafeInteger(value)`).
- **Dilarang keras** menggunakan operasi floating-point (`a / b`, `amount * 0.1`, `Math.round(amount * ratio)`) untuk membagi atau menghitung nominal uang.
- Gunakan `BigInt` untuk perkalian dan pembagian proporsional antara:
  - Kuosien: `q = (BigInt(absTotal) * BigInt(weight)) / BigInt(totalWeight)`
  - Sisa (remainder): `r = (BigInt(absTotal) * BigInt(weight)) % BigInt(totalWeight)`
  - Validasi hasil kembali dengan `Number.isSafeInteger` sebelum mengonversi ke `number`.
- Tolak input tidak valid sejak awal (*fail fast*): lempar error domain deskriptif bila ada angka bukan integer (`!Number.isSafeInteger(n)`), `NaN`, `Infinity`, harga item negatif, atau `shareCount <= 0`.

## 2. Largest Remainder Method (Zero-Discrepancy Rounding)

Setiap kali sebuah nominal integer `total` dibagi ke `N` penerima dengan bobot integer `w_i >= 0` (`sum(w_i) = W > 0`):

1. Jika `total === 0`, semua penerima mendapat `0`.
2. Simpan tanda `sign = total < 0 ? -1 : 1` dan hitung atas `absTotal = Math.abs(total)`.
3. Hitung `q_i` dan `r_i` menggunakan `BigInt` tanpa float.
4. Hitung sisa Rupiah yang belum terbagi: `leftover = absTotal - sum(q_i)` (dijamin `0 <= leftover < N`).
5. Urutkan kandidat secara deterministik:
   - Primer: `r_i` menurun (*descending*) — ekuivalen matematis dengan pecahan sisa `r_i / W` terbesar.
   - Tie-breaker 1: bobot `w_i` menurun (*descending*) — porsi terbesar menanggung Rp 1 sisa bila sisa identik.
   - Tie-breaker 2: `id` ascending (`localeCompare` kode UTF-16 standar / `<` `>`) — menjamin hasil 100% deterministik dan tidak bergantung urutan array input.
6. Tambahkan `+1` ke `leftover` kandidat teratas.
7. Terapkan kembali `sign` (`sign === -1 ? -share : share`, hindari `-0`).
8. **Invariant Wajib:** `sum(shares) === total` **selalu tepat 0 selisih (Rp 0)**.

## 3. Aturan Kalkulasi Per Struk (`calculateBillSplit`)

- **Sumber Kebenaran Baris Item:** Gunakan `item.totalPrice` (integer IDR) sebagai nilai baris yang dibagi, agar promo bundle (mis. `3x Dimsum = Rp 20.000`) tetap presisi tanpa pecahan unit price.
- **Split Multi-Klaim Item:** Jika suatu item diklaim beberapa peserta dengan `shareCount` (integer >= 1), bagi `item.totalPrice` menggunakan `allocateProportional` berdasarkan bobot `shareCount` masing-masing pengklaim.
- **Item Belum Diklaim (Virtual `__UNCLAIMED__` Bucket):**
  - Item tanpa klaim masuk ke bucket virtual `__UNCLAIMED__` dengan bobot sebesar `item.totalPrice`.
  - Pajak (`taxAmount`), service (`serviceCharge`), diskon (`discountAmount`), dan pembulatan POS (`roundingAdjustment`) dibagi proporsional terhadap bobot seluruh peserta **plus** bucket `__UNCLAIMED__` (bila > 0).
  - Dengan demikian, peserta yang sudah mengklaim melihat estimasi tagihan sebenarnya tanpa ketambahan pajak dari item yang belum diklaim siapa pun.
  - **Invariant Wajib:** `sum(participantBreakdowns.total) + unclaimedTotal === bill.grandTotal`.
- **Discount Cap & Relasi Grand Total:**
  - `discountAmount` wajib di-cap maksimal sebesar `subtotal + taxAmount + serviceCharge` (divalidasi di Zod, SQL constraint, dan engine).
  - `grandTotal = subtotal + taxAmount + serviceCharge - discountAmount + roundingAdjustment`, dengan `grandTotal >= 0` (promo/voucher 100% menghasilkan `grandTotal === 0` tanpa nilai negatif atau *division-by-zero*).

## 4. Aturan Expense Mediator & Debt Simplification (`simplifyDebts`)

- Hitung untuk tiap peserta di Room:
  - `totalPaid`: total `grandTotal` dari seluruh struk yang dibayar peserta tersebut.
  - `unclaimedByPayer`: total `unclaimedTotal` dari struk yang dibayar peserta tersebut.
  - `effectivePaid = totalPaid - unclaimedByPayer`.
  - `totalOwed`: total bagian tagihan peserta across seluruh struk.
  - `netBalance = effectivePaid - totalOwed` (positif = kreditur/penerima, negatif = debitur/pembayar).
- **Invariant Wajib Sebelum Simplifikasi:** `sum(netBalance) === 0`.
- **Algoritma Greedy:**
  - Pisahkan kreditur (`netBalance > 0`) dan debitur (`netBalance < 0`, simpan nilai absolut hutang).
  - Pada setiap iterasi, urutkan kreditur terbesar (tie-break `participantId` asc) dan debitur terbesar (tie-break `participantId` asc).
  - Transfer `amount = Math.min(creditor.remaining, debtor.remaining)`.
  - Catat transfer `{ fromParticipantId, toParticipantId, amount }`, kurangi kedua saldo, buang yang mencapai `0`, ulangi hingga habis.
- **Invariant Wajib Pasca Simplifikasi:**
  - Jumlah transfer `<= N - 1` (dengan `N` = peserta bersaldo non-nol).
  - Tidak ada transfer dengan `amount <= 0` dan tidak ada self-transfer (`from === to`).
  - Menerapkan seluruh transfer membuat saldo bersih setiap peserta tepat `0`.

## 5. Kewajiban Vitest & Coverage

- Seluruh kode di `src/lib/engine/` wajib memiliki unit test Vitest di `src/lib/engine/__tests__/`.
- Target minimum: **100% passing tests** dan **>= 95% line/branch coverage** (target 100% untuk fungsi inti alokasi & settlement).
- Setiap bug matematika yang ditemukan di masa depan wajib dimulai dengan menambah regression test yang gagal terlebih dahulu sebelum memperbaiki implementasi.
