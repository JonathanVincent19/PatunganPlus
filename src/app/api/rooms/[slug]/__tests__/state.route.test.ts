import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitStoreForTests } from "@/lib/security/rate-limit";
import { ROOM } from "@/test-utils/supabase-mock";

const mocks = vi.hoisted(() => ({ getRoomSnapshotBySlug: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/room-queries", () => ({
  getRoomSnapshotBySlug: mocks.getRoomSnapshotBySlug,
}));

import { GET } from "../state/route";

function request(ip = "203.0.113.20") {
  return new Request("http://localhost/api", { headers: { "x-forwarded-for": ip } });
}
const context = (slug: string) => ({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimitStoreForTests();
  mocks.getRoomSnapshotBySlug.mockResolvedValue({ room: ROOM, participants: [], bills: [] });
});

describe("GET /api/rooms/[slug]/state", () => {
  it("mengembalikan snapshot untuk slug valid", async () => {
    const response = await GET(request(), context(ROOM.slug));
    expect(response.status).toBe(200);
  });

  it("menolak slug tidak valid tanpa query database", async () => {
    const response = await GET(request(), context("BAD SLUG"));
    expect(response.status).toBe(400);
    expect(mocks.getRoomSnapshotBySlug).not.toHaveBeenCalled();
  });

  it("memberi 429 dengan Retry-After setelah 120 permintaan per IP", async () => {
    let limited: Response | null = null;
    for (let i = 0; i < 125 && !limited; i += 1) {
      const response = await GET(request(), context(ROOM.slug));
      if (response.status === 429) limited = response;
    }
    expect(limited?.status).toBe(429);
    expect(Number(limited?.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("menghitung batas per IP, bukan global", async () => {
    for (let i = 0; i < 125; i += 1) await GET(request("203.0.113.30"), context(ROOM.slug));
    const other = await GET(request("203.0.113.31"), context(ROOM.slug));
    expect(other.status).toBe(200);
  });
});
