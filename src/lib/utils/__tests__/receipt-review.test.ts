import { expect, it } from "vitest";
import { isSharedFee, receiptFingerprint } from "../receipt-review";

it("mengenali biaya bersama tanpa menyamakan menu paket dengan kemasan", () => {
  for (const name of ["Ongkir", "Biaya aplikasi", "Reusable bag", "Takeaway charge"]) {
    expect(isSharedFee(name)).toBe(true);
  }
  expect(isSharedFee("Paket Ayam")).toBe(false);
});
it("membandingkan seluruh baris meski urutan berubah", () => {
  const items = ["A", "B"].map(name => ({ name, totalPrice: 10000, quantity: 1 }));
  const bill = { title: " McD ", grandTotal: 20000, items };
  expect(receiptFingerprint(bill)).toBe(receiptFingerprint({ ...bill, title: "mcd", items: [...items].reverse() }));
  expect(receiptFingerprint(bill)).not.toBe(receiptFingerprint({ ...bill, items: items.slice(1) }));
});
