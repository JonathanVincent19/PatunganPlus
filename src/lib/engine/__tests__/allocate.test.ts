import { describe, expect, it } from "vitest";
import { allocateProportional } from "../allocate";
import { FinancialEngineError } from "../errors";

describe("allocateProportional (Largest Remainder Method)", () => {
  it("membagi Rp 10.000 ke 3 peserta sama rata menjadi [3334, 3333, 3333] secara deterministik", () => {
    const result = allocateProportional(10_000, [
      { id: "c", weight: 1 },
      { id: "a", weight: 1 },
      { id: "b", weight: 1 },
    ]);

    expect(result).toEqual({
      a: 3334,
      b: 3333,
      c: 3333,
    });
    expect(Object.values(result).reduce((acc, v) => acc + v, 0)).toBe(10_000);
  });

  it("membagi Rp 100.000 ke 7 peserta sama rata dengan selisih Rp 0", () => {
    const entries = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"].map((id) => ({
      id,
      weight: 1,
    }));
    const result = allocateProportional(100_000, entries);
    const values = Object.values(result);

    expect(values.filter((v) => v === 14286)).toHaveLength(5);
    expect(values.filter((v) => v === 14285)).toHaveLength(2);
    expect(values.reduce((acc, v) => acc + v, 0)).toBe(100_000);
  });

  it("membagi berbobot 2:1 pada Rp 100.000 menjadi 66.667 dan 33.333", () => {
    const result = allocateProportional(100_000, [
      { id: "a", weight: 2 },
      { id: "b", weight: 1 },
    ]);

    expect(result).toEqual({ a: 66_667, b: 33_333 });
  });

  it("mendukung pembagian total negatif (pembulatan POS negatif) tanpa -0", () => {
    const result = allocateProportional(-10, [
      { id: "b", weight: 1 },
      { id: "a", weight: 1 },
      { id: "c", weight: 1 },
    ]);

    expect(result).toEqual({ a: -4, b: -3, c: -3 });
    expect(Object.values(result).reduce((acc, v) => acc + v, 0)).toBe(-10);

    const zeroResult = allocateProportional(-0, [
      { id: "a", weight: 1 },
      { id: "b", weight: 0 },
    ]);
    expect(Object.is(zeroResult.a, 0)).toBe(true);
    expect(Object.is(zeroResult.b, 0)).toBe(true);
  });

  it("menangani peserta berbobot 0 saat peserta lain berbobot > 0", () => {
    const result = allocateProportional(50_000, [
      { id: "passive", weight: 0 },
      { id: "active", weight: 1 },
    ]);

    expect(result).toEqual({ passive: 0, active: 50_000 });
  });

  it("menggunakan tie-breaker bobot terbesar sebelum ID menaik", () => {
    // 1 dibagi bobot [1 (id: a), 2 (id: b), 1 (id: c)]:
    // totalWeight = 4, remainders: a=1, b=2, c=1 -> b menang sisa 1
    const result = allocateProportional(1, [
      { id: "a", weight: 1 },
      { id: "b", weight: 2 },
      { id: "c", weight: 1 },
    ]);
    expect(result).toEqual({ a: 0, b: 1, c: 0 });

    // Tie-breaker bobot menurun saat remainder sama:
    // total = 2, bobot a=1, b=2 -> remainders: (2*1)%3 = 2, (2*2)%3 = 1 -> a mendapat +1
    // Contoh remainder identik tapi bobot beda:
    // total = 3, weights: a=1, b=3, c=2 (W=6) -> 3*1%6=3, 3*3%6=3, 3*2%6=0 -> b dan a sama-sama rem 3, b menang karena bobot 3 > 1
    const tieWeight = allocateProportional(3, [
      { id: "a", weight: 1 },
      { id: "b", weight: 3 },
      { id: "c", weight: 2 },
    ]);
    expect(tieWeight).toEqual({ a: 0, b: 2, c: 1 });
  });

  it("menangani nominal besar IDR Rp 50.000.000 ke 20 peserta tanpa overflow atau selisih", () => {
    const entries = Array.from({ length: 20 }, (_, i) => ({
      id: `p${String(i + 1).padStart(2, "0")}`,
      weight: (i + 1) * 13_579,
    }));
    const result = allocateProportional(50_000_000, entries);
    const sum = Object.values(result).reduce((acc, v) => acc + v, 0);
    expect(sum).toBe(50_000_000);
  });

  it("deterministik terhadap pengacakan urutan array input", () => {
    const forward = allocateProportional(25_001, [
      { id: "x", weight: 300 },
      { id: "y", weight: 300 },
      { id: "z", weight: 400 },
    ]);
    const reversed = allocateProportional(25_001, [
      { id: "z", weight: 400 },
      { id: "y", weight: 300 },
      { id: "x", weight: 300 },
    ]);

    expect(forward).toEqual(reversed);
  });

  it("menangani total 0 ketika entries kosong atau semua bobot 0", () => {
    expect(allocateProportional(0, [])).toEqual({});
    expect(
      allocateProportional(0, [
        { id: "a", weight: 0 },
        { id: "b", weight: 0 },
      ]),
    ).toEqual({ a: 0, b: 0 });
  });

  it("melempar FinancialEngineError untuk input ilegal", () => {
    expect(() => allocateProportional(1000.5, [{ id: "a", weight: 1 }])).toThrow(
      FinancialEngineError,
    );
    expect(() => allocateProportional(Number.NaN, [{ id: "a", weight: 1 }])).toThrow(
      FinancialEngineError,
    );
    expect(() => allocateProportional(Number.POSITIVE_INFINITY, [{ id: "a", weight: 1 }])).toThrow(
      FinancialEngineError,
    );
    expect(() => allocateProportional(100, [])).toThrow(FinancialEngineError);
    expect(() =>
      allocateProportional(100, [
        { id: "a", weight: 0 },
        { id: "b", weight: 0 },
      ]),
    ).toThrow(FinancialEngineError);
    expect(() =>
      allocateProportional(100, [
        { id: "a", weight: 1 },
        { id: "a", weight: 2 },
      ]),
    ).toThrow(FinancialEngineError);
    expect(() => allocateProportional(100, [{ id: "a", weight: -1 }])).toThrow(
      FinancialEngineError,
    );
  });
});
