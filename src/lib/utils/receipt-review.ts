import type { BillRecord } from "@/lib/supabase/types";

export function isSharedFee(name: string) {
  return /\b(ongkir|ongkos kirim|biaya (?:antar|kirim|aplikasi|pemesanan|pengiriman|kemasan|bungkus)|delivery fee|platform fee|packaging|takeaway charge|reusable bag|kantong (?:plastik|belanja)|paper bag)\b/i.test(name);
}

type Receipt = Pick<BillRecord, "title" | "grandTotal"> & {
  items: readonly Pick<BillRecord["items"][number], "name" | "quantity" | "totalPrice">[];
};

export function receiptFingerprint(bill: Receipt) {
  const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  return JSON.stringify([normalize(bill.title), bill.grandTotal,
    bill.items.map(i => JSON.stringify([normalize(i.name), i.quantity, i.totalPrice])).sort()]);
}
