import { formatRupiah } from "@/lib/formatters/currency";
import {
  MAX_BILL_GRAND_TOTAL,
  MAX_ROUNDING_ABS,
  MAX_RUPIAH_FIELD,
} from "@/lib/validators/limits";
import type { GeminiReceiptRaw, OcrSuccessPayload } from "@/lib/validators/ocr";

export type ReconcileOcrResult =
  | { ok: true; data: OcrSuccessPayload }
  | { ok: false; code: "NOT_A_RECEIPT" | "OCR_OUT_OF_RANGE"; error: string };

/**
 * True jika ada nominal hasil OCR di luar batas yang diterima aplikasi. Nominal sebesar itu
 * hampir pasti salah baca (mis. titik ribuan terlewat), dan akan ditolak saat disimpan.
 */
function hasOutOfRangeAmount(raw: GeminiReceiptRaw): boolean {
  const fields = [raw.taxAmount, raw.serviceCharge, raw.discountAmount];
  for (const item of raw.items) {
    fields.push(item.unitPrice, item.totalPrice);
  }
  if (fields.some((value) => value > MAX_RUPIAH_FIELD)) {
    return true;
  }
  if (Math.abs(raw.roundingAdjustment) > MAX_ROUNDING_ABS) {
    return true;
  }
  const itemsTotal = raw.items.reduce((acc, item) => acc + item.totalPrice, 0);
  const reportedTotals = [raw.subtotal ?? 0, raw.grandTotal ?? 0, itemsTotal];
  return reportedTotals.some((value) => value > MAX_BILL_GRAND_TOTAL);
}

/**
 * Memeriksa konsistensi aritmetika hasil OCR Gemini (subtotal vs jumlah item,
 * grand total vs komponen pajak/service/diskon/pembulatan) sebelum ditampilkan
 * di Form Verifikasi manual.
 */
export function reconcileOcrResult(raw: GeminiReceiptRaw): ReconcileOcrResult {
  if (!raw.isReceipt) {
    return {
      ok: false,
      code: "NOT_A_RECEIPT",
      error:
        "Gambar tidak terdeteksi sebagai struk belanja. Silakan foto ulang atau isi manual.",
    };
  }

  if (hasOutOfRangeAmount(raw)) {
    return {
      ok: false,
      code: "OCR_OUT_OF_RANGE",
      error:
        "Nominal hasil pindai terlalu besar dan kemungkinan salah baca. Foto ulang struk atau isi manual.",
    };
  }
  const computedItemsSubtotal = raw.items.reduce((acc, item) => acc + item.totalPrice, 0);
  const effectiveSubtotal = raw.subtotal ?? computedItemsSubtotal;

  const subtotalDelta = raw.subtotal !== null ? computedItemsSubtotal - raw.subtotal : 0;
  const hasSubtotalMismatch = raw.subtotal !== null && subtotalDelta !== 0;

  const computedGrandTotal =
    effectiveSubtotal +
    raw.taxAmount +
    raw.serviceCharge -
    raw.discountAmount +
    raw.roundingAdjustment;

  const grandTotalDelta = raw.grandTotal !== null ? computedGrandTotal - raw.grandTotal : 0;
  const hasGrandTotalMismatch = raw.grandTotal !== null && grandTotalDelta !== 0;

  const warnings: string[] = raw.warnings
    .map((w) => w.trim())
    .filter((w) => w.length > 0);

  if (raw.items.length === 0) {
    warnings.push(
      "Tidak ada item menu yang terbaca otomatis. Tambahkan item secara manual sebelum menyimpan.",
    );
  }

  if (hasSubtotalMismatch && raw.subtotal !== null) {
    warnings.push(
      `Jumlah harga item (${formatRupiah(computedItemsSubtotal)}) berbeda ${formatRupiah(Math.abs(subtotalDelta))} dari subtotal struk (${formatRupiah(raw.subtotal)}). Mohon periksa kembali item sebelum menyimpan.`,
    );
  }

  if (hasGrandTotalMismatch && raw.grandTotal !== null) {
    warnings.push(
      `Hasil hitung total (${formatRupiah(computedGrandTotal)}) berbeda ${formatRupiah(Math.abs(grandTotalDelta))} dari grand total struk (${formatRupiah(raw.grandTotal)}). Mohon cek pajak, service, diskon, atau pembulatan.`,
    );
  }

  const maxAllowedDiscount = computedItemsSubtotal + raw.taxAmount + raw.serviceCharge;
  const cappedDiscountAmount = Math.min(raw.discountAmount, maxAllowedDiscount);
  if (raw.discountAmount > maxAllowedDiscount) {
    warnings.push(
      `Nominal diskon (${formatRupiah(raw.discountAmount)}) melebihi total item + pajak + service (${formatRupiah(maxAllowedDiscount)}), sehingga otomatis dibatasi maksimal ${formatRupiah(maxAllowedDiscount)}. Mohon sesuaikan jika diperlukan.`,
    );
  }

  const draftComputedGrandTotal =
    computedItemsSubtotal +
    raw.taxAmount +
    raw.serviceCharge -
    cappedDiscountAmount +
    raw.roundingAdjustment;

  return {
    ok: true,
    data: {
      draft: {
        merchantName: raw.merchantName,
        receiptDate: raw.receiptDate,
        items: raw.items,
        subtotal: computedItemsSubtotal,
        taxAmount: raw.taxAmount,
        serviceCharge: raw.serviceCharge,
        discountAmount: cappedDiscountAmount,
        roundingAdjustment: raw.roundingAdjustment,
        grandTotal: Math.max(0, draftComputedGrandTotal),
      },
      validation: {
        computedItemsSubtotal,
        receiptSubtotal: raw.subtotal,
        subtotalDelta,
        hasSubtotalMismatch,
        computedGrandTotal,
        receiptGrandTotal: raw.grandTotal,
        grandTotalDelta,
        hasGrandTotalMismatch,
        confidence: raw.confidence,
        warnings,
      },
    },
  };
}
