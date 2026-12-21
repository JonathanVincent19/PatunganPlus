"use client";

import * as React from "react";
import { ReceiptText } from "lucide-react";
import { RupiahText } from "@/components/ui/rupiah-text";
import { BottomSheet } from "@/components/ui/sheet";
import {
  allocateProportional,
  type BillSplitResult,
  type ParticipantBalanceSummary,
} from "@/lib/engine";
import type { BillRecord, ParticipantRecord } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

interface ParticipantOrdersSheetProps {
  participant: ParticipantRecord | null;
  bills: readonly BillRecord[];
  billResults: readonly BillSplitResult[];
  participantMap: Map<string, ParticipantRecord>;
  balance: ParticipantBalanceSummary | null;
  onClose: () => void;
}

interface ClaimedItemDetail {
  id: string;
  name: string;
  myShareAmount: number;
  shareLabel: string | null;
}

interface BillOrderGroup {
  billId: string;
  billTitle: string;
  payerName: string;
  items: ClaimedItemDetail[];
  taxShare: number;
  serviceShare: number;
  discountShare: number;
  roundingShare: number;
  billTotal: number;
}

export function ParticipantOrdersSheet({
  participant,
  bills,
  billResults,
  participantMap,
  balance,
  onClose,
}: ParticipantOrdersSheetProps) {
  const billGroups: BillOrderGroup[] = React.useMemo(() => {
    if (!participant) return [];

    const resultMap = new Map<string, BillSplitResult>();
    for (const res of billResults) {
      resultMap.set(res.billId, res);
    }

    const groups: BillOrderGroup[] = [];

    for (const bill of bills) {
      const claimedItems: ClaimedItemDetail[] = [];

      for (const item of bill.items) {
        const myClaim = item.claims.find((c) => c.participantId === participant.id);
        if (!myClaim || myClaim.shareCount <= 0) {
          continue;
        }

        const totalShares = item.claims.reduce((sum, claim) => sum + claim.shareCount, 0);
        const shares = allocateProportional(
          item.totalPrice,
          item.claims.map((c) => ({ id: c.participantId, weight: c.shareCount })),
        );
        const myShareAmount = shares[participant.id] ?? 0;

        let shareLabel: string | null = null;
        if (item.claims.length > 1) {
          shareLabel = `${myClaim.shareCount}/${totalShares} porsi`;
        } else if (myClaim.shareCount > 1) {
          shareLabel = `${myClaim.shareCount}×`;
        }

        claimedItems.push({
          id: item.id,
          name: item.name,
          myShareAmount,
          shareLabel,
        });
      }

      const breakdown = resultMap.get(bill.id)?.participantBreakdowns[participant.id];
      if (claimedItems.length === 0 && (!breakdown || breakdown.total === 0)) {
        continue;
      }

      groups.push({
        billId: bill.id,
        billTitle: bill.title,
        payerName: [bill.paidByParticipantId, ...(bill.additionalPayments ?? []).map(p => p.participantId)]
          .map(id => participantMap.get(id)?.name ?? "Peserta").join(", "),
        items: claimedItems,
        taxShare: breakdown?.taxShare ?? 0,
        serviceShare: breakdown?.serviceShare ?? 0,
        discountShare: breakdown?.discountShare ?? 0,
        roundingShare: breakdown?.roundingShare ?? 0,
        billTotal: breakdown?.total ?? 0,
      });
    }

    return groups;
  }, [participant, bills, billResults, participantMap]);

  return (
    <BottomSheet
      open={Boolean(participant)}
      onClose={onClose}
      title={participant ? `Pesanan ${participant.name}` : "Detail pesanan"}
      description="Daftar menu yang dipilih per struk beserta porsi pajak, service, dan diskon"
    >
      <div className="space-y-4">
        {billGroups.length === 0 ? (
          <div className="rounded-2xl border border-[#E7E0D5] bg-[#FAF7F2] p-5 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#E7E0D5] bg-white text-[#8C857A]">
              <ReceiptText className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-[#5F5A52]">
              Belum ada pesanan yang dipilih di struk mana pun.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {billGroups.map((group) => (
              <div
                key={group.billId}
                className="rounded-2xl border border-[#E7E0D5] bg-[#FAF7F2] p-3.5"
              >
                <div className="flex items-baseline justify-between gap-2 border-b border-dashed border-[#D6CEC0] pb-2">
                  <p className="truncate text-sm font-semibold text-[#1C1A17]">{group.billTitle}</p>
                  <span className="shrink-0 text-[11px] text-[#8C857A]">
                    Dibayar {group.payerName}
                  </span>
                </div>

                <div className="mt-2.5 space-y-2 text-xs">
                  {group.items.map((item) => (
                    <div key={item.id} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="font-medium text-[#1C1A17]">{item.name}</span>
                        {item.shareLabel ? (
                          <span className="ml-1.5 text-[11px] text-[#8C857A]">
                            ({item.shareLabel})
                          </span>
                        ) : null}
                      </div>
                      <RupiahText
                        amount={item.myShareAmount}
                        className="shrink-0 font-medium text-[#1C1A17]"
                      />
                    </div>
                  ))}
                </div>

                {group.taxShare > 0 ||
                group.serviceShare > 0 ||
                group.discountShare > 0 ||
                group.roundingShare !== 0 ? (
                  <div className="mt-2.5 space-y-1 border-t border-dashed border-[#D6CEC0] pt-2 text-[11px] text-[#5F5A52]">
                    {group.taxShare > 0 ? (
                      <div className="flex justify-between">
                        <span>Pajak / PB1</span>
                        <RupiahText amount={group.taxShare} />
                      </div>
                    ) : null}
                    {group.serviceShare > 0 ? (
                      <div className="flex justify-between">
                        <span>Service charge</span>
                        <RupiahText amount={group.serviceShare} />
                      </div>
                    ) : null}
                    {group.discountShare > 0 ? (
                      <div className="flex justify-between text-[#047857]">
                        <span>Diskon</span>
                        <RupiahText amount={-group.discountShare} />
                      </div>
                    ) : null}
                    {group.roundingShare !== 0 ? (
                      <div className="flex justify-between">
                        <span>Pembulatan</span>
                        <RupiahText amount={group.roundingShare} />
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="mt-2.5 flex items-baseline justify-between border-t border-[#E7E0D5] pt-2 text-xs font-semibold text-[#1C1A17]">
                  <span>Subtotal struk ini</span>
                  <RupiahText amount={group.billTotal} />
                </div>
              </div>
            ))}
          </div>
        )}

        {balance ? (
          <div className="space-y-1.5 rounded-2xl border border-[#E7E0D5] bg-white p-3.5 text-xs">
            <div className="flex justify-between text-[#5F5A52]">
              <span>Total bagian konsumsi</span>
              <RupiahText amount={balance.totalOwed} className="font-medium text-[#1C1A17]" />
            </div>
            <div className="flex justify-between text-[#5F5A52]">
              <span>Sudah bayar ke kasir</span>
              <RupiahText amount={balance.totalPaid} className="font-medium text-[#1C1A17]" />
            </div>
            <div className="flex items-baseline justify-between border-t border-dashed border-[#E7E0D5] pt-2 font-semibold">
              <span
                className={cn(
                  balance.netBalance > 0
                    ? "text-[#047857]"
                    : balance.netBalance < 0
                      ? "text-[var(--owe)]"
                      : "text-[#5F5A52]",
                )}
              >
                {balance.netBalance > 0
                  ? "Terima balik"
                  : balance.netBalance < 0
                    ? "Perlu transfer"
                    : "Sudah pas"}
              </span>
              <RupiahText
                amount={Math.abs(balance.netBalance)}
                className={cn(
                  balance.netBalance > 0
                    ? "text-[#047857]"
                    : balance.netBalance < 0
                      ? "text-[var(--owe)]"
                      : "text-[#5F5A52]",
                )}
              />
            </div>
          </div>
        ) : null}
      </div>
    </BottomSheet>
  );
}
