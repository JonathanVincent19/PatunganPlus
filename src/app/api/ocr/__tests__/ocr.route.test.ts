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

it.each([[2, false, 200], [5, false, 400], [2, true, 400]])("memeriksa %i foto dan memanggil Gemini sekali jika valid", async (count, invalid, status) => {
  mocks.getRoomBySlug.mockResolvedValue({ id: "test" });
  mocks.extract.mockResolvedValue({ isReceipt: true, items: [], warnings: [], grandTotal: null,
    subtotal: null, taxAmount: 0, serviceCharge: 0, discountAmount: 0, roundingAdjustment: 0 });
  const body = new FormData();
  body.append("roomSlug", "room-test");
  for (let i = 0; i < count; i++) {
    body.append("image", new File([new Uint8Array(invalid && i === 1 ? [0] : [255,216,255])], "a.jpg", { type: "image/jpeg" }));
  }
  const res = await POST(new Request("http://localhost/api/ocr", { method: "POST", body }));
  expect(res.status).toBe(status);
  expect(mocks.extract).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
  if (status === 200) expect(mocks.extract.mock.calls[0]?.[0]).toHaveLength(2);
});
