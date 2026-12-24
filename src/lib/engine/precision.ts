/** Sen hanya untuk struk pecahan. Saldo, transfer dan kolom lama tetap Rupiah utuh. */
export interface SenCharges {
  taxAmount: number;
  serviceCharge: number;
  discountAmount: number;
  roundingAdjustment: number;
}

export interface SenPrices {
  unitPriceSen?: number;
  totalPriceSen?: number;
}

export function wholeIdr(sen: number) {
  const amount = Math.floor((Math.abs(sen) + 50) / 100);
  return sen < 0 && amount ? -amount : amount;
}

export function projectPrices(unitPriceSen: number, totalPriceSen: number) {
  return {
    unitPrice: wholeIdr(unitPriceSen),
    totalPrice: wholeIdr(totalPriceSen),
    ...(unitPriceSen % 100 || totalPriceSen % 100 ? { unitPriceSen, totalPriceSen } : {}),
  };
}

export function exactSubtotal(items: readonly { totalPrice: number; totalPriceSen?: number }[]) {
  return items.reduce((sum, i) => sum + (i.totalPriceSen ?? i.totalPrice * 100), 0);
}

// Selisih konversi hanya masuk kolom kompatibilitas. POS asli tetap terpisah di sen.
export function projectCharges(items: readonly (SenPrices & {totalPrice:number})[], sen: SenCharges) {
  const subtotal = items.reduce((sum, i) => sum + i.totalPrice, 0);
  const taxAmount = wholeIdr(sen.taxAmount);
  const serviceCharge = wholeIdr(sen.serviceCharge);
  const discountAmount = Math.min(wholeIdr(sen.discountAmount), subtotal + taxAmount + serviceCharge);
  const grandTotal = wholeIdr(exactSubtotal(items) + sen.taxAmount + sen.serviceCharge
    - sen.discountAmount + sen.roundingAdjustment);
  return {
    subtotal, taxAmount, serviceCharge, discountAmount, grandTotal,
    roundingAdjustment: grandTotal - subtotal - taxAmount - serviceCharge + discountAmount,
    sen: items.some(i => i.totalPriceSen != null || i.unitPriceSen != null) ||
      Object.values(sen).some(v => v % 100) ? sen : undefined,
  };
}
