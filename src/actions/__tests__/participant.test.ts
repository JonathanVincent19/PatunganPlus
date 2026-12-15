import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitStoreForTests } from "@/lib/security/rate-limit";
import { queryResult, ROOM } from "@/test-utils/supabase-mock";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  getRoomBySlug: vi.fn(),
  assertParticipantInRoom: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/supabase/broadcast", () => ({ broadcastRoomUpdate: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdmin: () => ({ from: mocks.from }),
}));
vi.mock("@/lib/supabase/room-queries", () => ({
  getRoomBySlug: mocks.getRoomBySlug,
  assertParticipantInRoom: mocks.assertParticipantInRoom,
}));

import { upsertParticipantAction } from "../participant";

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimitStoreForTests();
  mocks.getRoomBySlug.mockResolvedValue(ROOM);
});

describe("upsertParticipantAction", () => {
  it("menolak peserta baru saat room sudah berisi 50 peserta", async () => {
    mocks.from.mockReturnValue(queryResult({ count: 50, error: null }));
    const result = await upsertParticipantAction({ roomSlug: ROOM.slug, name: "Baru" });
    expect(result).toMatchObject({ ok: false, code: "LIMIT_REACHED" });
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });

  it("menambah peserta ke-50 (batas belum terlampaui)", async () => {
    mocks.from
      .mockReturnValueOnce(queryResult({ count: 49, error: null }))
      .mockReturnValueOnce(queryResult({ data: { id: "new-id" }, error: null }));
    const result = await upsertParticipantAction({ roomSlug: ROOM.slug, name: "Baru" });
    expect(result).toEqual({ ok: true, data: { participantId: "new-id" } });
  });

  it("gagal aman jika penghitungan peserta error", async () => {
    mocks.from.mockReturnValue(queryResult({ count: null, error: { message: "boom" } }));
    const result = await upsertParticipantAction({ roomSlug: ROOM.slug, name: "Baru" });
    expect(result).toMatchObject({ ok: false, code: "DB_ERROR" });
  });
});
