import { describe, expect, it } from "vitest";
import { parsePublicEnv, parseServerEnv } from "@/lib/env";
import { computeBillTotals, saveBillSchema } from "../bill";
import { setItemClaimSchema } from "../claim";
import { upsertParticipantSchema } from "../participant";
import { createRoomSchema } from "../room";
import { toggleSettlementPaidSchema } from "../settlement";

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111";
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222";
const VALID_UUID_3 = "33333333-3333-4333-8333-333333333333";
const VALID_SLUG = "bukber-tim-abc123def456";

describe("env parsers", () => {
  it("memvalidasi public & server env dan memakai default untuk nilai opsional", () => {
    const pub = parsePublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-123",
    });
    expect(pub.NEXT_PUBLIC_APP_URL).toBe("http://localhost:3000");

    const srv = parseServerEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key-123",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-secret",
    });
    expect(srv.GEMINI_OCR_MODEL).toBe("gemini-3.5-flash-lite");
    expect(srv.GEMINI_API_KEY).toBeUndefined();
  });

  it("melempar error deskriptif bila URL atau service role key kosong", () => {
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: "bukan-url",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      }),
    ).toThrow();
  });
});

describe("Zod domain validators", () => {
  it("createRoomSchema mengizinkan minimal 1 peserta, menolak 0 peserta & menormalisasi info rekening kosong menjadi null", () => {
    const soloOk = createRoomSchema.safeParse({
      title: "  Nongkrong  ",
      participants: [{ name: "Ani" }],
    });
    expect(soloOk.success).toBe(true);
    if (soloOk.success) {
      expect(soloOk.data.title).toBe("Nongkrong");
      expect(soloOk.data.participants[0]?.paymentMethod).toBeNull();
      expect(soloOk.data.participants[0]?.paymentAccount).toBeNull();
    }

    const ok = createRoomSchema.safeParse({
      title: "  Bukber Kantor  ",
      participants: [
        { name: "Ani", paymentMethod: "BCA", paymentAccount: "123456" },
        { name: "Budi", paymentMethod: " ", paymentAccount: "" },
      ],
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.title).toBe("Bukber Kantor");
      expect(ok.data.participants[1]?.paymentMethod).toBeNull();
      expect(ok.data.participants[1]?.paymentAccount).toBeNull();
    }

    const tooFew = createRoomSchema.safeParse({
      title: "Kosong",
      participants: [],
    });
    expect(tooFew.success).toBe(false);
  });

  it("createRoomSchema hanya menerima rekening pembuat room dan menolak nama yang sama", () => {
    const friendWithAccount = createRoomSchema.safeParse({
      title: "Bukber",
      participants: [
        { name: "Ani", paymentMethod: "BCA", paymentAccount: "123" },
        { name: "Budi", paymentMethod: "GoPay", paymentAccount: "0812" },
      ],
    });
    expect(friendWithAccount.success).toBe(false);

    for (const duplicate of ["ani", " ANI ", "A-ni"]) {
      const result = createRoomSchema.safeParse({
        title: "Bukber",
        participants: [{ name: "Ani" }, { name: duplicate }],
      });
      expect(result.success, duplicate).toBe(false);
    }

    const distinct = createRoomSchema.safeParse({
      title: "Bukber",
      participants: [{ name: "Ani" }, { name: "Ani S" }, { name: "  Budi   Santoso " }],
    });
    expect(distinct.success).toBe(true);
    if (distinct.success) {
      expect(distinct.data.participants[2]?.name).toBe("Budi Santoso");
    }
  });

  it("saveBillSchema mengizinkan voucher 100% (grandTotal = 0) dan menolak diskon melebihi batas", () => {
    const voucher100 = saveBillSchema.safeParse({
      roomSlug: VALID_SLUG,
      paidByParticipantId: VALID_UUID_1,
      title: "Promo 100%",
      taxAmount: 5_000,
      serviceCharge: 0,
      discountAmount: 55_000,
      roundingAdjustment: 0,
      items: [{ name: "Paket", quantity: 1, unitPrice: 50_000, totalPrice: 50_000 }],
    });
    expect(voucher100.success).toBe(true);
    if (voucher100.success) {
      expect(computeBillTotals(voucher100.data).grandTotal).toBe(0);
    }

    const overDiscount = saveBillSchema.safeParse({
      roomSlug: VALID_SLUG,
      paidByParticipantId: VALID_UUID_1,
      title: "Over Discount",
      taxAmount: 5_000,
      serviceCharge: 0,
      discountAmount: 55_001,
      roundingAdjustment: 0,
      items: [{ name: "Paket", quantity: 1, unitPrice: 50_000, totalPrice: 50_000 }],
    });
    expect(overDiscount.success).toBe(false);
  });

  it("saveBillSchema menolak angka float & grand total negatif akibat pembulatan POS", () => {
    const floatPrice = saveBillSchema.safeParse({
      roomSlug: VALID_SLUG,
      paidByParticipantId: VALID_UUID_1,
      title: "Float",
      taxAmount: 0,
      serviceCharge: 0,
      discountAmount: 0,
      roundingAdjustment: 0,
      items: [{ name: "Kopi", quantity: 1, unitPrice: 10000.5, totalPrice: 10000.5 }],
    });
    expect(floatPrice.success).toBe(false);

    const negGrand = saveBillSchema.safeParse({
      roomSlug: VALID_SLUG,
      paidByParticipantId: VALID_UUID_1,
      title: "Negatif",
      taxAmount: 0,
      serviceCharge: 0,
      discountAmount: 10_000,
      roundingAdjustment: -1,
      items: [{ name: "Kopi", quantity: 1, unitPrice: 10_000, totalPrice: 10_000 }],
    });
    expect(negGrand.success).toBe(false);
  });

  it("upsertParticipantSchema, setItemClaimSchema, dan toggleSettlementPaidSchema memvalidasi batas", () => {
    expect(
      upsertParticipantSchema.safeParse({
        roomSlug: VALID_SLUG,
        name: "Citi",
        paymentMethod: "GoPay",
        paymentAccount: "08123456789",
        asSelf: true,
      }).success,
    ).toBe(true);

    expect(
      setItemClaimSchema.safeParse({
        roomSlug: VALID_SLUG,
        billItemId: VALID_UUID_1,
        participantId: VALID_UUID_2,
        shareCount: 0,
      }).success,
    ).toBe(true);

    expect(
      toggleSettlementPaidSchema.safeParse({
        roomSlug: VALID_SLUG,
        actorParticipantId: VALID_UUID_1,
        fromParticipantId: VALID_UUID_1,
        toParticipantId: VALID_UUID_2,
        amount: 25_000,
        isPaid: true,
      }).success,
    ).toBe(true);

    expect(
      toggleSettlementPaidSchema.safeParse({
        roomSlug: VALID_SLUG,
        actorParticipantId: VALID_UUID_3,
        fromParticipantId: VALID_UUID_1,
        toParticipantId: VALID_UUID_2,
        amount: 25_000,
        isPaid: true,
      }).success,
    ).toBe(false);

    expect(
      toggleSettlementPaidSchema.safeParse({
        roomSlug: VALID_SLUG,
        actorParticipantId: VALID_UUID_1,
        fromParticipantId: VALID_UUID_1,
        toParticipantId: VALID_UUID_1,
        amount: 25_000,
        isPaid: true,
      }).success,
    ).toBe(false);
  });
});
