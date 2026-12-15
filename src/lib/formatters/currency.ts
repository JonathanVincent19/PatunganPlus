/**
 * Memformat nominal integer Rupiah (IDR) dengan pemisah ribuan titik dan spasi ASCII.
 * Contoh: 45000 -> "Rp 45.000", -15000 -> "-Rp 15.000", 0 -> "Rp 0".
 */
export function formatRupiah(amount: number): string {
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError(`Nominal Rupiah harus berupa safe integer, diterima: ${String(amount)}`);
  }

  const isNegative = amount < 0;
  const digits = Math.abs(amount).toString();
  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  return isNegative ? `-Rp ${formatted}` : `Rp ${formatted}`;
}
