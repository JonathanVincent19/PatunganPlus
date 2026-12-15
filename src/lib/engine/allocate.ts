import { assertNonNegativeInteger, assertSafeInteger, FinancialEngineError } from "./errors";
import type { Rupiah, WeightedEntry } from "./types";

interface RemainderCandidate {
  id: string;
  weight: bigint;
  quotient: bigint;
  remainder: bigint;
}

/**
 * Membagi nominal integer `total` (positif, nol, atau negatif) secara proporsional
 * ke seluruh penerima menggunakan Largest Remainder Method berbasis `BigInt` (zero-float).
 *
 * Tie-breaker deterministik: `remainder` menurun -> `weight` menurun -> `id` menaik.
 * Invariant: jumlah seluruh nilai keluaran selalu sama persis dengan `total`.
 */
export function allocateProportional(
  total: Rupiah,
  entries: readonly WeightedEntry[],
): Record<string, Rupiah> {
  const safeTotal = assertSafeInteger(total, "total");
  const seenIds = new Set<string>();

  for (const entry of entries) {
    if (seenIds.has(entry.id)) {
      throw new FinancialEngineError(
        "DUPLICATE_ID",
        `ID penerima duplikat pada alokasi proporsional: ${entry.id}`,
      );
    }
    seenIds.add(entry.id);
    assertNonNegativeInteger(entry.weight, `weight(${entry.id})`);
  }

  if (entries.length === 0) {
    if (safeTotal !== 0) {
      throw new FinancialEngineError(
        "EMPTY_ENTRIES",
        "Tidak dapat mengalokasikan nominal non-nol ke daftar penerima kosong.",
      );
    }
    return {};
  }

  let totalWeight = 0n;
  for (const entry of entries) {
    totalWeight += BigInt(entry.weight);
  }

  if (totalWeight === 0n) {
    if (safeTotal !== 0) {
      throw new FinancialEngineError(
        "ZERO_WEIGHT",
        "Total bobot tidak boleh nol untuk alokasi nominal non-nol.",
      );
    }
    const zeroResult: Record<string, Rupiah> = {};
    for (const entry of entries) {
      zeroResult[entry.id] = 0;
    }
    return zeroResult;
  }

  if (safeTotal === 0) {
    const zeroResult: Record<string, Rupiah> = {};
    for (const entry of entries) {
      zeroResult[entry.id] = 0;
    }
    return zeroResult;
  }

  const isNegative = safeTotal < 0;
  const absTotal = BigInt(Math.abs(safeTotal));

  const candidates: RemainderCandidate[] = [];
  let allocatedBase = 0n;

  for (const entry of entries) {
    const weight = BigInt(entry.weight);
    const numerator = absTotal * weight;
    const quotient = numerator / totalWeight;
    const remainder = numerator % totalWeight;
    allocatedBase += quotient;
    candidates.push({
      id: entry.id,
      weight,
      quotient,
      remainder,
    });
  }

  const leftover = Number(absTotal - allocatedBase);
  const sorted = [...candidates].sort((a, b) => {
    if (a.remainder !== b.remainder) {
      return b.remainder > a.remainder ? 1 : -1;
    }
    if (a.weight !== b.weight) {
      return b.weight > a.weight ? 1 : -1;
    }
    return a.id < b.id ? -1 : 1;
  });

  for (let i = 0; i < leftover; i += 1) {
    const target = sorted[i];
    if (target) {
      target.quotient += 1n;
    }
  }

  const candidateMap = new Map<string, RemainderCandidate>();
  for (const candidate of candidates) {
    candidateMap.set(candidate.id, candidate);
  }

  const result: Record<string, Rupiah> = {};
  for (const entry of entries) {
    const candidate = candidateMap.get(entry.id);
    const rawNumber = Number(candidate?.quotient ?? 0n);
    const signed = isNegative ? -rawNumber : rawNumber;
    result[entry.id] = signed === 0 ? 0 : signed;
  }

  return result;
}
