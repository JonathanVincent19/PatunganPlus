---
name: gemini-receipt-ocr
description: >-
  Panduan membangun dan memelihara endpoint POST /api/ocr berbasis Google Gemini
  API (@google/genai) dengan Structured JSON Output, validasi Zod, penanganan
  format struk Indonesia (titik ribuan, PB1, service charge, diskon, pembulatan,
  foto buram/miring), serta verifikasi selisih subtotal dan grand total sebelum
  masuk ke Form Review manual. Aktifkan skill ini saat mengerjakan fitur OCR struk.
---

# Gemini Receipt OCR Pipeline (`POST /api/ocr`)

Gunakan skill ini saat membangun Tahap 3 atau setiap kali memodifikasi ekstraksi struk, skema Zod OCR, prompt Gemini, atau logika peringatan selisih subtotal.

---

## 1. Aturan Teknologi & Keamanan Wajib

1. **SDK Resmi:** Wajib gunakan `@google/genai` (`new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })`). **Dilarang** menggunakan paket lama `@google/generative-ai`.
2. **Model:** Gunakan `process.env.GEMINI_OCR_MODEL ?? "gemini-2.5-flash"` agar cepat, akurat untuk visi struk, dan mudah diubah via env tanpa ubah kode.
3. **Server-Only:** Pemanggilan Gemini hanya boleh dilakukan di Route Handler `src/app/api/ocr/route.ts` (atau modul `src/lib/ocr/` yang diawali `import 'server-only'`).
4. **Never Auto-Save:** `/api/ocr` **tidak menulis ke database `bills`/`bill_items`**. Endpoint ini hanya mengembalikan draf terstruktur + hasil pemeriksaan aritmetika untuk ditinjau dan diedit pengguna di Form Verifikasi.

---

## 2. Validasi Input Upload

Sebelum mengirim gambar ke Gemini:
1. Terima `multipart/form-data` dengan field `image` (File) dan `roomSlug` (string opsional/wajib untuk memastikan request berasal dari room valid).
2. Validasi tipe MIME yang diizinkan: `image/jpeg`, `image/png`, `image/webp`, `image/heic`, `image/heif`.
3. Batas ukuran file di server: maksimal **4 MB** (`MAX_RECEIPT_BYTES = 4 * 1024 * 1024`, aman di bawah limit 4.5 MB Vercel Serverless).
   - **Rekomendasi Client-Side:** Kompres gambar di browser terlebih dahulu ke lebar maks `1600px` (JPEG quality ~0.82, target `< 1 MB`) sebelum `POST /api/ocr` agar hemat kuota mobile dan latensi OCR turun drastis.
   - Pastikan `next.config.ts` menyetel `serverActions.bodySizeLimit: '4mb'` (atau pisahkan upload foto struk ke Route Handler) agar tidak terbentur limit default 1 MB Server Actions.
4. Konversi `File` ke `Buffer` lalu base64 untuk dikirim sebagai `inlineData` ke `ai.models.generateContent`.

---

## 3. Skema Zod & Structured JSON Output

Definisikan skema di `src/lib/validators/ocr.ts` dengan `.describe()` eksplisit pada setiap field agar Gemini memahaminya secara presisi:

```ts
import { z } from "zod";

export const ocrLineItemSchema = z.object({
  name: z
    .string()
    .min(1)
    .describe("Nama menu/barang sesuai struk, tanpa kuantitas di depan jika sudah dipisah."),
  quantity: z
    .number()
    .int()
    .min(1)
    .describe("Jumlah porsi/unit sebagai integer >= 1. Default 1 jika tidak tertera."),
  unitPrice: z
    .number()
    .int()
    .min(0)
    .describe("Harga satuan dalam Rupiah integer (tanpa titik/desimal). Jika tidak jelas, isi Math.floor(totalPrice / quantity)."),
  totalPrice: z
    .number()
    .int()
    .min(0)
    .describe("Total harga baris ini dalam Rupiah integer (angka paling kanan pada baris menu)."),
});

export const geminiReceiptRawSchema = z.object({
  isReceipt: z
    .boolean()
    .describe("true jika gambar benar-benar struk/nota belanja/makanan; false jika bukan struk atau sama sekali tidak terbaca."),
  merchantName: z
    .string()
    .nullable()
    .describe("Nama restoran/toko di header struk, atau null jika tidak terbaca."),
  receiptDate: z
    .string()
    .nullable()
    .describe("Tanggal struk format YYYY-MM-DD jika terbaca, atau null."),
  items: z
    .array(ocrLineItemSchema)
    .describe("Daftar seluruh item makanan/minuman/barang yang dibeli. JANGAN masukkan pajak, service, diskon, subtotal, total, tunai, QRIS, atau kembalian ke sini."),
  subtotal: z
    .number()
    .int()
    .min(0)
    .nullable()
    .describe("Subtotal item sebelum pajak/service/diskon jika tertera di struk, atau null jika tidak tertera."),
  taxAmount: z
    .number()
    .int()
    .min(0)
    .describe("Total pajak (PB1, PPN, Tax, Resto Tax) dalam Rupiah integer. Isi 0 jika tidak ada."),
  serviceCharge: z
    .number()
    .int()
    .min(0)
    .describe("Biaya layanan (Service, SC, Svc Charge, Biaya Layanan) dalam Rupiah integer. Isi 0 jika tidak ada."),
  discountAmount: z
    .number()
    .int()
    .min(0)
    .describe("Total potongan/diskon/promo/voucher dalam Rupiah integer POSITIF (mis. -15.000 ditulis 15000). Isi 0 jika tidak ada."),
  roundingAdjustment: z
    .number()
    .int()
    .describe("Nominal pembulatan POS (Rounding/Pembulatan), boleh negatif (mis. -3) atau positif (mis. +50). Isi 0 jika tidak ada."),
  grandTotal: z
    .number()
    .int()
    .min(0)
    .nullable()
    .describe("Total akhir yang dibayar (Grand Total / Total Bayar / Nett Total) dalam Rupiah integer, atau null jika terpotong."),
  confidence: z
    .enum(["high", "medium", "low"])
    .describe("Tingkat keyakinan pembacaan berdasarkan ketajaman foto, kemiringan, dan kelengkapan angka."),
  warnings: z
    .array(z.string())
    .describe("Daftar peringatan singkat dalam Bahasa Indonesia jika ada baris buram, terlipat, pudar, atau ambigu."),
});
```

### Cara Mengirim ke `@google/genai`
Konversi Zod schema ke standard JSON Schema (gunakan `z.toJSONSchema(geminiReceiptRawSchema)` di Zod v4, atau `zodToJsonSchema(geminiReceiptRawSchema)` jika Zod v3) dan teruskan ke `responseJsonSchema`:

```ts
const response = await ai.models.generateContent({
  model: process.env.GEMINI_OCR_MODEL ?? "gemini-2.5-flash",
  contents: [
    {
      role: "user",
      parts: [
        { text: INDONESIAN_RECEIPT_SYSTEM_PROMPT },
        { inlineData: { mimeType, data: base64Image } },
      ],
    },
  ],
  config: {
    temperature: 0.1,
    responseMimeType: "application/json",
    responseJsonSchema: receiptJsonSchema,
  },
});
```

Selalu parse ulang `JSON.parse(response.text)` menggunakan `geminiReceiptRawSchema.safeParse(...)` — **jangan pernah percaya output LLM tanpa validasi Zod!**

---

## 4. Aturan Prompt Khusus Struk Indonesia

Prompt ekstraksi (`src/lib/ocr/prompt.ts`) wajib menyertakan panduan spesifik konteks Indonesia berikut:

1. **Format Angka Rupiah (IDR):**
   - Di Indonesia, titik (`.`) adalah **pemisah ribuan**, bukan desimal: `45.000` = `45000`, `125.500` = `125500`.
   - Abaikan desimal nol di belakang koma: `45.000,00` atau `45,000.00` = `45000`.
   - Semua nominal wajib dikembalikan sebagai integer Rupiah utuh (tidak pernah `45` untuk 45 ribu).
2. **Pemetaan Terminologi Restoran/Minimarket Indonesia:**
   - **Pajak (`taxAmount`):** `PB1`, `PB 1`, `PPN`, `VAT`, `Tax`, `Pajak Resto`.
   - **Layanan (`serviceCharge`):** `Service`, `Svc`, `SC`, `Service Charge`, `Biaya Layanan`.
   - **Diskon (`discountAmount`):** `Disc`, `Diskon`, `Promo`, `Voucher`, `Potongan`, `Cashback Instan` -> selalu tulis sebagai integer **positif** (bahkan jika di struk tercetak `-20.000` atau `(20.000)`).
   - **Pembulatan (`roundingAdjustment`):** `Rounding`, `Pembulatan`, `Adj` -> pertahankan tanda positif/negatifnya (`-4` atau `+2`).
   - **Baris yang WAJIB Diabaikan (bukan item, bukan diskon):** `Tunai`, `Cash`, `QRIS`, `Debit`, `Credit`, `Transfer`, `Bayar`, `Tendered`, `Kembalian`, `Change`, `DPP`, `No. Meja`, `Kasir`.
3. **Modifier / Add-on Menu:**
   - Jika baris modifier punya harga tambahan (mis. `+ Extra Keju 5.000`), ekstrak sebagai item terpisah atau gabungkan jelas dengan total baris tanpa menghitung ganda (*double counting*).
   - Jika baris catatan tidak berharga (mis. `Less Ice`, `Pedas Sedang`, `Take Away`), abaikan atau masukkan ke nama item induknya — jangan buat item terpisah berharga `0` yang mengotori daftar kecuali benar-benar item gratis.
4. **Anti-Halusinasi pada Struk Buram / Miring / Thermal Pudar:**
   - Jika gambar miring atau terbalik, tetap baca orientasi teks dengan cermat.
   - Jika suatu harga atau nama item terpotong/buram/terlipat, **jangan mengarang angka** — set `confidence: "low"` (atau `"medium"`) dan tambahkan catatan spesifik di `warnings` (mis. *"Baris ke-3 buram, mohon cek ulang harga Es Kopi Susu"*).
   - Jika gambar sama sekali bukan struk (mis. selfie, pemandangan, layar gelap), set `isReceipt: false` dan `items: []`.

---

## 5. Rekonsiliasi Aritmetika Server-Side (`reconcileOcrResult`)

Setelah `geminiReceiptRawSchema.safeParse()` lolos, jalankan fungsi pure `reconcileOcrResult(raw)` di `src/lib/ocr/reconcile.ts` sebelum mengirim respons JSON ke client:

1. Jika `!raw.isReceipt`: kembalikan error terkontrol `422 Unprocessable Entity` dengan kode `NOT_A_RECEIPT` dan pesan *"Gambar tidak terdeteksi sebagai struk belanja. Silakan foto ulang atau isi manual."*
2. Hitung `computedItemsSubtotal = raw.items.reduce((acc, item) => acc + item.totalPrice, 0)`.
3. Tentukan `effectiveSubtotal = raw.subtotal ?? computedItemsSubtotal`.
4. Periksa **Selisih Subtotal**:
   - `subtotalDelta = raw.subtotal !== null ? computedItemsSubtotal - raw.subtotal : 0`
   - `hasSubtotalMismatch = raw.subtotal !== null && subtotalDelta !== 0`
   - Jika `hasSubtotalMismatch === true`, tambahkan warning eksplisit:
     `Jumlah harga item (${formatRupiah(computedItemsSubtotal)}) berbeda ${formatRupiah(Math.abs(subtotalDelta))} dari subtotal struk (${formatRupiah(raw.subtotal)}). Mohon periksa kembali item sebelum menyimpan.`
5. Periksa **Selisih Grand Total**:
   - `computedGrandTotal = effectiveSubtotal + raw.taxAmount + raw.serviceCharge - raw.discountAmount + raw.roundingAdjustment`
   - `grandTotalDelta = raw.grandTotal !== null ? computedGrandTotal - raw.grandTotal : 0`
   - `hasGrandTotalMismatch = raw.grandTotal !== null && grandTotalDelta !== 0`
   - Jika `hasGrandTotalMismatch === true`, tambahkan warning eksplisit agar user mengecek pajak/diskon/pembulatan.
6. Kembalikan payload bersih:
   ```json
   {
     "ok": true,
     "data": {
       "draft": { "...": "..." },
       "validation": {
         "computedItemsSubtotal": 145000,
         "receiptSubtotal": 150000,
         "subtotalDelta": -5000,
         "hasSubtotalMismatch": true,
         "computedGrandTotal": 167250,
         "receiptGrandTotal": 172500,
         "grandTotalDelta": -5250,
         "hasGrandTotalMismatch": true,
         "confidence": "medium",
         "warnings": ["..."]
       }
     }
   }
   ```

---

## 6. Penanganan Error & Fallback UX

| Kondisi | HTTP Status | Kode Error | Tindakan UI |
| :--- | :-: | :--- | :--- |
| File kosong / bukan gambar / > 4 MB | `400` | `INVALID_FILE` | Tampilkan pesan batas ukuran/format |
| Gambar bukan struk (`isReceipt: false`) | `422` | `NOT_A_RECEIPT` | Tawarkan "Foto Ulang" atau "Input Manual" |
| Gemini timeout (> 25s) / rate limit `429` | `503` | `OCR_UNAVAILABLE` | Tampilkan tombol retry + tombol langsung "Input Manual" |
| JSON Gemini gagal validasi Zod | `502` | `OCR_PARSE_FAILED` | Log error di server (tanpa data sensitif), tawarkan foto ulang / manual |

---

## 7. Checklist Verifikasi OCR

- [ ] Unit test Vitest untuk `reconcileOcrResult()` mencakup: struk cocok 100%, selisih subtotal positif/negatif, selisih grand total, `subtotal === null`, diskon besar, dan `isReceipt: false`.
- [ ] Unit test Zod schema menolak angka float (`45000.5`), harga negatif, dan `quantity: 0`.
- [ ] Uji manual dengan minimal 3 foto struk nyata Indonesia (struk thermal kafe dengan PB1+SC, struk minimarket dengan promo/diskon, dan foto miring/agak buram).
- [ ] Verifikasi `GEMINI_API_KEY` tidak pernah muncul di client bundle (`next build`).
