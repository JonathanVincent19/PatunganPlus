import { describe, expect, it } from "vitest";
import { formatRupiah } from "../currency";

describe("formatRupiah", () => {
  it("memformat nol dan angka positif dengan pemisah titik ribuan", () => {
    expect(formatRupiah(0)).toBe("Rp 0");
    expect(formatRupiah(500)).toBe("Rp 500");
    expect(formatRupiah(45000)).toBe("Rp 45.000");
    expect(formatRupiah(1250000)).toBe("Rp 1.250.000");
  });

  it("memformat nominal negatif dengan prefix minus di depan Rp", () => {
    expect(formatRupiah(-3)).toBe("-Rp 3");
    expect(formatRupiah(-15000)).toBe("-Rp 15.000");
    expect(formatRupiah(-0)).toBe("Rp 0");
  });

  it("menolak float, NaN, dan Infinity", () => {
    expect(() => formatRupiah(1000.5)).toThrow(RangeError);
    expect(() => formatRupiah(Number.NaN)).toThrow(RangeError);
    expect(() => formatRupiah(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
