import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitStoreForTests } from "@/lib/security/rate-limit";
import {
  FILE_UUID,
  OTHER_ROOM_ID,
  PAYER_ID,
  queryResult,
  ROOM,
} from "@/test-utils/supabase-mock";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  getRoomBySlug: vi.fn(),
  assertParticipantInRoom: vi.fn(),
  assertBillInRoom: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7" }),
}));
vi.mock("@/lib/supabase/broadcast", () => ({ broadcastRoomUpdate: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdmin: () => ({ from: mocks.from, rpc: mocks.rpc, storage: {} }),
}));
vi.mock("@/lib/supabase/room-queries", () => ({
  getRoomBySlug: mocks.getRoomBySlug,
  assertParticipantInRoom: mocks.assertParticipantInRoom,
  assertBillInRoom: mocks.assertBillInRoom,
}));

import { saveBillAction } from "../bill";

function input(overrides: Record<string, unknown> = {}) {
  return {
    roomSlug: ROOM.slug,
    paidByParticipantId: PAYER_ID,
    title: "Makan",
    taxAmount: 0,
    serviceCharge: 0,
    discountAmount: 0,
    roundingAdjustment: 0,
    items: [{ name: "Kopi", quantity: 1, unitPrice: 10_000, totalPrice: 10_000 }],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimitStoreForTests();
  mocks.getRoomBySlug.mockResolvedValue(ROOM);
  mocks.assertParticipantInRoom.mockResolvedValue(true);
  mocks.assertBillInRoom.mockResolvedValue(true);
  mocks.from.mockReturnValue(queryResult({ count: 3, error: null }));
  mocks.rpc.mockResolvedValue({ data: "new-bill-id", error: null });
});

describe("saveBillAction", () => {
  it("menyimpan struk valid dengan path foto milik room sendiri", async () => {
    const result = await saveBillAction(
      input({ receiptImagePath: `${ROOM.id}/${FILE_UUID}.jpg` }),
    );
    expect(result).toEqual({ ok: true, data: { billId: "new-bill-id" } });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "save_bill_atomic",
      expect.objectContaining({
        p_room_id: ROOM.id,
        p_receipt_image_path: `${ROOM.id}/${FILE_UUID}.jpg`,
        p_subtotal: 10_000,
        p_grand_total: 10_000,
      }),
    );
  });

  it("menolak path foto room lain tanpa memanggil database", async () => {
    const result = await saveBillAction(
      input({ receiptImagePath: `${OTHER_ROOM_ID}/${FILE_UUID}.jpg` }),
    );
    expect(result).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("menolak path ter-encode yang mencoba keluar dari folder room", async () => {
    const result = await saveBillAction(
      input({ receiptImagePath: `${ROOM.id}/%2e%2e/${OTHER_ROOM_ID}/${FILE_UUID}.jpg` }),
    );
    // Ditolak oleh validasi panjang atau oleh pola path, mana pun yang lebih dulu.
    expect(result.ok).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("menolak path dengan segmen ter-encode di dalam folder room", async () => {
    const result = await saveBillAction(
      input({ receiptImagePath: `${ROOM.id}/%2e%2e/${FILE_UUID}.jpg` }),
    );
    expect(result).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("menolak struk baru saat room sudah berisi 100 struk", async () => {
    mocks.from.mockReturnValue(queryResult({ count: 100, error: null }));
    const result = await saveBillAction(input());
    expect(result).toMatchObject({ ok: false, code: "LIMIT_REACHED" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("tidak menerapkan batas jumlah struk saat mengedit struk yang ada", async () => {
    mocks.from.mockReturnValue(queryResult({ count: 100, error: null }));
    const result = await saveBillAction(input({ billId: FILE_UUID }));
    expect(result.ok).toBe(true);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("menolak total yang melewati batas sebelum menyentuh database", async () => {
    const result = await saveBillAction(
      input({
        items: [
          { name: "X", quantity: 1, unitPrice: 1, totalPrice: Number.MAX_SAFE_INTEGER },
        ],
      }),
    );
    expect(result).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    expect(mocks.getRoomBySlug).not.toHaveBeenCalled();
  });

  it("membatasi laju per IP setelah 120 permintaan dalam semenit", async () => {
    let limited: unknown = null;
    for (let i = 0; i < 125; i += 1) {
      const result = await saveBillAction(input());
      if (!result.ok && result.code === "RATE_LIMITED") {
        limited = result;
        expect(i).toBe(120);
        break;
      }
    }
    expect(limited).not.toBeNull();
  });
});

it("menyimpan rincian paket, ongkir dan DP bersama dalam satu RPC", async () => {
  mocks.getRoomBySlug.mockResolvedValue({ ...ROOM, billEditHistory: [] });
  const additionalPayments = [{ participantId: FILE_UUID, amount: 1000 }];
  const result = await saveBillAction(input({
    additionalPayments,
    items: [
      { name: "Paket", quantity: 1, notes: "Tehbotol", unitPrice: 20000, totalPrice: 20000 },
      { name: "Ongkir", quantity: 1, sharedFee: true, unitPrice: 1000, totalPrice: 1000 },
    ],
  }));
  expect(result.ok).toBe(true);
  expect(mocks.rpc).toHaveBeenCalledWith("save_bill_details", expect.objectContaining({
    p_payments: additionalPayments,
    p_items: [expect.objectContaining({notes:"Tehbotol"}),expect.objectContaining({shared_fee:true})],
    p_bill: expect.objectContaining({grand_total:21000}),
  }));
});
it("menolak DP duplikat, melebihi tagihan atau seluruh item bebas pajak saat ada PB1", async () => {
  for (const override of [
    { additionalPayments: [{participantId:PAYER_ID, amount:100}] },
    { additionalPayments: [{participantId:FILE_UUID, amount:10000}] },
    { taxAmount: 10, items: [{ name: "Ongkir", sharedFee:true, quantity:1, unitPrice:500, totalPrice:500 }] },
  ]) expect((await saveBillAction(input(override))).ok).toBe(false);
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("meneruskan sen dan klaim draf baru ke transaksi yang sama", async () => {
  mocks.getRoomBySlug.mockResolvedValue({...ROOM, ownerId:null, billEditHistory:[]});
  const owners = [{participantId:PAYER_ID,shareCount:1}];
  const sen = {taxAmount:0,serviceCharge:0,discountAmount:0,roundingAdjustment:-33};
  const draft = input({sen, items:[{name:"Menit",quantity:1,unitPrice:983,totalPrice:983,
    unitPriceSen:98333,totalPriceSen:98333,splitOwners:owners}]});
  expect(await saveBillAction(draft)).toMatchObject({ok:true});
  expect(mocks.rpc).toHaveBeenCalledWith("save_bill_details", expect.objectContaining({
    p_claims:[{position:0,owners}],p_bill:expect.objectContaining({sen,grand_total:983}),
    p_items:[expect.objectContaining({unit_price_sen:98333,total_price_sen:98333})],
  }));
  expect(await saveBillAction({...draft,roundingAdjustment:1})).toMatchObject({ok:false,code:"VALIDATION_ERROR"});
});

it("menolak edit pecahan pada server lama sebelum ada dukungan sen", async () => {
  mocks.getRoomBySlug.mockResolvedValue({ ...ROOM, billEditRevision: FILE_UUID });
  const result = await saveBillAction(input({
    billId: FILE_UUID,
    expectedRevision: FILE_UUID,
    sen: { taxAmount: 25, serviceCharge: 0, discountAmount: 0, roundingAdjustment: -25 },
  }));
  expect(result).toMatchObject({ ok: false, error: expect.stringContaining("Draf tetap terbuka") });
  expect(mocks.rpc).not.toHaveBeenCalled();
});
