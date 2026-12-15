import { beforeEach, describe, expect, it } from "vitest";
import {
  consumeRateLimit,
  extractClientIp,
  resetRateLimitStoreForTests,
} from "../rate-limit";

describe("rate-limit", () => {
  beforeEach(() => {
    resetRateLimitStoreForTests();
  });

  it("mengizinkan request di bawah batas dan menolak setelah melewati limit dalam window", () => {
    const baseNow = 1_700_000_000_000;

    const r1 = consumeRateLimit({ key: "ocr:ip:1.1.1.1", limit: 2, windowMs: 60_000, nowMs: baseNow });
    const r2 = consumeRateLimit({
      key: "ocr:ip:1.1.1.1",
      limit: 2,
      windowMs: 60_000,
      nowMs: baseNow + 5_000,
    });
    const r3 = consumeRateLimit({
      key: "ocr:ip:1.1.1.1",
      limit: 2,
      windowMs: 60_000,
      nowMs: baseNow + 10_000,
    });

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
    if (!r3.allowed) {
      expect(r3.retryAfterSeconds).toBe(50);
    }

    const afterWindow = consumeRateLimit({
      key: "ocr:ip:1.1.1.1",
      limit: 2,
      windowMs: 60_000,
      nowMs: baseNow + 60_001,
    });
    expect(afterWindow.allowed).toBe(true);
  });

  it("extractClientIp membaca IP pertama dari header proxy", () => {
    const h = new Headers({
      "x-forwarded-for": "203.0.113.10, 10.0.0.1",
    });
    expect(extractClientIp(h)).toBe("203.0.113.10");
    expect(extractClientIp(new Headers())).toBe("unknown");
  });
});
