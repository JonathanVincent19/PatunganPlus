import { describe, expect, it } from "vitest";
import {
  detectReceiptImageMagicBytes,
  geminiReceiptRawSchema,
  getReceiptResponseJsonSchema,
  MAX_RECEIPT_BYTES,
  validateReceiptImageBytes,
  validateReceiptUploadFile,
  type GeminiReceiptRaw,
} from "@/lib/validators/ocr";
import { reconcileOcrResult } from "../reconcile";

function makeValidReceipt(overrides: Partial<GeminiReceiptRaw> = {}): GeminiReceiptRaw {
  return {
    isReceipt: true,
    merchantName: "Kopi Kenangan",
    receiptDate: "2026-12-15",
    items: [
      { name: "Kopi Kenangan Mantan", quantity: 2, unitPrice: 22_000, totalPrice: 44_000 },
      { name: "Roti Coklat", quantity: 1, unitPrice: 16_000, totalPrice: 16_000 },
    ],
    subtotal: 60_000,
    taxAmount: 6_000,
    serviceCharge: 3_000,
    discountAmount: 5_000,
    roundingAdjustment: 0,
    grandTotal: 64_000,
    confidence: "high",
    warnings: [],
    ...overrides,
  };
}

describe("geminiReceiptRawSchema & JSON Schema export", () => {
  it("menolak angka float, harga negatif, dan quantity 0", () => {
    expect(
      geminiReceiptRawSchema.safeParse(
        makeValidReceipt({
          items: [{ name: "Kopi", quantity: 1, unitPrice: 22000.5, totalPrice: 22000.5 }],
        }),
      ).success,
    ).toBe(false);

    expect(
      geminiReceiptRawSchema.safeParse(makeValidReceipt({ taxAmount: -100 })).success,
    ).toBe(false);

    expect(
      geminiReceiptRawSchema.safeParse(
        makeValidReceipt({
          items: [{ name: "Kopi", quantity: 0, unitPrice: 22_000, totalPrice: 0 }],
        }),
      ).success,
    ).toBe(false);
  });

  it("menerima roundingAdjustment negatif maupun positif dan menghasilkan JSON Schema bersih", () => {
    expect(
      geminiReceiptRawSchema.safeParse(makeValidReceipt({ roundingAdjustment: -3 })).success,
    ).toBe(true);

    const jsonSchema = getReceiptResponseJsonSchema();
    const serialized = JSON.stringify(jsonSchema);
    expect(jsonSchema).not.toHaveProperty("$schema");
    expect(serialized).not.toContain('"$ref"');
    expect(serialized).not.toContain('"maximum"');
    expect(serialized).not.toContain('"minimum"');
    expect(serialized).not.toContain('"maxItems"');
    expect(serialized).not.toContain('"maxLength"');
    expect(jsonSchema).toHaveProperty("properties");
  });

  it("validateReceiptUploadFile menolak file > 4 MB, kosong, dan MIME ilegal", () => {
    const emptyFile = new File([], "empty.jpg", { type: "image/jpeg" });
    expect(validateReceiptUploadFile(emptyFile).ok).toBe(false);

    const badMime = new File(["pdf"], "nota.pdf", { type: "application/pdf" });
    expect(validateReceiptUploadFile(badMime).ok).toBe(false);

    const tooBig = new File([new Uint8Array(MAX_RECEIPT_BYTES + 1)], "huge.jpg", {
      type: "image/jpeg",
    });
    expect(validateReceiptUploadFile(tooBig).ok).toBe(false);

    const validJpg = new File([new Uint8Array(1024)], "struk.jpg", { type: "image/jpeg" });
    expect(validateReceiptUploadFile(validJpg).ok).toBe(true);
  });

  it("detectReceiptImageMagicBytes & validateReceiptImageBytes memvalidasi header biner gambar asli dan menolak file spoofing", () => {
    const jpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    expect(detectReceiptImageMagicBytes(jpegHeader)).toBe("image/jpeg");

    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    expect(detectReceiptImageMagicBytes(pngHeader)).toBe("image/png");

    const webpHeader = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    expect(detectReceiptImageMagicBytes(webpHeader)).toBe("image/webp");

    const heicHeader = new Uint8Array([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63,
    ]);
    expect(detectReceiptImageMagicBytes(heicHeader)).toBe("image/heic");

    const heifHeader = new Uint8Array([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x69, 0x66, 0x31,
    ]);
    expect(detectReceiptImageMagicBytes(heifHeader)).toBe("image/heif");

    const fakePdf = new TextEncoder().encode("%PDF-1.7 spoofed-as-jpg");
    expect(detectReceiptImageMagicBytes(fakePdf)).toBeNull();
    expect(validateReceiptImageBytes(fakePdf).ok).toBe(false);
    expect(validateReceiptImageBytes(jpegHeader).ok).toBe(true);
  });
});

describe("reconcileOcrResult", () => {
  it("meloloskan struk yang cocok 100% tanpa mismatch warning", () => {
    const result = reconcileOcrResult(makeValidReceipt());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.validation.hasSubtotalMismatch).toBe(false);
    expect(result.data.validation.hasGrandTotalMismatch).toBe(false);
    expect(result.data.validation.subtotalDelta).toBe(0);
    expect(result.data.validation.grandTotalDelta).toBe(0);
    expect(result.data.validation.warnings).toEqual([]);
    expect(result.data.draft.grandTotal).toBe(64_000);
  });

  it("mendeteksi selisih subtotal positif dan negatif serta menambahkan warning", () => {
    const positiveDelta = reconcileOcrResult(makeValidReceipt({ subtotal: 55_000 }));
    expect(positiveDelta.ok).toBe(true);
    if (positiveDelta.ok) {
      expect(positiveDelta.data.validation.hasSubtotalMismatch).toBe(true);
      expect(positiveDelta.data.validation.subtotalDelta).toBe(5_000);
      expect(positiveDelta.data.validation.warnings.some((w) => w.includes("Rp 5.000"))).toBe(true);
    }

    const negativeDelta = reconcileOcrResult(makeValidReceipt({ subtotal: 65_000 }));
    expect(negativeDelta.ok).toBe(true);
    if (negativeDelta.ok) {
      expect(negativeDelta.data.validation.hasSubtotalMismatch).toBe(true);
      expect(negativeDelta.data.validation.subtotalDelta).toBe(-5_000);
      expect(negativeDelta.data.validation.warnings.some((w) => w.includes("Rp 5.000"))).toBe(true);
    }
  });

  it("mendeteksi selisih grand total jika pajak/diskon tidak cocok", () => {
    const result = reconcileOcrResult(makeValidReceipt({ grandTotal: 70_000 }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.validation.hasGrandTotalMismatch).toBe(true);
    expect(result.data.validation.grandTotalDelta).toBe(-6_000);
    expect(result.data.validation.warnings.some((w) => w.includes("Rp 6.000"))).toBe(true);
  });

  it("menangani subtotal === null dan grandTotal === null dengan fallback computedItemsSubtotal", () => {
    const result = reconcileOcrResult(
      makeValidReceipt({
        subtotal: null,
        grandTotal: null,
        roundingAdjustment: -4,
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data.validation.hasSubtotalMismatch).toBe(false);
    expect(result.data.validation.hasGrandTotalMismatch).toBe(false);
    expect(result.data.validation.computedItemsSubtotal).toBe(60_000);
    expect(result.data.validation.computedGrandTotal).toBe(63_996);
    expect(result.data.draft.grandTotal).toBe(63_996);
  });

  it("menangani diskon 100% (grandTotal = 0) dan memperingatkan jika diskon melebihi batas", () => {
    const voucherFull = reconcileOcrResult(
      makeValidReceipt({
        discountAmount: 69_000,
        grandTotal: 0,
      }),
    );
    expect(voucherFull.ok).toBe(true);
    if (voucherFull.ok) {
      expect(voucherFull.data.draft.grandTotal).toBe(0);
      expect(voucherFull.data.validation.warnings).toEqual([]);
    }

    const overDiscount = reconcileOcrResult(
      makeValidReceipt({
        discountAmount: 80_000,
        grandTotal: 0,
      }),
    );
    expect(overDiscount.ok).toBe(true);
    if (overDiscount.ok) {
      expect(overDiscount.data.draft.discountAmount).toBe(69_000);
      expect(overDiscount.data.draft.grandTotal).toBe(0);
      expect(overDiscount.data.validation.warnings.some((w) => w.includes("melebihi"))).toBe(true);
    }
  });

  it("mengembalikan NOT_A_RECEIPT saat isReceipt === false", () => {
    const result = reconcileOcrResult(makeValidReceipt({ isReceipt: false, items: [] }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("NOT_A_RECEIPT");
    }
  });
});

describe("reconcileOcrResult: nominal di luar batas", () => {
  it("menolak nominal item, pajak, atau total yang melebihi batas aplikasi", () => {
    const hugeItem = reconcileOcrResult(
      makeValidReceipt({
        items: [
          {
            name: "Salah baca",
            quantity: 1,
            unitPrice: Number.MAX_SAFE_INTEGER,
            totalPrice: Number.MAX_SAFE_INTEGER,
          },
        ],
      }),
    );
    expect(hugeItem.ok).toBe(false);
    if (!hugeItem.ok) expect(hugeItem.code).toBe("OCR_OUT_OF_RANGE");

    expect(reconcileOcrResult(makeValidReceipt({ taxAmount: 100_000_001 })).ok).toBe(false);
    expect(reconcileOcrResult(makeValidReceipt({ roundingAdjustment: 100_001 })).ok).toBe(false);
    expect(reconcileOcrResult(makeValidReceipt({ grandTotal: 1_000_000_001 })).ok).toBe(false);
  });

  it("tetap menerima struk normal", () => {
    expect(reconcileOcrResult(makeValidReceipt()).ok).toBe(true);
  });
});

describe("struk Indonesia", () => {
  it("McD Pasir Koja: enam harga sudah mencakup PB1 + PPN", () => {
    const items = ([
      ["Reusable Bag Hitam (+)", 1, 5000, ""],
      ["Promo PaNas 2 Krispy M", 2, 55000, "2 Tehbotol Kotak"],
      ["Promo PaNas 2 Spicy M", 1, 27500, "1 Tehbotol Kotak"],
      ["Add On McFlurry Oreo", 1, 5000, ""],
      ["Promo PaNas 2 Spicy M", 3, 82500, "3 Fruit Tea Blackcurrant"],
      ["Takeaway Charge (+)", 1, 2000, ""],
    ] as const).map(([name, quantity, totalPrice, notes]) =>
      ({ name, quantity, totalPrice, notes, unitPrice: totalPrice / quantity }));
    const result = reconcileOcrResult(makeValidReceipt({ items, subtotal: 160853,
      taxAmount: 15454 + 693, serviceCharge: 0, discountAmount: 0, grandTotal: 177000 }));
    expect(result).toMatchObject({ ok: true, data: {
      draft: { grandTotal: 177000, taxAmount: 0 },
      validation: { warnings: [], hasSubtotalMismatch: false, hasGrandTotalMismatch: false },
    } });
  });
  it("tidak menghapus pajak ketika diskon mengimbanginya", () => {
    expect(reconcileOcrResult(makeValidReceipt({ serviceCharge: 0, discountAmount: 6000,
      grandTotal: 60000 }))).toMatchObject({ data: { draft: { taxAmount: 6000, discountAmount: 6000 } } });
  });
});
