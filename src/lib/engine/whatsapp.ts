import { BRAND_CONFIG } from "@/config/brand";
import { formatRupiah } from "@/lib/formatters/currency";
import type { EngineParticipant, RoomSettlementResult, Rupiah } from "./types";

export interface WhatsAppSettlementStatus {
  fromParticipantId: string;
  toParticipantId: string;
  amount: Rupiah;
  isPaid: boolean;
}

export interface WhatsAppSummaryInput {
  roomTitle: string;
  roomUrl: string;
  billCount: number;
  participants: readonly EngineParticipant[];
  settlement: RoomSettlementResult;
  settlementStatuses?: readonly WhatsAppSettlementStatus[];
  brandName?: string;
}

/**
 * Menghasilkan ringkasan tagihan terformat WhatsApp secara deterministik (pure function)
 * dengan referensi merek terpusat dari BRAND_CONFIG.
 */
export function formatWhatsAppSummary(input: WhatsAppSummaryInput): string {
  const activeBrandName = input.brandName?.trim() || BRAND_CONFIG.name;
  const participantMap = new Map<string, EngineParticipant>();
  for (const participant of input.participants) {
    participantMap.set(participant.id, participant);
  }

  const statusMap = new Map<string, WhatsAppSettlementStatus>();
  for (const status of input.settlementStatuses ?? []) {
    statusMap.set(`${status.fromParticipantId}:${status.toParticipantId}`, status);
  }

  const lines: string[] = [
    `*${input.roomTitle.trim() || activeBrandName}* · ${activeBrandName}`,
    `${input.billCount} struk · ${input.participants.length} orang · Total *${formatRupiah(input.settlement.totalRoomSpend)}*`,
  ];

  if (input.settlement.isExpenseMediatorActive) {
    lines.push("Mode Expense Mediator: utang antar struk otomatis disederhanakan.");
  }

  if (input.settlement.totalUnclaimed > 0) {
    lines.push(
      "",
      `Catatan: Masih ada item belum dipilih senilai *${formatRupiah(input.settlement.totalUnclaimed)}*. Pastikan semua sudah tap sebelum transfer.`,
    );
  }

  lines.push("");

  const { transfers } = input.settlement;
  if (transfers.length === 0) {
    if (
      input.settlement.totalRoomSpend === 0 ||
      input.settlement.totalUnclaimed === input.settlement.totalRoomSpend
    ) {
      lines.push("Belum ada transfer yang perlu dilakukan.");
    } else {
      lines.push("Semua sudah impas, tidak perlu transfer lagi.");
    }
  } else {
    lines.push("Transfer biar semua beres:");
    for (const transfer of transfers) {
      const fromName = participantMap.get(transfer.fromParticipantId)?.name ?? "Peserta";
      const toParticipant = participantMap.get(transfer.toParticipantId);
      const toName = toParticipant?.name ?? "Peserta";
      const statusRecord = statusMap.get(
        `${transfer.fromParticipantId}:${transfer.toParticipantId}`,
      );

      let statusSuffix = "";
      if (statusRecord?.isPaid) {
        statusSuffix =
          statusRecord.amount === transfer.amount ? " (Lunas)" : " (Nominal berubah)";
      }

      lines.push(
        `• ${fromName} -> ${toName}: *${formatRupiah(transfer.amount)}*${statusSuffix}`,
      );

      const accountDetails = [toParticipant?.paymentMethod, toParticipant?.paymentAccount]
        .map((part) => part?.trim())
        .filter((part): part is string => Boolean(part))
        .join(" ");

      if (accountDetails) {
        lines.push(`  Rekening ${toName}: ${accountDetails}`);
      }
    }

    lines.push(
      `Cuma ${transfers.length} transfer, sudah termasuk pajak & service.`,
    );
  }

  if (input.settlement.participantBalances.length > 0) {
    lines.push("", "Rincian per orang:");
    for (const balance of input.settlement.participantBalances) {
      const name = participantMap.get(balance.participantId)?.name ?? "Peserta";
      const paidNote =
        balance.totalPaid > 0 ? ` (bayar ${formatRupiah(balance.totalPaid)})` : "";
      lines.push(`• ${name}: bagian *${formatRupiah(balance.totalOwed)}*${paidNote}`);
    }
  }

  lines.push(
    "",
    `_${BRAND_CONFIG.whatsappFooter(activeBrandName)}_`,
    "Cek rincian & konfirmasi di sini:",
    input.roomUrl.trim(),
  );

  return lines.join("\n");
}
