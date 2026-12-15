import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitStoreForTests } from "@/lib/security/rate-limit";
import { MAX_UPLOAD_BODY_BYTES } from "@/lib/security/request-size";

const mocks = vi.hoisted(() => ({ extract: vi.fn(), getRoomBySlug: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/room-queries", () => ({ getRoomBySlug: mocks.getRoomBySlug }));
vi.mock("@/lib/ocr/gemini-client", () => ({
  extractReceiptWithGemini: mocks.extract,
  OcrClientError: class OcrClientError extends Error {
    code = "OCR_UNAVAILABLE";
  },
}));

import { POST } from "../../ocr/route";

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimitStoreForTests();
});

describe("POST /api/ocr", () => {
  it("menolak body besar sebelum membaca form dan tanpa memanggil Gemini", async () => {
    const formData = vi.fn();
    const request = {
      headers: new Headers({
        "x-forwarded-for": "203.0.113.40",
        "content-length": String(MAX_UPLOAD_BODY_BYTES + 1),
      }),
      formData,
    } as unknown as Request;
    const response = await POST(request);
    expect(response.status).toBe(413);
    expect(formData).not.toHaveBeenCalled();
    expect(mocks.extract).not.toHaveBeenCalled();
  });
});
