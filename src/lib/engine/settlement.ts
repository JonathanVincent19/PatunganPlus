import { allocateProportional } from "./allocate";
import { calculateBillSplit } from "./bill-split";
import { assertSafeInteger, FinancialEngineError } from "./errors";
import type {
  BillSplitResult,
  EngineBill,
  EngineParticipant,
  ParticipantBalanceSummary,
  RoomSettlementResult,
  Rupiah,
  SimplifiedTransfer,
} from "./types";

interface LedgerNode {
  participantId: string;
  remaining: Rupiah;
}

/**
 * Menyederhanakan utang-piutang dari saldo bersih peserta secara greedy dari nominal
 * terbesar hingga seluruh saldo menjadi 0 (jumlah transaksi <= N - 1).
 */
export function simplifyDebts(
  balances: readonly ParticipantBalanceSummary[],
): SimplifiedTransfer[] {
  const seenIds = new Set<string>();
  let totalNet = 0;

  const creditors: LedgerNode[] = [];
  const debtors: LedgerNode[] = [];

  for (const balance of balances) {
    if (seenIds.has(balance.participantId)) {
      throw new FinancialEngineError(
        "DUPLICATE_ID",
        `ID peserta duplikat pada simplifyDebts: ${balance.participantId}`,
      );
    }
    seenIds.add(balance.participantId);

    const net = assertSafeInteger(balance.netBalance, `netBalance(${balance.participantId})`);
    totalNet += net;

    if (net > 0) {
      creditors.push({ participantId: balance.participantId, remaining: net });
    } else if (net < 0) {
      debtors.push({ participantId: balance.participantId, remaining: Math.abs(net) });
    }
  }

  if (totalNet !== 0) {
    throw new FinancialEngineError(
      "UNBALANCED_LEDGER",
      `Total netBalance seluruh peserta harus 0 sebelum simplifikasi, ditemukan: ${totalNet}`,
    );
  }

  const compareDesc = (a: LedgerNode, b: LedgerNode): number => {
    if (b.remaining !== a.remaining) {
      return b.remaining - a.remaining;
    }
    // ID sudah divalidasi unik.
    return a.participantId < b.participantId ? -1 : 1;
  };

  const transfers: SimplifiedTransfer[] = [];

  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort(compareDesc);
    debtors.sort(compareDesc);

    // Kedua antrean tidak kosong dan hanya menyimpan sisa positif.
    const topCreditor = creditors[0]!;
    const topDebtor = debtors[0]!;
    const amount = Math.min(topCreditor.remaining, topDebtor.remaining);
    transfers.push({
      fromParticipantId: topDebtor.participantId,
      toParticipantId: topCreditor.participantId,
      amount,
    });

    topCreditor.remaining -= amount;
    topDebtor.remaining -= amount;

    if (topCreditor.remaining === 0) {
      creditors.shift();
    }
    if (topDebtor.remaining === 0) {
      debtors.shift();
    }
  }

  return transfers;
}

/**
 * Menghitung agregat saldo seluruh peserta di dalam Room dari daftar struk
 * lalu menjalankan Expense Mediator (debt simplification) otomatis.
 */
export function calculateRoomBalances(
  participants: readonly EngineParticipant[],
  bills: readonly EngineBill[],
): RoomSettlementResult {
  const participantIds: string[] = [];
  const participantSet = new Set<string>();

  for (const participant of participants) {
    if (participantSet.has(participant.id)) {
      throw new FinancialEngineError("DUPLICATE_ID", `ID peserta duplikat: ${participant.id}`);
    }
    participantSet.add(participant.id);
    participantIds.push(participant.id);
  }

  const ledger = new Map(participantIds.map(id => [id, {
    totalPaid: 0, unclaimedPaidAmount: 0, totalOwed: 0,
  }]));

  const seenBillIds = new Set<string>();
  const uniquePayers = new Set<string>();
  const billResults: BillSplitResult[] = [];
  let totalRoomSpend = 0;
  let totalUnclaimed = 0;
  let isComplete = true;

  for (const bill of bills) {
    if (seenBillIds.has(bill.id)) {
      throw new FinancialEngineError("DUPLICATE_ID", `ID struk duplikat: ${bill.id}`);
    }
    seenBillIds.add(bill.id);

    const split = calculateBillSplit(bill, participantIds);
    billResults.push(split);

    uniquePayers.add(bill.paidByParticipantId);
    totalRoomSpend += split.grandTotal;
    totalUnclaimed += split.unclaimedTotal;
    if (!split.isFullyClaimed) {
      isComplete = false;
    }

    const payments = new Map([[bill.paidByParticipantId, split.grandTotal]]);
    let remainder = split.grandTotal;
    for (const { participantId, amount } of bill.additionalPayments ?? []) {
      if (!participantSet.has(participantId)) throw new FinancialEngineError("UNKNOWN_PARTICIPANT", "Pembayar DP tidak terdaftar.");
      if (payments.has(participantId)) throw new FinancialEngineError("DUPLICATE_ID", "Pembayar ganda.");
      if (assertSafeInteger(amount, "DP") <= 0 || amount >= remainder) {
        throw new FinancialEngineError("GRAND_TOTAL_MISMATCH", "Nominal DP tidak sesuai.");
      }
      remainder -= amount;
      payments.set(participantId, amount);
      uniquePayers.add(participantId);
    }
    payments.set(bill.paidByParticipantId, remainder);
    const held = split.unclaimedTotal ? allocateProportional(split.unclaimedTotal,
      Array.from(payments, ([id, weight]) => ({ id, weight }))) : {};
    for (const [pid, amount] of payments) {
      const account = ledger.get(pid)!;
      account.totalPaid += amount;
      account.unclaimedPaidAmount += held[pid] ?? 0;
    }
    for (const [pid, breakdown] of Object.entries(split.participantBreakdowns)) {
      ledger.get(pid)!.totalOwed += breakdown.total;
    }
  }

  const participantBalances: ParticipantBalanceSummary[] = participantIds.map((pid) => {
    const { totalPaid, unclaimedPaidAmount, totalOwed } = ledger.get(pid)!;
    const effectivePaid = totalPaid - unclaimedPaidAmount;
    const netBalance = effectivePaid - totalOwed;

    return {
      participantId: pid,
      totalPaid,
      unclaimedPaidAmount,
      effectivePaid,
      totalOwed,
      netBalance: netBalance === 0 ? 0 : netBalance,
    };
  });

  const transfers = simplifyDebts(participantBalances);

  return {
    billResults,
    participantBalances,
    transfers,
    totalRoomSpend,
    totalUnclaimed,
    isComplete,
    isExpenseMediatorActive: uniquePayers.size >= 2,
  };
}
