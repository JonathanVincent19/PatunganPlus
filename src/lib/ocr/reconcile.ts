import { projectCharges, projectPrices } from "@/lib/engine/precision";
import { formatRupiah, formatSen } from "@/lib/formatters/currency";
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
  const scale = raw.inSen ? 100 : 1;
  const fields = [raw.deliveryFee ?? 0, raw.deliveryDiscount ?? 0, raw.paymentVoucher ?? 0, raw.taxAmount, raw.serviceCharge, raw.discountAmount];
  for (const item of raw.items) {
    fields.push(item.unitPrice, item.totalPrice);
  }
  if (fields.some((value) => value > scale * MAX_RUPIAH_FIELD)) {
    return true;
  }
  if (Math.abs(raw.roundingAdjustment) > scale * MAX_ROUNDING_ABS) {
    return true;
  }
  const itemsTotal = raw.items.reduce((acc, item) => acc + item.totalPrice, 0);
  const reportedTotals = [raw.subtotal ?? 0, raw.grandTotal ?? 0, itemsTotal];
  return reportedTotals.some((value) => value > scale * MAX_BILL_GRAND_TOTAL);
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
  const format = raw.inSen ? formatSen : formatRupiah;
  const computedItemsSubtotal = raw.items.reduce((acc, item) => acc + item.totalPrice, 0);
  const keys = ["taxAmount", "serviceCharge", "discountAmount"] as const;
  const printed = Object.fromEntries(keys.filter(k => raw[k] > 0).map(k => [k, raw[k]]));
  const fees = raw.items.reduce((sum, item) => sum + (item.sharedFee ? item.totalPrice : 0), 0);
  const baseline = computedItemsSubtotal + raw.taxAmount + raw.serviceCharge
    - raw.discountAmount + raw.roundingAdjustment;
  // Hanya gunakan kombinasi unik yang didukung angka lain atau label tercetak.
  const candidates = [];
  if (raw.grandTotal !== null && baseline !== raw.grandTotal && raw.items.length) {
    for (let mask = 1; mask < 8; mask++) {
      const included = keys.filter((_, i) => mask & (1 << i));
      if (included.some(k => !raw[k])) continue;
      const offset = included.reduce((n, k) => n + (k === "discountAmount" ? -raw[k] : raw[k]), 0);
      if (baseline - offset !== raw.grandTotal) continue;
      if (raw.subtotal === computedItemsSubtotal - offset || included.every(k => raw.included?.includes(k))) {
        candidates.push({ included, offset });
      }
    }
  }
  const match = candidates.length === 1 ? candidates[0] : undefined;
  const taxAmount = match?.included.includes("taxAmount") ? 0 : raw.taxAmount;
  const serviceCharge = match?.included.includes("serviceCharge") ? 0 : raw.serviceCharge;
  const discountAmount = match?.included.includes("discountAmount") ? 0 : raw.discountAmount;
  const subtotalDelta = raw.subtotal === null || raw.subtotal === computedItemsSubtotal - fees || raw.subtotal === computedItemsSubtotal - (match?.offset ?? 0)
    ? 0 : computedItemsSubtotal - raw.subtotal;
  const hasSubtotalMismatch = subtotalDelta !== 0;
  const computedGrandTotal = baseline - (match?.offset ?? 0);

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

  if (raw.grandTotal === null) warnings.push("Total akhir tidak terbaca. Cocokkan dengan struk.");
  const reviewWarnings = [...warnings];
  if (hasSubtotalMismatch && raw.subtotal !== null) {
    warnings.push(
      `Jumlah harga item (${format(computedItemsSubtotal)}) berbeda ${format(Math.abs(subtotalDelta))} dari subtotal struk (${format(raw.subtotal)}). Mohon periksa kembali item sebelum menyimpan.`,
    );
  }

  if (hasGrandTotalMismatch && raw.grandTotal !== null) {
    warnings.push(
      `Hasil hitung total (${format(computedGrandTotal)}) berbeda ${format(Math.abs(grandTotalDelta))} dari grand total struk (${format(raw.grandTotal)}). Mohon cek pajak, service, diskon, atau pembulatan.`,
    );
  }

  const maxAllowedDiscount = computedItemsSubtotal + taxAmount + serviceCharge;
  const cappedDiscountAmount = Math.min(discountAmount, maxAllowedDiscount);
  if (discountAmount > maxAllowedDiscount) {
    warnings.push(
      `Nominal diskon (${format(discountAmount)}) melebihi total item + pajak + service (${format(maxAllowedDiscount)}), sehingga otomatis dibatasi maksimal ${format(maxAllowedDiscount)}. Mohon sesuaikan jika diperlukan.`,
    );
    reviewWarnings.push(warnings[warnings.length - 1]!);
  }

  const draftComputedGrandTotal =
    computedItemsSubtotal +
    taxAmount +
    serviceCharge -
    cappedDiscountAmount +
    raw.roundingAdjustment;

  const items = raw.inSen ? raw.items.map(i => ({ ...i, ...projectPrices(i.unitPrice, i.totalPrice) })) : raw.items;
  const projected = raw.inSen ? projectCharges(items, {
    taxAmount, serviceCharge, discountAmount: cappedDiscountAmount, roundingAdjustment: raw.roundingAdjustment,
  }) : null;
  return {
    ok: true,
    data: {
      draft: {
        merchantName: raw.merchantName,
        receiptDate: raw.receiptDate,
        items,
        subtotal: computedItemsSubtotal,
        taxAmount,
        serviceCharge,
        discountAmount: cappedDiscountAmount,
        roundingAdjustment: raw.roundingAdjustment,
        ...projected,
        grandTotal: Math.max(0, projected?.grandTotal ?? draftComputedGrandTotal),
      },
      validation: {
        inSen: raw.inSen,
        printed,
        reviewWarnings,
        paymentVoucher: raw.paymentVoucher,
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
