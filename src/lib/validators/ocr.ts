import { z } from "zod";

export const MAX_RECEIPT_BYTES = 4 * 1024 * 1024; // 4 MB (aman di bawah limit 4.5 MB Vercel Serverless)

export const ALLOWED_RECEIPT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
] as const;

export type AllowedReceiptMimeType = (typeof ALLOWED_RECEIPT_MIME_TYPES)[number];

export const ocrLineItemSchema = z.object({
  isTaxable: z.boolean().optional(),
  hasService: z.boolean().optional(),
  sharedFee: z.boolean().optional(),
  notes: z.string().max(240).optional(),
  name: z
    .string()
    .trim()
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
    .describe(
      "Harga satuan dalam Rupiah integer (tanpa titik/desimal). Jika tidak jelas, isi Math.floor(totalPrice / quantity).",
    ),
  totalPrice: z
    .number()
    .int()
    .min(0)
    .describe(
      "Total harga baris ini dalam Rupiah integer (angka paling kanan pada baris menu).",
    ),
});

export const geminiReceiptRawSchema = z.object({
  inSen: z.boolean().optional(),
  included: z.array(z.enum(["taxAmount", "serviceCharge", "discountAmount"])).optional(),
  deliveryFee: z.number().int().nonnegative().optional(),
  deliveryDiscount: z.number().int().nonnegative().optional(),
  paymentVoucher: z.number().int().nonnegative().optional(),
  handwritten: z.boolean().optional(),
  isReceipt: z
    .boolean()
    .describe(
      "true jika gambar benar-benar struk/nota belanja/makanan; false jika bukan struk atau sama sekali tidak terbaca.",
    ),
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
    .max(250)
    .describe(
      "Daftar seluruh item makanan/minuman/barang yang dibeli. JANGAN masukkan pajak, service, diskon, subtotal, total, tunai, QRIS, atau kembalian ke sini.",
    ),
  subtotal: z
    .number()
    .int()
    .min(0)
    .nullable()
    .describe(
      "Subtotal item sebelum pajak/service/diskon jika tertera di struk, atau null jika tidak tertera.",
    ),
  taxAmount: z
    .number()
    .int()
    .min(0)
    .describe("Total pajak (PB1, PPN, Tax, Resto Tax) dalam Rupiah integer. Isi 0 jika tidak ada."),
  serviceCharge: z
    .number()
    .int()
    .min(0)
    .describe(
      "Biaya layanan (Service, SC, Svc Charge, Biaya Layanan) dalam Rupiah integer. Isi 0 jika tidak ada.",
    ),
  discountAmount: z
    .number()
    .int()
    .min(0)
    .describe(
      "Potongan global makanan, di luar diskon item, ongkir dan voucher pembayaran, dalam Rupiah integer POSITIF (mis. -15.000 ditulis 15000). Isi 0 jika tidak ada.",
    ),
  roundingAdjustment: z
    .number()
    .int()
    .describe(
      "Nominal pembulatan POS (Rounding/Pembulatan), boleh negatif (mis. -3) atau positif (mis. +50). Isi 0 jika tidak ada.",
    ),
  grandTotal: z
    .number()
    .int()
    .min(0)
    .nullable()
    .describe(
      "Total tagihan sebelum pembayaran, DP, poin atau kembalian (Grand Total / Nett Total) dalam Rupiah integer, atau null jika terpotong.",
    ),
  confidence: z
    .enum(["high", "medium", "low"])
    .describe(
      "Tingkat keyakinan pembacaan berdasarkan ketajaman foto, kemiringan, dan kelengkapan angka.",
    ),
  warnings: z
    .array(z.string().max(300))
    .max(30)
    .describe(
      "Daftar peringatan singkat dalam Bahasa Indonesia jika ada baris buram, terlipat, pudar, atau ambigu.",
    ),
});

export type OcrLineItem = z.infer<typeof ocrLineItemSchema>;
export type GeminiReceiptRaw = z.infer<typeof geminiReceiptRawSchema>;

export interface OcrDraftBill {
  merchantName: string | null;
  receiptDate: string | null;
  items: (OcrLineItem & import("@/lib/engine/precision").SenPrices)[];
  sen?: import("@/lib/engine/precision").SenCharges;
  subtotal: number;
  taxAmount: number;
  serviceCharge: number;
  discountAmount: number;
  roundingAdjustment: number;
  grandTotal: number;
}

export interface OcrValidationSummary {
  // Komponen tercetak dan selisih dalam sen untuk struk pecahan.
  inSen?: boolean;
  printed?: Partial<Record<"taxAmount" | "serviceCharge" | "discountAmount", number>>;
  paymentVoucher?: number;
  reviewWarnings?: string[];
  computedItemsSubtotal: number;
  receiptSubtotal: number | null;
  subtotalDelta: number;
  hasSubtotalMismatch: boolean;
  computedGrandTotal: number;
  receiptGrandTotal: number | null;
  grandTotalDelta: number;
  hasGrandTotalMismatch: boolean;
  confidence: "high" | "medium" | "low";
  warnings: string[];
}

export interface OcrSuccessPayload {
  draft: OcrDraftBill;
  validation: OcrValidationSummary;
}

const GEMINI_UNSUPPORTED_CONSTRAINTS = new Set([
  "$schema",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "minItems",
  "maxItems",
  "minLength",
  "maxLength",
]);

function stripHeavySchemaConstraints(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map((item) => stripHeavySchemaConstraints(item));
  }
  if (node && typeof node === "object") {
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
      if (GEMINI_UNSUPPORTED_CONSTRAINTS.has(key)) {
        continue;
      }
      cleaned[key] = stripHeavySchemaConstraints(value);
    }
    return cleaned;
  }
  return node;
}

export function getReceiptResponseJsonSchema(): Record<string, unknown> {
  const money = z.string().describe("Nominal IDR tanpa pemisah ribuan, pertahankan hingga dua desimal. Contoh 983.33");
  const wire = geminiReceiptRawSchema.omit({ inSen: true }).extend({
    items: z.array(ocrLineItemSchema.extend({ unitPrice: money, totalPrice: money })),
    subtotal: money.nullable(), grandTotal: money.nullable(), taxAmount: money,
    serviceCharge: money, discountAmount: money, roundingAdjustment: money,
    deliveryFee: money.optional(), deliveryDiscount: money.optional(), paymentVoucher: money.optional(),
  });
  const schema = z.toJSONSchema(wire, {
    reused: "inline",
  });
  return stripHeavySchemaConstraints(schema) as Record<string, unknown>;
}

export function isAllowedReceiptMimeType(mimeType: string): mimeType is AllowedReceiptMimeType {
  return (ALLOWED_RECEIPT_MIME_TYPES as readonly string[]).includes(mimeType);
}

export function validateReceiptUploadFile(
  file: File | null,
):
  | { ok: true; file: File; mimeType: AllowedReceiptMimeType }
  | { ok: false; error: string } {
  if (!file || file.size === 0) {
    return {
      ok: false,
      error: "File foto struk wajib dipilih dan tidak boleh kosong.",
    };
  }

  if (file.size > MAX_RECEIPT_BYTES) {
    return {
      ok: false,
      error: "Ukuran foto struk maksimal 4 MB. Silakan pilih ulang atau perkecil resolusi foto.",
    };
  }

  const normalizedType = file.type.toLowerCase().trim();
  if (normalizedType !== "" && !isAllowedReceiptMimeType(normalizedType)) {
    return {
      ok: false,
      error: "Format gambar harus JPEG, PNG, WebP, atau HEIC/HEIF.",
    };
  }

  return {
    ok: true,
    file,
    mimeType: isAllowedReceiptMimeType(normalizedType) ? normalizedType : "image/jpeg",
  };
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  if (start < 0 || start + length > bytes.length) {
    return "";
  }
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(bytes[start + i] ?? 0);
  }
  return out;
}

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx"]);
const HEIF_BRANDS = new Set(["mif1", "msf1", "heif"]);

/**
 * Mendeteksi tipe MIME gambar struk langsung dari magic bytes biner di server
 * (mencegah spoofing `Content-Type` pada upload multipart).
 */
export function detectReceiptImageMagicBytes(bytes: Uint8Array): AllowedReceiptMimeType | null {
  // JPEG: FF D8 FF
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: "RIFF" [4-byte size] "WEBP"
  if (
    bytes.length >= 12 &&
    readAscii(bytes, 0, 4) === "RIFF" &&
    readAscii(bytes, 8, 4) === "WEBP"
  ) {
    return "image/webp";
  }

  // ISO-BMFF HEIC / HEIF: [4-byte box size] "ftyp" [major_brand] [minor_version] [compatible_brands...]
  if (bytes.length >= 12 && readAscii(bytes, 4, 4) === "ftyp") {
    const rawBoxSize =
      ((bytes[0] ?? 0) << 24) |
      ((bytes[1] ?? 0) << 16) |
      ((bytes[2] ?? 0) << 8) |
      (bytes[3] ?? 0);
    const boxEnd =
      rawBoxSize >= 16 ? Math.min(rawBoxSize, bytes.length, 64) : Math.min(bytes.length, 32);

    const majorBrand = readAscii(bytes, 8, 4).toLowerCase();
    if (HEIC_BRANDS.has(majorBrand)) {
      return "image/heic";
    }

    let sawHeifContainer = HEIF_BRANDS.has(majorBrand);
    for (let offset = 16; offset + 4 <= boxEnd; offset += 4) {
      const brand = readAscii(bytes, offset, 4).toLowerCase();
      if (HEIC_BRANDS.has(brand)) {
        return "image/heic";
      }
      if (HEIF_BRANDS.has(brand)) {
        sawHeifContainer = true;
      }
    }

    if (sawHeifContainer) {
      return "image/heif";
    }
  }

  return null;
}

export function validateReceiptImageBytes(
  bytes: Uint8Array,
):
  | { ok: true; mimeType: AllowedReceiptMimeType }
  | { ok: false; error: string } {
  if (bytes.byteLength === 0) {
    return {
      ok: false,
      error: "File foto struk wajib dipilih dan tidak boleh kosong.",
    };
  }

  if (bytes.byteLength > MAX_RECEIPT_BYTES) {
    return {
      ok: false,
      error: "Ukuran foto struk maksimal 4 MB. Silakan pilih ulang atau perkecil resolusi foto.",
    };
  }

  const detectedMime = detectReceiptImageMagicBytes(bytes);
  if (!detectedMime) {
    return {
      ok: false,
      error: "Isi file bukan gambar struk yang valid (wajib JPEG, PNG, WebP, atau HEIC/HEIF).",
    };
  }

  return {
    ok: true,
    mimeType: detectedMime,
  };
}
