import { describe, expect, it } from "vitest";
import { isReceiptPathForRoom, saveBillSchema } from "../bill";
import { MAX_BILL_GRAND_TOTAL, MAX_ROUNDING_ABS, MAX_RUPIAH_FIELD } from "../limits";

const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";
const UUID_C = "33333333-3333-4333-8333-333333333333";
const SLUG = "bukber-tim-abc123def456";

function billInput(overrides: Record<string, unknown> = {}) {
  return {
    roomSlug: SLUG,
    paidByParticipantId: UUID_A,
    title: "Makan",
    taxAmount: 0,
    serviceCharge: 0,
    discountAmount: 0,
    roundingAdjustment: 0,
    items: [{ name: "Kopi", quantity: 1, unitPrice: 10_000, totalPrice: 10_000 }],
    ...overrides,
  };
}

describe("batas nominal saveBillSchema", () => {
  it("menerima nominal tepat di batas per field", () => {
    const result = saveBillSchema.safeParse(
      billInput({
        items: [
          { name: "Villa", quantity: 1, unitPrice: MAX_RUPIAH_FIELD, totalPrice: MAX_RUPIAH_FIELD },
        ],
        roundingAdjustment: MAX_ROUNDING_ABS,
      }),
    );
    expect(result.success).toBe(true);
  });

  it("menolak nominal di atas batas per field", () => {
    const item = { name: "X", quantity: 1, unitPrice: 1, totalPrice: MAX_RUPIAH_FIELD + 1 };
    expect(saveBillSchema.safeParse(billInput({ items: [item] })).success).toBe(false);
    expect(
      saveBillSchema.safeParse(billInput({ taxAmount: MAX_RUPIAH_FIELD + 1 })).success,
    ).toBe(false);
    expect(
      saveBillSchema.safeParse(billInput({ roundingAdjustment: MAX_ROUNDING_ABS + 1 })).success,
    ).toBe(false);
    expect(
      saveBillSchema.safeParse(billInput({ roundingAdjustment: -MAX_ROUNDING_ABS - 1 })).success,
    ).toBe(false);
  });

  it("menolak total yang melewati Number.MAX_SAFE_INTEGER walau tiap field valid", () => {
    const items = Array.from({ length: 200 }, () => ({
      name: "X",
      quantity: 1,
      unitPrice: Number.MAX_SAFE_INTEGER,
      totalPrice: Number.MAX_SAFE_INTEGER,
    }));
    expect(saveBillSchema.safeParse(billInput({ items })).success).toBe(false);
  });

  it("menolak grand total di atas batas per struk", () => {
    const itemCount = MAX_BILL_GRAND_TOTAL / MAX_RUPIAH_FIELD + 1;
    const items = Array.from({ length: itemCount }, () => ({
      name: "X",
      quantity: 1,
      unitPrice: MAX_RUPIAH_FIELD,
      totalPrice: MAX_RUPIAH_FIELD,
    }));
    expect(saveBillSchema.safeParse(billInput({ items })).success).toBe(false);
  });

  it("menolak ID item duplikat", () => {
    const item = { id: UUID_B, name: "A", quantity: 1, unitPrice: 1_000, totalPrice: 1_000 };
    const result = saveBillSchema.safeParse(
      billInput({ billId: UUID_C, items: [item, { ...item, name: "B" }] }),
    );
    expect(result.success).toBe(false);
  });

  it("menerima item dengan ID berbeda atau tanpa ID", () => {
    const result = saveBillSchema.safeParse(
      billInput({
        billId: UUID_C,
        items: [
          { id: UUID_B, name: "A", quantity: 1, unitPrice: 1_000, totalPrice: 1_000 },
          { name: "B", quantity: 1, unitPrice: 1_000, totalPrice: 1_000 },
          { name: "C", quantity: 1, unitPrice: 1_000, totalPrice: 1_000 },
        ],
      }),
    );
    expect(result.success).toBe(true);
  });
});

describe("isReceiptPathForRoom", () => {
  const ROOM_ID = UUID_A;
  const FILE = `${UUID_B}.jpg`;

  it("menerima path <room.id>/<uuid>.<ext>", () => {
    expect(isReceiptPathForRoom(`${ROOM_ID}/${FILE}`, ROOM_ID)).toBe(true);
    expect(isReceiptPathForRoom(`${ROOM_ID}/${UUID_B}.webp`, ROOM_ID)).toBe(true);
  });

  it("menolak room lain, traversal, path ter-encode, dan segmen tambahan", () => {
    expect(isReceiptPathForRoom(`${UUID_C}/${FILE}`, ROOM_ID)).toBe(false);
    expect(isReceiptPathForRoom(`${ROOM_ID}/../${UUID_C}/${FILE}`, ROOM_ID)).toBe(false);
    expect(isReceiptPathForRoom(`${ROOM_ID}/%2e%2e/${UUID_C}/${FILE}`, ROOM_ID)).toBe(false);
    expect(isReceiptPathForRoom(`${ROOM_ID}/sub/${FILE}`, ROOM_ID)).toBe(false);
    expect(isReceiptPathForRoom(`${ROOM_ID}/${UUID_B}.exe`, ROOM_ID)).toBe(false);
    expect(isReceiptPathForRoom(`${ROOM_ID}/${FILE}\n`, ROOM_ID)).toBe(false);
    expect(isReceiptPathForRoom(ROOM_ID, ROOM_ID)).toBe(false);
  });
});
