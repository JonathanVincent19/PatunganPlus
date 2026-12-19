import { AVATAR_COLORS, type RoomSnapshot } from "@/lib/supabase/types";

export function billEditDemo(paid: boolean): RoomSnapshot {
  const slug = paid ? "setelah-lunas" : "sebelum-lunas";
  const createdAt = "2026-12-19T09:00:00.000Z";
  const participants = ["Alya", "Bima", "Citra", "Dito", "Eka"].map((name, index) => ({
    id: `12500000-0000-4000-8000-00000000000${index + 1}`,
    roomId: slug,
    name,
    avatarColor: AVATAR_COLORS[index] ?? "emerald",
    paymentMethod: null,
    paymentAccount: null,
    createdAt,
  }));
  const billId = "12500000-0000-4000-9000-000000000001";
  const itemId = "12500000-0000-4000-a000-000000000001";
  const payer = participants[0]!;
  return {
    room: { id: slug, slug, title: `Makan bareng · ${paid ? "Setelah lunas" : "Sebelum lunas"}`,
      createdAt, updatedAt: createdAt, billEditRevision: "12500000-0000-4000-b000-000000000001" },
    participants,
    bills: [{
      id: billId, roomId: slug, title: "Struk makan bareng", paidByParticipantId: payer.id,
      hasReceiptImage: false, subtotal: 250_000, taxAmount: 0, serviceCharge: 0, discountAmount: 0,
      roundingAdjustment: 0, grandTotal: 250_000, createdAt, updatedAt: createdAt,
      items: [{
        id: itemId, billId, name: "Ayam goreng", quantity: 5, unitPrice: 50_000, totalPrice: 250_000,
        sortOrder: 0, claims: participants.map((person) => ({
          id: person.id, participantId: person.id, billItemId: itemId, shareCount: 1, createdAt,
        })),
      }],
    }],
    settlements: paid ? participants.slice(1).map((person) => ({
      id: person.id, roomId: slug, fromParticipantId: person.id, toParticipantId: payer.id,
      amount: 50_000, isPaid: true, paidAt: createdAt, updatedAt: createdAt,
    })) : [],
  };
}
