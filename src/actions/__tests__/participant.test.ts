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

import { deleteParticipantAction, upsertParticipantAction } from "../participant";

const RANI_ID = "11111111-1111-4111-8111-111111111111";
const BUDI_ID = "22222222-2222-4222-8222-222222222222";

const rani = { id: RANI_ID, name: "Rani", payment_method: "BCA", payment_account: "123" };
const budi = { id: BUDI_ID, name: "Budi", payment_method: null, payment_account: null };

/** Panggilan pertama: daftar peserta. Panggilan kedua: insert/update. */
function mockRoster(rows: unknown[], writeResult: Record<string, unknown> = { error: null }) {
  mocks.from
    .mockReturnValueOnce(queryResult({ data: rows, error: null }))
    .mockReturnValueOnce(queryResult(writeResult));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.from.mockReset();
  resetRateLimitStoreForTests();
  mocks.getRoomBySlug.mockResolvedValue(ROOM);
});

describe("upsertParticipantAction: batas dan error", () => {
  it("menolak peserta baru saat room sudah berisi 50 peserta", async () => {
    const rows = Array.from({ length: 50 }, (_, i) => ({ ...budi, id: `id-${i}`, name: `P${i}` }));
    mocks.from.mockReturnValue(queryResult({ data: rows, error: null }));
    const result = await upsertParticipantAction({ roomSlug: ROOM.slug, name: "Baru" });
    expect(result).toMatchObject({ ok: false, code: "LIMIT_REACHED" });
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });

  it("menambah peserta ke-50 (batas belum terlampaui)", async () => {
    const rows = Array.from({ length: 49 }, (_, i) => ({ ...budi, id: `id-${i}`, name: `P${i}` }));
    mockRoster(rows, { data: { id: "new-id" }, error: null });
    const result = await upsertParticipantAction({ roomSlug: ROOM.slug, name: "Baru" });
    expect(result).toEqual({
      ok: true,
      data: { participantId: "new-id", avatarColor: "amber" },
    });
  });

  it("gagal aman jika daftar peserta tidak bisa dimuat", async () => {
    mocks.from.mockReturnValue(queryResult({ data: null, error: { message: "boom" } }));
    const result = await upsertParticipantAction({ roomSlug: ROOM.slug, name: "Baru" });
    expect(result).toMatchObject({ ok: false, code: "DB_ERROR" });
  });
});

describe("upsertParticipantAction: nama ganda", () => {
  it("menolak nama yang sama walau beda huruf kapital, spasi, atau tanda baca", async () => {
    for (const name of ["rani", " RANI ", "Ra-ni", "Rání"]) {
      mocks.from.mockReset();
      mockRoster([rani, budi]);
      const result = await upsertParticipantAction({ roomSlug: ROOM.slug, name, asSelf: true });
      expect(result, name).toMatchObject({ ok: false, code: "DUPLICATE_NAME" });
    }
  });

  it("menerima nama yang dibedakan", async () => {
    mockRoster([rani], { data: { id: "new-id" }, error: null });
    const result = await upsertParticipantAction({
      roomSlug: ROOM.slug,
      name: "Rani S",
      asSelf: true,
    });
    expect(result.ok).toBe(true);
  });

  it("menolak ganti nama menjadi nama peserta lain", async () => {
    mockRoster([rani, budi]);
    const result = await upsertParticipantAction({
      roomSlug: ROOM.slug,
      participantId: BUDI_ID,
      actorParticipantId: BUDI_ID,
      name: "rani",
    });
    expect(result).toMatchObject({ ok: false, code: "DUPLICATE_NAME" });
  });

  it("mengizinkan mengganti huruf kapital nama sendiri", async () => {
    mockRoster([rani, budi]);
    const result = await upsertParticipantAction({
      roomSlug: ROOM.slug,
      participantId: BUDI_ID,
      actorParticipantId: BUDI_ID,
      name: "BUDI",
    });
    expect(result).toEqual({ ok: true, data: { participantId: BUDI_ID } });
  });
});

describe("upsertParticipantAction: rekening hanya oleh pemiliknya", () => {
  it("menolak menambah orang lain beserta rekening", async () => {
    const result = await upsertParticipantAction({
      roomSlug: ROOM.slug,
      name: "Sari",
      paymentMethod: "BCA",
      paymentAccount: "999",
    });
    expect(result).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("menerima gabung sebagai diri sendiri beserta rekening", async () => {
    mockRoster([rani], { data: { id: "new-id" }, error: null });
    const result = await upsertParticipantAction({
      roomSlug: ROOM.slug,
      name: "Sari",
      paymentMethod: "BCA",
      paymentAccount: "999",
      asSelf: true,
    });
    expect(result.ok).toBe(true);
  });

  it("menolak mengubah rekening orang lain", async () => {
    mockRoster([rani, budi]);
    const result = await upsertParticipantAction({
      roomSlug: ROOM.slug,
      participantId: RANI_ID,
      actorParticipantId: BUDI_ID,
      name: "Rani",
      paymentMethod: "BCA",
      paymentAccount: "000",
    });
    expect(result).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });

  it("menolak mengubah rekening tanpa identitas", async () => {
    mockRoster([rani]);
    const result = await upsertParticipantAction({
      roomSlug: ROOM.slug,
      participantId: RANI_ID,
      name: "Rani",
      paymentMethod: null,
      paymentAccount: null,
    });
    expect(result).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });

  it("mengizinkan orang lain mengganti nama tanpa mengubah rekening", async () => {
    mockRoster([rani, budi]);
    const result = await upsertParticipantAction({
      roomSlug: ROOM.slug,
      participantId: RANI_ID,
      actorParticipantId: BUDI_ID,
      name: "Rani Putri",
      paymentMethod: " BCA ",
      paymentAccount: "123",
    });
    expect(result).toEqual({ ok: true, data: { participantId: RANI_ID } });
  });

  it("mengizinkan pemilik mengubah rekeningnya sendiri", async () => {
    mockRoster([rani, budi]);
    const result = await upsertParticipantAction({
      roomSlug: ROOM.slug,
      participantId: BUDI_ID,
      actorParticipantId: BUDI_ID,
      name: "Budi",
      paymentMethod: "GoPay",
      paymentAccount: "0812",
    });
    expect(result).toEqual({ ok: true, data: { participantId: BUDI_ID } });
  });

  it("menolak mengedit peserta yang tidak ada di room", async () => {
    mockRoster([rani]);
    const result = await upsertParticipantAction({
      roomSlug: ROOM.slug,
      participantId: BUDI_ID,
      actorParticipantId: BUDI_ID,
      name: "Budi",
    });
    expect(result).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });
});

describe("deleteParticipantAction", () => {
  it("menolak menghapus peserta terakhir agar room tetap memiliki minimal 1 peserta", async () => {
    mocks.assertParticipantInRoom.mockResolvedValue(true);
    mocks.from
      .mockReturnValueOnce(queryResult({ count: 0, error: null }))
      .mockReturnValueOnce(queryResult({ count: 1, error: null }));
    const result = await deleteParticipantAction({
      roomSlug: ROOM.slug,
      participantId: RANI_ID,
    });
    expect(result).toMatchObject({ ok: false, code: "MIN_PARTICIPANTS" });
  });

  it("mengizinkan menghapus peserta ke-2 jika bukan pembayar struk", async () => {
    mocks.assertParticipantInRoom.mockResolvedValue(true);
    mocks.from
      .mockReturnValueOnce(queryResult({ count: 0, error: null }))
      .mockReturnValueOnce(queryResult({ count: 2, error: null }))
      .mockReturnValueOnce(queryResult({ error: null }));
    const result = await deleteParticipantAction({
      roomSlug: ROOM.slug,
      participantId: RANI_ID,
    });
    expect(result).toEqual({
      ok: true,
      data: { participantId: RANI_ID },
    });
  });
});

it("tamu tidak bisa menghapus peserta dan Host tidak bisa menghapus pemilik Room", async () => {
  for (const hostVerified of [false, true]) {
    mocks.getRoomBySlug.mockResolvedValue({...ROOM, ownerId:RANI_ID, hostVerified});
    const result = await deleteParticipantAction({roomSlug:ROOM.slug,participantId:hostVerified ? RANI_ID : BUDI_ID});
    expect(result).toMatchObject({ok:false,code:"FORBIDDEN"});
  }
  expect(mocks.assertParticipantInRoom).not.toHaveBeenCalled();
});

it("menolak tamu yang mengaku sebagai pemilik saat mengubah profil Host", async () => {
  mocks.getRoomBySlug.mockResolvedValue({ ...ROOM, ownerId: RANI_ID, hostVerified: false });
  mockRoster([rani, budi]);
  const result = await upsertParticipantAction({
    roomSlug: ROOM.slug, participantId: RANI_ID, actorParticipantId: RANI_ID, name: "Baru",
  });
  expect(result).toMatchObject({ ok: false, code: "FORBIDDEN" });
  expect(mocks.from).toHaveBeenCalledTimes(1);
});
