import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitStoreForTests } from "@/lib/security/rate-limit";
import { MAX_UPLOAD_BODY_BYTES } from "@/lib/security/request-size";
import { ROOM } from "@/test-utils/supabase-mock";

const mocks = vi.hoisted(() => ({
  getRoomBySlug: vi.fn(),
  prune: vi.fn(),
  upload: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdmin: () => ({ rpc: mocks.rpc, storage: { from: () => ({ upload: mocks.upload }) } }),
}));
vi.mock("@/lib/supabase/room-queries", () => ({ getRoomBySlug: mocks.getRoomBySlug }));
vi.mock("@/lib/supabase/receipt-storage", () => ({
  RECEIPT_BUCKET: "receipts",
  pruneOrphanReceiptsAndCount: mocks.prune,
}));

import { POST } from "../receipts/route";

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

function fakeRequest(options: { contentLength?: number; file?: File | null } = {}) {
  const formData = vi.fn(async () => {
    const form = new FormData();
    if (options.file !== null) {
      form.set("image", options.file ?? new File([JPEG_BYTES], "s.jpg", { type: "image/jpeg" }));
    }
    return form;
  });
  const headers = new Headers({ "x-forwarded-for": "203.0.113.9" });
  if (options.contentLength !== undefined) {
    headers.set("content-length", String(options.contentLength));
  }
  return { request: { headers, formData } as unknown as Request, formData };
}

const context = { params: Promise.resolve({ slug: ROOM.slug }) };

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimitStoreForTests();
  mocks.getRoomBySlug.mockResolvedValue(ROOM);
  mocks.prune.mockResolvedValue(3);
  mocks.upload.mockResolvedValue({ error: null });
});

describe("POST /api/rooms/[slug]/receipts", () => {
  it("menghentikan upload jika cleanup sudah mengunci Room", async () => {
    mocks.getRoomBySlug.mockResolvedValueOnce({ ...ROOM, expiresAt: new Date().toISOString() });
    mocks.rpc.mockResolvedValueOnce({ data: false, error: null });
    const response = await POST(fakeRequest().request, context);
    expect(response.status).toBe(410);
    expect(mocks.rpc).toHaveBeenCalledWith("hold_room_for_upload", { p_room_id: ROOM.id });
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("menolak body yang menyatakan ukuran terlalu besar tanpa membacanya", async () => {
    const { request, formData } = fakeRequest({ contentLength: MAX_UPLOAD_BODY_BYTES + 1 });
    const response = await POST(request, context);
    expect(response.status).toBe(413);
    expect(formData).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("menolak upload saat kuota 100 foto per room tercapai", async () => {
    mocks.prune.mockResolvedValue(100);
    const { request, formData } = fakeRequest({ contentLength: 1_000 });
    const response = await POST(request, context);
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("RECEIPT_QUOTA_REACHED");
    expect(formData).not.toHaveBeenCalled();
  });

  it("tetap mengunggah jika penyimpanan tidak bisa dihitung", async () => {
    mocks.prune.mockResolvedValue(null);
    const { request } = fakeRequest({ contentLength: 1_000 });
    const response = await POST(request, context);
    expect(response.status).toBe(200);
  });

  it("mengunggah ke folder room dengan nama <uuid>.<ext>", async () => {
    const { request } = fakeRequest({ contentLength: 1_000 });
    const response = await POST(request, context);
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.data.path).toMatch(
      new RegExp(`^${ROOM.id}/[0-9a-f-]{36}\\.jpg$`),
    );
    expect(mocks.upload).toHaveBeenCalledWith(
      body.data.path,
      expect.any(Buffer),
      expect.objectContaining({ contentType: "image/jpeg", upsert: false }),
    );
  });

  it("menolak file yang bukan gambar", async () => {
    const { request } = fakeRequest({
      file: new File([new Uint8Array([1, 2, 3, 4])], "x.jpg", { type: "image/jpeg" }),
    });
    const response = await POST(request, context);
    expect(response.status).toBe(400);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("menolak slug yang tidak valid sebelum query database", async () => {
    const { request } = fakeRequest();
    const response = await POST(request, { params: Promise.resolve({ slug: "../x" }) });
    expect(response.status).toBe(400);
    expect(mocks.getRoomBySlug).not.toHaveBeenCalled();
  });

  it("membatasi laju per IP", async () => {
    let lastStatus = 0;
    for (let i = 0; i < 16; i += 1) {
      const { request } = fakeRequest({ contentLength: 1_000 });
      lastStatus = (await POST(request, context)).status;
    }
    expect(lastStatus).toBe(429);
  });
});
