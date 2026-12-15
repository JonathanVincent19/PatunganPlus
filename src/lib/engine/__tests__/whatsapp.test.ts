import { describe, expect, it } from "vitest";
import { BRAND_CONFIG } from "@/config/brand";
import { calculateRoomBalances, formatWhatsAppSummary } from "../index";
import type { EngineBill, EngineParticipant } from "../types";

const PARTICIPANTS: EngineParticipant[] = [
  {
    id: "p-rani",
    name: "Rani",
    paymentMethod: "BCA",
    paymentAccount: "5420192831",
  },
  {
    id: "p-dimas",
    name: "Dimas",
    paymentMethod: null,
    paymentAccount: null,
  },
  {
    id: "p-sari",
    name: "Sari",
    paymentMethod: "GoPay",
    paymentAccount: "081288901122",
  },
];

describe("formatWhatsAppSummary (TDD)", () => {
  it("memformat ringkasan single-bill lengkap dengan rekening penerima, URL di baris akhir, dan footer BRAND_CONFIG", () => {
    const bills: EngineBill[] = [
      {
        id: "b1",
        title: "Warung Sate Bu Rini",
        paidByParticipantId: "p-rani",
        subtotal: 120_000,
        taxAmount: 12_000,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 132_000,
        items: [
          {
            id: "i1",
            name: "Sate ayam",
            quantity: 2,
            totalPrice: 80_000,
            claims: [
              { participantId: "p-dimas", shareCount: 1 },
              { participantId: "p-sari", shareCount: 1 },
            ],
          },
          {
            id: "i2",
            name: "Gulai",
            quantity: 1,
            totalPrice: 40_000,
            claims: [{ participantId: "p-rani", shareCount: 1 }],
          },
        ],
      },
    ];

    const settlement = calculateRoomBalances(PARTICIPANTS, bills);
    const roomUrl = "https://example.test/room/sate-bu-rini-abc123";
    const output = formatWhatsAppSummary({
      roomTitle: "Bukber Kantor",
      roomUrl,
      billCount: 1,
      participants: PARTICIPANTS,
      settlement,
    });

    const lines = output.split("\n");
    expect(lines[0]).toBe(`*Bukber Kantor* · ${BRAND_CONFIG.name}`);
    expect(output).toContain("1 struk · 3 orang · Total *Rp 132.000*");
    expect(output).not.toContain("Mode Expense Mediator");
    expect(output).toContain("Transfer biar semua beres:");
    expect(output).toContain("• Dimas -> Rani: *Rp 44.000*");
    expect(output).toContain("• Sari -> Rani: *Rp 44.000*");
    expect(output).toContain("  Rekening Rani: BCA 5420192831");
    expect(output).toContain("• Rani: bagian *Rp 44.000* (bayar Rp 132.000)");
    expect(output).toContain(`_${BRAND_CONFIG.whatsappFooter(BRAND_CONFIG.name)}_`);
    expect(lines[lines.length - 1]).toBe(roomUrl);
  });

  it("menampilkan keterangan Mode Expense Mediator untuk multi-bill dengan pembayar berbeda", () => {
    const bills: EngineBill[] = [
      {
        id: "b1",
        title: "Makan",
        paidByParticipantId: "p-rani",
        subtotal: 120_000,
        taxAmount: 0,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 120_000,
        items: [
          {
            id: "i1",
            name: "Paket",
            quantity: 3,
            totalPrice: 120_000,
            claims: [
              { participantId: "p-rani", shareCount: 1 },
              { participantId: "p-dimas", shareCount: 1 },
              { participantId: "p-sari", shareCount: 1 },
            ],
          },
        ],
      },
      {
        id: "b2",
        title: "Kopi",
        paidByParticipantId: "p-sari",
        subtotal: 60_000,
        taxAmount: 0,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 60_000,
        items: [
          {
            id: "i2",
            name: "Kopi Susu",
            quantity: 3,
            totalPrice: 60_000,
            claims: [
              { participantId: "p-rani", shareCount: 1 },
              { participantId: "p-dimas", shareCount: 1 },
              { participantId: "p-sari", shareCount: 1 },
            ],
          },
        ],
      },
    ];

    const settlement = calculateRoomBalances(PARTICIPANTS, bills);
    const output = formatWhatsAppSummary({
      roomTitle: "Nongkrong Senopati",
      roomUrl: "https://example.test/room/senopati-123",
      billCount: 2,
      participants: PARTICIPANTS,
      settlement,
    });

    expect(settlement.isExpenseMediatorActive).toBe(true);
    expect(output).toContain("Mode Expense Mediator: utang antar struk otomatis disederhanakan.");
    expect(output).toContain("• Dimas -> Rani: *Rp 60.000*");
    expect(output).toContain("Cuma 1 transfer, sudah termasuk pajak & service.");
  });

  it("menghilangkan baris rekening jika penerima tidak mengisi rekening maupun e-wallet", () => {
    const bills: EngineBill[] = [
      {
        id: "b1",
        title: "Bakmi",
        paidByParticipantId: "p-dimas",
        subtotal: 60_000,
        taxAmount: 0,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 60_000,
        items: [
          {
            id: "i1",
            name: "Bakmi Ayam",
            quantity: 2,
            totalPrice: 60_000,
            claims: [
              { participantId: "p-rani", shareCount: 1 },
              { participantId: "p-dimas", shareCount: 1 },
            ],
          },
        ],
      },
    ];

    const settlement = calculateRoomBalances(PARTICIPANTS, bills);
    const output = formatWhatsAppSummary({
      roomTitle: "Makan Siang",
      roomUrl: "https://example.test/room/bakmi",
      billCount: 1,
      participants: PARTICIPANTS,
      settlement,
    });

    expect(output).toContain("• Rani -> Dimas: *Rp 30.000*");
    expect(output).not.toContain("Rekening Dimas");
  });

  it("menampilkan peringatan jika masih ada item yang belum diklaim (totalUnclaimed > 0)", () => {
    const bills: EngineBill[] = [
      {
        id: "b1",
        title: "Kafe",
        paidByParticipantId: "p-rani",
        subtotal: 80_000,
        taxAmount: 0,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 80_000,
        items: [
          {
            id: "i1",
            name: "Latte",
            quantity: 1,
            totalPrice: 35_000,
            claims: [{ participantId: "p-dimas", shareCount: 1 }],
          },
          {
            id: "i2",
            name: "Tahu Goreng",
            quantity: 1,
            totalPrice: 45_000,
            claims: [],
          },
        ],
      },
    ];

    const settlement = calculateRoomBalances(PARTICIPANTS, bills);
    const output = formatWhatsAppSummary({
      roomTitle: "Ngopi Sore",
      roomUrl: "https://example.test/room/ngopi",
      billCount: 1,
      participants: PARTICIPANTS,
      settlement,
    });

    expect(output).toContain("Catatan: Masih ada item belum dipilih senilai *Rp 45.000*.");
  });

  it("menampilkan anotasi status (Lunas) dan (Nominal berubah) sesuai snapshot settlements", () => {
    const bills: EngineBill[] = [
      {
        id: "b1",
        title: "Makan Malam",
        paidByParticipantId: "p-rani",
        subtotal: 90_000,
        taxAmount: 0,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 90_000,
        items: [
          {
            id: "i1",
            name: "Ayam",
            quantity: 3,
            totalPrice: 90_000,
            claims: [
              { participantId: "p-rani", shareCount: 1 },
              { participantId: "p-dimas", shareCount: 1 },
              { participantId: "p-sari", shareCount: 1 },
            ],
          },
        ],
      },
    ];

    const settlement = calculateRoomBalances(PARTICIPANTS, bills);
    const output = formatWhatsAppSummary({
      roomTitle: "Makan Malam",
      roomUrl: "https://example.test/room/makan",
      billCount: 1,
      participants: PARTICIPANTS,
      settlement,
      settlementStatuses: [
        {
          fromParticipantId: "p-dimas",
          toParticipantId: "p-rani",
          amount: 30_000,
          isPaid: true,
        },
        {
          fromParticipantId: "p-sari",
          toParticipantId: "p-rani",
          amount: 25_000,
          isPaid: true,
        },
      ],
    });

    expect(output).toContain("• Dimas -> Rani: *Rp 30.000* (Lunas)");
    expect(output).toContain("• Sari -> Rani: *Rp 30.000* (Nominal berubah)");
  });

  it("menangani kondisi nol transfer (sudah impas atau belum ada klaim) dan override brandName", () => {
    const bills: EngineBill[] = [
      {
        id: "b1",
        title: "Impas",
        paidByParticipantId: "p-rani",
        subtotal: 50_000,
        taxAmount: 0,
        serviceCharge: 0,
        discountAmount: 0,
        roundingAdjustment: 0,
        grandTotal: 50_000,
        items: [
          {
            id: "i1",
            name: "Menu Rani",
            quantity: 1,
            totalPrice: 50_000,
            claims: [{ participantId: "p-rani", shareCount: 1 }],
          },
        ],
      },
    ];

    const settledResult = calculateRoomBalances(PARTICIPANTS, bills);
    const settledOutput = formatWhatsAppSummary({
      roomTitle: "Solo Pay",
      roomUrl: "https://example.test/room/solo",
      billCount: 1,
      participants: PARTICIPANTS,
      settlement: settledResult,
      brandName: "SplitKuy",
    });

    expect(settledOutput).toContain("*Solo Pay* · SplitKuy");
    expect(settledOutput).toContain("Semua sudah impas, tidak perlu transfer lagi.");
    expect(settledOutput).toContain(`_${BRAND_CONFIG.whatsappFooter("SplitKuy")}_`);

    const emptySettlement = calculateRoomBalances(PARTICIPANTS, []);
    const emptyOutput = formatWhatsAppSummary({
      roomTitle: "Kosong",
      roomUrl: "https://example.test/room/kosong",
      billCount: 0,
      participants: PARTICIPANTS,
      settlement: emptySettlement,
    });

    expect(emptyOutput).toContain("Belum ada transfer yang perlu dilakukan.");
  });
});
