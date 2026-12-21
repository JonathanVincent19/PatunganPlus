import { expect, it } from "vitest";
import { geminiReceiptRawSchema } from "@/lib/validators/ocr";
import { normalizeReceipt, readIdr } from "../normalize";
import { reconcileOcrResult } from "../reconcile";

it.each(["Rp 15.000", "Rp15.000,-", "15,000.00", "15.000,00", "+15000"])("membaca %s", s => {
  expect(readIdr(s)).toBe(15000);
});
it.each(["15.000-", "(15,000)", "−15000", "-Rp 15.000"])("potongan %s", s => {
  expect(readIdr(s)).toBe(-15000);
});
it.each(["15.50", "2e4", "1.20.300", 1.5])("menolak pecahan dan format ambigu %s", s => {
  expect(readIdr(s)).toBeUndefined();
});
it("paket, gratis, VOID dan potongan tidak menggagalkan seluruh nota", () => {
  const raw = geminiReceiptRawSchema.parse(normalizeReceipt({ isReceipt: true, items: [
    { name: "Paket", notes: "Nasi, ayam", totalPrice: "50,000", quantity: "2" },
    { name: "Es gratis", totalPrice: 0 },
    { name: "Keju", totalPrice: 5000 },
    { name: "VOID Keju", totalPrice: "5000-" },
    { name: "Promo", totalPrice: "(10000)" },
  ], discountAmount: "10.000-", grandTotal: 40000 }));
  expect(raw.items).toHaveLength(2);
  expect(reconcileOcrResult(raw)).toMatchObject({ data: { draft: { grandTotal: 40000 } } });
});
it("service dan promo yang sudah masuk harga tidak dihitung ulang", () => {
  const raw = geminiReceiptRawSchema.parse(normalizeReceipt({ isReceipt: true,
    items: [{ name: "Sate", totalPrice: 50000 }], serviceCharge: 5000, discountAmount: 10000,
    included: ["serviceCharge", "discountAmount"], grandTotal: 50000 }));
  expect(reconcileOcrResult(raw)).toMatchObject({ data: { draft: { grandTotal: 50000, serviceCharge: 0, discountAmount: 0 } } });
});

it("diskon ongkir mengurangi biaya pengiriman saja, voucher pembayaran terpisah", () => {
  const raw = geminiReceiptRawSchema.parse(normalizeReceipt({
    isReceipt: true, items: [{ name: "Menu", quantity: 1, totalPrice: "50.000" },
      { name: "Biaya aplikasi", quantity: 1, totalPrice: 2000 }],
    subtotal: 50000, deliveryFee: 15000, deliveryDiscount: "(10.000)", discountAmount: 3000,
    paymentVoucher: 10000, grandTotal: 54000,
  }));
  expect(raw.items[2]).toMatchObject({ sharedFee: true, totalPrice: 5000 });
  expect(reconcileOcrResult(raw)).toMatchObject({ data: { draft: { grandTotal: 54000 },
    validation: { paymentVoucher: 10000, warnings: [] } } });
});

it("mempertahankan harga nol dan mengaitkan modifier tanpa harga pada induknya", () => {
  const raw = geminiReceiptRawSchema.parse(normalizeReceipt({ isReceipt: true, confidence: "high",
    items: [{ name: "Paket", totalPrice: "27,500", quantity: 1 }, { name: "No Add-On" },
      { name: "Gratis", totalPrice: 0, quantity: 1 }] }));
  expect(raw.items).toHaveLength(2);
  expect(raw.items[0]?.notes).toBe("No Add-On");
  expect(raw.confidence).toBe("high");
});
it("nota buram memberi draf yang masih bisa diperbaiki", () => {
  const raw = geminiReceiptRawSchema.parse(normalizeReceipt({ isReceipt: true, handwritten: true,
    confidence: "high", items: [{ name: "Kopi", quantity: 0, totalPrice: "?" }, null],
    grandTotal: "?" }));
  expect(raw.items[0]?.totalPrice).toBe(0);
  expect(raw.confidence).toBe("medium");
  expect(raw.warnings.length).toBeGreaterThan(0);
  expect(raw.grandTotal).toBeNull();
});
it("jangan menebak pajak inklusif tanpa label atau Net Sales yang cocok", () => {
  const raw = geminiReceiptRawSchema.parse(normalizeReceipt({ isReceipt:true, items:[
    {name:"Kopi",quantity:1,totalPrice:50000}], taxAmount: 5000, grandTotal:50000 }));
  expect(reconcileOcrResult(raw)).toMatchObject({data:{draft:{taxAmount:5000},
    validation:{hasGrandTotalMismatch:true,grandTotalDelta:5000}}});
});
