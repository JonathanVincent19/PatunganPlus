"use client";

import { calculateRoomBalances } from "@/lib/engine";
import { toEngineBills } from "@/lib/utils/bill-edit";
import * as React from "react";
import { ArrowRight } from "lucide-react";
import { RupiahText } from "@/components/ui/rupiah-text";
import { BottomSheet } from "@/components/ui/sheet";
import type { RoomSettlementResult } from "@/lib/engine";
import type { BillRecord, ParticipantRecord } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

interface MediatorExplainerSheetProps {
  open: boolean;
  bills: readonly BillRecord[];
  settlementResult: RoomSettlementResult;
  participantMap: Map<string, ParticipantRecord>;
  onClose: () => void;
}

interface RawBillDebtItem {
  key: string;
  fromName: string;
  toName: string;
  amount: number;
}

interface RawBillDebtGroup {
  billId: string;
  billTitle: string;
  payerName: string;
  debts: RawBillDebtItem[];
}

export function MediatorExplainerSheet({
  open,
  bills,
  settlementResult,
  participantMap,
  onClose,
}: MediatorExplainerSheetProps) {
  const { rawGroups, rawTransferCount } = React.useMemo(() => {
    if (!open) return { rawGroups: [], rawTransferCount: 0 };
    const splitByBillId = new Map(
      settlementResult.billResults.map((result) => [result.billId, result]),
    );

    const groups: RawBillDebtGroup[] = [];
    let count = 0;

    for (const bill of bills) {
      const splitResult = splitByBillId.get(bill.id);
      if (!splitResult) continue;

      const payerName = [bill.paidByParticipantId, ...(bill.additionalPayments ?? []).map(p => p.participantId)]
        .map(id => participantMap.get(id)?.name ?? "Pembayar").join(", ");
      const debts: RawBillDebtItem[] = [];
      const perBill = calculateRoomBalances(Array.from(participantMap.values()), toEngineBills([bill]));
      for (const transfer of perBill.transfers) {
        debts.push({
          key: `${bill.id}:${transfer.fromParticipantId}:${transfer.toParticipantId}`,
          fromName: participantMap.get(transfer.fromParticipantId)?.name ?? "Peserta",
          toName: participantMap.get(transfer.toParticipantId)?.name ?? "Pembayar",
          amount: transfer.amount,
        });
        count += 1;
      }

      if (debts.length > 0) {
        groups.push({
          billId: bill.id,
          billTitle: bill.title,
          payerName,
          debts,
        });
      }
    }

    return { rawGroups: groups, rawTransferCount: count };
  }, [open, bills, settlementResult.billResults, participantMap]);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Cara hitung Expense Mediator"
      description="Kenapa jumlah transfer bisa lebih sedikit dari jumlah struk"
    >
      <div className="space-y-4 text-xs">
        <section className="space-y-2 rounded-2xl border border-[#E7E0D5] bg-[#FAF7F2] p-3.5">
          <div className="flex items-center gap-2">
            <span className="font-mono-num inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1C1A17] text-[11px] font-semibold text-white">
              1
            </span>
            <h3 className="text-xs font-semibold text-[#1C1A17]">
              Sebelum disederhanakan (per struk)
            </h3>
          </div>

          {rawGroups.length === 0 ? (
            <p className="text-[#5F5A52]">Belum ada kewajiban transfer di tiap struk.</p>
          ) : (
            <div className="space-y-2.5 pt-1">
              {rawGroups.map((group) => (
                <div
                  key={group.billId}
                  className="space-y-1.5 rounded-xl border border-[#E7E0D5] bg-white p-3"
                >
                  <p className="font-semibold text-[#1C1A17]">
                    {group.billTitle}{" "}
                    <span className="font-normal text-[#8C857A]">(dibayar {group.payerName})</span>
                  </p>
                  {group.debts.map((debt) => (
                    <div
                      key={debt.key}
                      className="flex items-center justify-between gap-2 text-[#5F5A52]"
                    >
                      <span className="inline-flex items-center gap-1 truncate">
                        <span>{debt.fromName}</span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-[#8C857A]" strokeWidth={1.5} />
                        <span>{debt.toName}</span>
                      </span>
                      <RupiahText amount={debt.amount} className="shrink-0 font-medium text-[#1C1A17]" />
                    </div>
                  ))}
                </div>
              ))}
              <p className="text-[11px] text-[#8C857A]">
                Total jika transfer satu-satu: {rawTransferCount} transaksi bolak-balik.
              </p>
            </div>
          )}
        </section>

        <section className="space-y-2 rounded-2xl border border-[#E7E0D5] bg-[#FAF7F2] p-3.5">
          <div className="flex items-center gap-2">
            <span className="font-mono-num inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1C1A17] text-[11px] font-semibold text-white">
              2
            </span>
            <h3 className="text-xs font-semibold text-[#1C1A17]">
              Saldo bersih tiap orang (Bayar − Bagian)
            </h3>
          </div>

          <div className="space-y-2 pt-1">
            {settlementResult.participantBalances.map((balance) => {
              const name = participantMap.get(balance.participantId)?.name ?? "Peserta";
              return (
                <div
                  key={balance.participantId}
                  className="rounded-xl border border-[#E7E0D5] bg-white px-3 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#1C1A17]">{name}</span>
                    <span
                      className={cn(
                        "font-semibold",
                        balance.netBalance > 0
                          ? "text-[#047857]"
                          : balance.netBalance < 0
                            ? "text-[var(--owe)]"
                            : "text-[#8C857A]",
                      )}
                    >
                      {balance.netBalance > 0 ? (
                        <>
                          Terima balik <RupiahText amount={balance.netBalance} />
                        </>
                      ) : balance.netBalance < 0 ? (
                        <>
                          Perlu transfer <RupiahText amount={Math.abs(balance.netBalance)} />
                        </>
                      ) : (
                        "Sudah pas"
                      )}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#5F5A52]">
                    Bayar <RupiahText amount={balance.totalPaid} /> − Bagian{" "}
                    <RupiahText amount={balance.totalOwed} />
                  </p>
                  {balance.unclaimedPaidAmount > 0 ? (
                    <p className="mt-0.5 text-[11px] text-[#B45309]">
                      Catatan: <RupiahText amount={balance.unclaimedPaidAmount} /> masih ada di item
                      belum dipilih.
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-2 rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-3.5">
          <div className="flex items-center gap-2">
            <span className="font-mono-num inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#047857] text-[11px] font-semibold text-white">
              3
            </span>
            <h3 className="text-xs font-semibold text-[#063B2B]">
              Hasil paling ringkas ({rawTransferCount} → {settlementResult.transfers.length}{" "}
              transfer)
            </h3>
          </div>

          {settlementResult.transfers.length === 0 ? (
            <p className="text-[#065F46]">
              Semua saldo sudah impas, tidak ada transfer yang diperlukan.
            </p>
          ) : (
            <div className="space-y-1.5 pt-1">
              {settlementResult.transfers.map((transfer) => {
                const fromName = participantMap.get(transfer.fromParticipantId)?.name ?? "Pengirim";
                const toName = participantMap.get(transfer.toParticipantId)?.name ?? "Penerima";
                return (
                  <div
                    key={`${transfer.fromParticipantId}:${transfer.toParticipantId}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#A7F3D0] bg-white px-3 py-2 text-[#1C1A17]"
                  >
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <span>{fromName}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-[#8C857A]" strokeWidth={1.5} />
                      <span>{toName}</span>
                    </span>
                    <RupiahText amount={transfer.amount} className="font-bold text-[#047857]" />
                  </div>
                );
              })}
            </div>
          )}

          <p className="pt-1 text-[11px] leading-relaxed text-[#065F46]">
            Setelah transfer di atas beres, uang keluar bersih tiap orang sama persis dengan bagian
            makannya, tanpa perlu saling transfer bolak-balik.
          </p>
        </section>
      </div>
    </BottomSheet>
  );
}
