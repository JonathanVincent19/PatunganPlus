export type FinancialEngineErrorCode =
  | "INVALID_INTEGER"
  | "NEGATIVE_AMOUNT"
  | "INVALID_QUANTITY"
  | "INVALID_SHARE_COUNT"
  | "DUPLICATE_ID"
  | "ZERO_WEIGHT"
  | "DISCOUNT_EXCEEDS_TOTAL"
  | "SUBTOTAL_MISMATCH"
  | "GRAND_TOTAL_MISMATCH"
  | "UNKNOWN_PARTICIPANT"
  | "UNBALANCED_LEDGER"
  | "EMPTY_ENTRIES";

/**
 * Error domain terstruktur untuk seluruh validasi dan invariant engine finansial.
 */
export class FinancialEngineError extends Error {
  readonly code: FinancialEngineErrorCode;

  constructor(code: FinancialEngineErrorCode, message: string) {
    super(message);
    this.name = "FinancialEngineError";
    this.code = code;
  }
}

/**
 * Memastikan nilai adalah integer aman (Number.isSafeInteger).
 */
export function assertSafeInteger(value: number, fieldName: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new FinancialEngineError(
      "INVALID_INTEGER",
      `${fieldName} harus berupa integer aman, diterima: ${String(value)}`,
    );
  }
  return value === 0 ? 0 : value;
}

/**
 * Memastikan nilai adalah integer aman >= 0.
 */
export function assertNonNegativeInteger(value: number, fieldName: string): number {
  const safe = assertSafeInteger(value, fieldName);
  if (safe < 0) {
    throw new FinancialEngineError(
      "NEGATIVE_AMOUNT",
      `${fieldName} tidak boleh bernilai negatif, diterima: ${safe}`,
    );
  }
  return safe;
}

/**
 * Memastikan nilai adalah integer aman >= 1 dengan kode error spesifik.
 */
export function assertPositiveInteger(
  value: number,
  fieldName: string,
  code: FinancialEngineErrorCode = "INVALID_INTEGER",
): number {
  const safe = assertSafeInteger(value, fieldName);
  if (safe < 1) {
    throw new FinancialEngineError(
      code,
      `${fieldName} harus berupa integer >= 1, diterima: ${safe}`,
    );
  }
  return safe;
}
