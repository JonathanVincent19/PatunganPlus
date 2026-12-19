"use client";

import * as React from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  HelpCircle,
  Loader2,
  ReceiptText,
  Wallet,
} from "lucide-react";
import { PaidEditReview } from "@/components/bill/paid-edit-review";
import { UnclaimedWarningBanner } from "@/components/bill/unclaimed-warning-banner";
import { AvatarBadge } from "@/components/room/avatar-badge";
import { LunasCelebrationOverlay } from "@/components/settlement/lunas-celebration-overlay";
import { MediatorExplainerSheet } from "@/components/settlement/mediator-explainer-sheet";
import { ParticipantOrdersSheet } from "@/components/settlement/participant-orders-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RupiahText } from "@/components/ui/rupiah-text";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import type { RoomSettlementResult, SimplifiedTransfer } from "@/lib/engine";
import type { BillRecord, ParticipantRecord, SettlementRecord } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

interface SettlementViewProps {
  roomTitle: string;
  participants: readonly ParticipantRecord[];
  bills: readonly BillRecord[];
  settlementResult: RoomSettlementResult;
  settlements: readonly SettlementRecord[];
  activeParticipantId: string | null;
  /** Peserta yang rekeningnya boleh diedit dari browser ini. */
  selfParticipantId: string | null;
  unclaimedCount: number;
  togglingTransferKey: string | null;
  copiedWhatsApp: boolean;
  onTogglePaid: (transfer: SimplifiedTransfer, nextIsPaid: boolean) => void;
  onJumpToUnclaimed: () => void;
  onGoToParticipants: () => void;
  onOpenIdentityPicker: () => void;
  onCopyWhatsApp: () => void;
}

interface AggregatedParticipantBreakdown {
  itemsSubtotal: number;
  taxShare: number;
  serviceShare: number;
  discountShare: number;
  roundingShare: number;
}

function getTransferKey(fromParticipantId: string, toParticipantId: string): string {
  return `${fromParticipantId}:${toParticipantId}`;
}

export function SettlementView({
  roomTitle,
  participants,
  bills,
  settlementResult,
  settlements,
  activeParticipantId,
  selfParticipantId,
  unclaimedCount,
  togglingTransferKey,
  copiedWhatsApp,
  onTogglePaid,
  onJumpToUnclaimed,
  onGoToParticipants,
  onOpenIdentityPicker,
  onCopyWhatsApp,
}: SettlementViewProps) {
  const [copiedAccountKey, setCopiedAccountKey] = React.useState<string | null>(null);
  const [expandedParticipantIds, setExpandedParticipantIds] = React.useState<Record<string, boolean>>({});
  const [inspectingParticipantId, setInspectingParticipantId] = React.useState<string | null>(null);

  const participantMap = React.useMemo(() => {
    const map = new Map<string, ParticipantRecord>();
    for (const participant of participants) {
      map.set(participant.id, participant);
    }
    return map;
  }, [participants]);

  const settlementMap = React.useMemo(() => {
    const map = new Map<string, SettlementRecord>();
    for (const record of settlements) {
      map.set(getTransferKey(record.fromParticipantId, record.toParticipantId), record);
    }
    return map;
  }, [settlements]);

  const breakdownByParticipant = React.useMemo(() => {
    const totals = new Map<string, AggregatedParticipantBreakdown>();
    for (const billResult of settlementResult.billResults) {
      for (const [participantId, breakdown] of Object.entries(billResult.participantBreakdowns)) {
        const current = totals.get(participantId) ?? {
          itemsSubtotal: 0,
          taxShare: 0,
          serviceShare: 0,
          discountShare: 0,
          roundingShare: 0,
        };
        totals.set(participantId, {
          itemsSubtotal: current.itemsSubtotal + breakdown.itemsSubtotal,
          taxShare: current.taxShare + breakdown.taxShare,
          serviceShare: current.serviceShare + breakdown.serviceShare,
          discountShare: current.discountShare + breakdown.discountShare,
          roundingShare: current.roundingShare + breakdown.roundingShare,
        });
      }
    }
    return totals;
  }, [settlementResult.billResults]);

  const paidOutsideCurrentTransfers = React.useMemo(() => {
    const current = new Set(settlementResult.transfers.map((transfer) =>
      getTransferKey(transfer.fromParticipantId, transfer.toParticipantId)));
    return settlements.filter((record) =>
      record.isPaid && !current.has(getTransferKey(record.fromParticipantId, record.toParticipantId)),
    ).map((record) => ({
      fromId: record.fromParticipantId, toId: record.toParticipantId,
      paidAmount: record.amount, nextAmount: null,
    }));
  }, [settlementResult.transfers, settlements]);

  const allTransfersPaid = React.useMemo(() => {
    if (settlementResult.transfers.length === 0 || unclaimedCount > 0 || paidOutsideCurrentTransfers.length > 0) {
      return false;
    }
    return settlementResult.transfers.every((transfer) => {
      const record = settlementMap.get(
        getTransferKey(transfer.fromParticipantId, transfer.toParticipantId),
      );
      return Boolean(record?.isPaid && record.amount === transfer.amount);
    });
  }, [settlementResult.transfers, settlementMap, unclaimedCount, paidOutsideCurrentTransfers.length]);

  const [showCelebration, setShowCelebration] = React.useState(false);
  const [mediatorExplainerOpen, setMediatorExplainerOpen] = React.useState(false);
  const prevAllPaidRef = React.useRef<boolean>(allTransfersPaid);

  React.useEffect(() => {
    if (!prevAllPaidRef.current && allTransfersPaid) {
      setShowCelebration(true);
    } else if (!allTransfersPaid) {
      setShowCelebration(false);
    }
    prevAllPaidRef.current = allTransfersPaid;
  }, [allTransfersPaid]);

  const handleCopyAccount = async (key: string, accountText: string) => {
    try {
      await navigator.clipboard.writeText(accountText);
      setCopiedAccountKey(key);
      window.setTimeout(() => {
        setCopiedAccountKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // Abaikan jika browser membatasi clipboard
    }
  };

  const toggleParticipantDetails = (participantId: string) => {
    setExpandedParticipantIds((prev) => ({
      ...prev,
      [participantId]: !prev[participantId],
    }));
  };

  const totalRoundingAdjustment = bills.reduce((sum, bill) => sum + bill.roundingAdjustment, 0);

  const celebrationParticipantLines = React.useMemo(
    () =>
      settlementResult.participantBalances.flatMap((balance) => {
        const participant = participantMap.get(balance.participantId);
        if (!participant) return [];
        return [{ id: balance.participantId, name: participant.name, amount: balance.totalOwed }];
      }),
    [settlementResult.participantBalances, participantMap],
  );

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {allTransfersPaid ? (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/logomark.png"
                  alt=""
                  className="h-9 w-9 object-contain mix-blend-multiply"
                />
              </div>
            ) : null}
            <div>
              <p className="text-xs font-medium text-[#047857]">Total {bills.length} struk</p>
              <p className="mt-1 text-2xl font-bold text-[#1C1A17]">
                <RupiahText amount={settlementResult.totalRoomSpend} />
              </p>
            </div>
          </div>
          {allTransfersPaid ? (
            <span className="stamp-lunas shrink-0 px-2.5 py-1 text-xs">Lunas</span>
          ) : settlementResult.isExpenseMediatorActive ? (
            <Badge variant="success" className="shrink-0">
              Mode Expense Mediator
            </Badge>
          ) : null}
        </div>

        <p className="mt-1.5 text-xs leading-relaxed text-[#1C1A17]">
          {allTransfersPaid ? (
            "Beres semua. Nggak ada yang nyangkut. Sampai nongkrong berikutnya."
          ) : bills.length === 0 ? (
            "Belum ada struk yang masuk. Tambahkan struk pertama untuk mulai hitung patungan"
          ) : unclaimedCount > 0 && settlementResult.transfers.length === 0 ? (
            "Bagikan link room supaya teman bisa gabung dan tap pesanannya"
          ) : settlementResult.transfers.length === 0 ? (
            "Semua sudah impas, nggak perlu transfer lagi"
          ) : (
            <>
              Cuma{" "}
              <strong className="font-semibold">
                {settlementResult.transfers.length} transfer
              </strong>{" "}
              biar semua beres, sudah termasuk pajak &amp; service
            </>
          )}
        </p>

        {settlementResult.isExpenseMediatorActive && !allTransfersPaid ? (
          <p className="mt-1.5 text-xs leading-relaxed text-[#065F46]">
            Saling talang antar pembayar otomatis dihitung bersih, jadi nggak perlu transfer
            bolak-balik.
          </p>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCopyWhatsApp}
            className="border-[#A7F3D0] bg-white text-[#047857] hover:bg-[#D1FAE5]/40"
          >
            {copiedWhatsApp ? (
              <>
                <Check className="h-4 w-4" strokeWidth={1.5} />
                Ringkasan tersalin
              </>
            ) : (
              <>
                <WhatsAppIcon className="h-4 w-4" />
                Salin untuk WhatsApp
              </>
            )}
          </Button>
          {settlementResult.isExpenseMediatorActive ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMediatorExplainerOpen(true)}
              className="text-[#065F46] hover:bg-[#D1FAE5]/60 hover:text-[#063B2B]"
            >
              <HelpCircle className="h-4 w-4" strokeWidth={1.5} />
              Lihat cara hitungnya
            </Button>
          ) : null}
        </div>
      </div>

      {unclaimedCount > 0 ? (
        <UnclaimedWarningBanner
          unclaimedCount={unclaimedCount}
          totalUnclaimedAmount={settlementResult.totalUnclaimed}
          actionLabel="Tap sekarang"
          onJumpToUnclaimed={onJumpToUnclaimed}
        />
      ) : null}

      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#1C1A17]">Siapa bayar siapa</h2>
          {settlementResult.isExpenseMediatorActive && allTransfersPaid ? (
            <Badge variant="success">Mode Expense Mediator</Badge>
          ) : null}
        </div>

        {paidOutsideCurrentTransfers.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Pembayaran perlu ditinjau</h3>
            <PaidEditReview changes={paidOutsideCurrentTransfers} participants={participants} />
          </div>
        )}
        {settlementResult.transfers.length === 0 ? (
          <div className="rounded-2xl border border-[#E7E0D5] bg-white p-5 text-center text-xs text-[#8C857A]">
            {bills.length === 0
              ? "Tambahkan struk dulu untuk melihat siapa bayar siapa"
              : participants.length <= 1 && unclaimedCount > 0
                ? "Baru 1 orang di room ini. Bagikan link room supaya teman bisa gabung dan pilih menunya"
                : unclaimedCount > 0
                  ? "Belum ada transfer karena masih ada menu yang belum dipilih"
                  : "Belum ada kewajiban transfer saat ini"}
          </div>
        ) : (
          <div className="space-y-2.5">
            {settlementResult.transfers.map((transfer) => {
              const key = getTransferKey(transfer.fromParticipantId, transfer.toParticipantId);
              const from = participantMap.get(transfer.fromParticipantId);
              const to = participantMap.get(transfer.toParticipantId);
              const record = settlementMap.get(key);

              const isPaidExact = Boolean(record?.isPaid && record.amount === transfer.amount);
              const isAmountChanged = Boolean(record?.isPaid && record.amount !== transfer.amount);
              const isToggling = togglingTransferKey === key;

              const isSender = activeParticipantId === transfer.fromParticipantId;
              const isReceiver = activeParticipantId === transfer.toParticipantId;
              const canToggleTransfer = isSender || isReceiver;

              const accountCopyValue = to?.paymentAccount?.trim() || to?.paymentMethod?.trim() || "";
              const hasAccount = Boolean(to?.paymentMethod || to?.paymentAccount);
              const isAccountCopied = copiedAccountKey === key;

              return (
                <div
                  key={key}
                  className={cn(
                    "space-y-3 rounded-2xl border p-4",
                    isPaidExact
                      ? "border-[#A7F3D0] bg-[#ECFDF5]/45"
                      : isAmountChanged
                        ? "border-[#FCD34D] bg-[#FEF3C7]/35"
                        : "border-[#E7E0D5] bg-white",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex shrink-0 items-center gap-1">
                        <AvatarBadge
                          name={from?.name ?? "?"}
                          color={from?.avatarColor ?? "slate"}
                          size="sm"
                          singleInitial
                        />
                        <ArrowRight className="h-3.5 w-3.5 text-[#8C857A]" strokeWidth={1.5} />
                        <AvatarBadge
                          name={to?.name ?? "?"}
                          color={to?.avatarColor ?? "slate"}
                          size="sm"
                          singleInitial
                        />
                      </div>

                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#1C1A17]">
                          {from?.name ?? "Pengirim"} → {to?.name ?? "Penerima"}
                        </p>
                        <p className="mt-0.5 text-lg font-bold text-[#1C1A17]">
                          <RupiahText amount={transfer.amount} />
                        </p>
                      </div>
                    </div>

                    {isPaidExact ? (
                      <Badge variant="lunas" className="shrink-0">
                        <CheckCircle2 className="h-3 w-3" strokeWidth={1.5} />
                        Lunas
                      </Badge>
                    ) : isAmountChanged ? (
                      <Badge variant="warning" className="shrink-0">
                        <AlertCircle className="h-3 w-3" strokeWidth={1.5} />
                        Nominal berubah
                      </Badge>
                    ) : (
                      <Badge variant="waiting" className="shrink-0">
                        <Clock className="h-3 w-3" strokeWidth={1.5} />
                        Menunggu
                      </Badge>
                    )}
                  </div>

                  {isAmountChanged && record ? (
                    <div className="rounded-xl border border-[#FCD34D] bg-[#FEF3C7] px-3 py-2 text-xs leading-relaxed text-[#92400E]">
                      {(() => {
                        const amountDelta = transfer.amount - record.amount;
                        return (
                          <>
                            Sudah lunas{" "}
                            <RupiahText amount={record.amount} className="font-semibold" />, sekarang
                            jadi{" "}
                            <RupiahText amount={transfer.amount} className="font-semibold" />{" "}
                            {amountDelta > 0 ? (
                              <>
                                (kurang transfer{" "}
                                <RupiahText amount={amountDelta} className="font-semibold" /> lagi).
                              </>
                            ) : (
                              <>
                                (kelebihan{" "}
                                <RupiahText
                                  amount={Math.abs(amountDelta)}
                                  className="font-semibold"
                                />
                                ).
                              </>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  ) : null}

                  <div className="space-y-2.5 border-t border-[#E7E0D5]/80 pt-2.5">
                    {hasAccount ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E7E0D5]/80 bg-[#FAF7F2] px-3 py-1">
                        <div className="flex min-w-0 items-center gap-2">
                          <Wallet className="h-3.5 w-3.5 shrink-0 text-[#8C857A]" strokeWidth={1.5} />
                          <span className="font-receipt-mono min-w-0 truncate text-xs font-medium text-[#1C1A17]">
                            {[to?.paymentMethod, to?.paymentAccount].filter(Boolean).join(" ")}
                          </span>
                        </div>
                        {accountCopyValue ? (
                          <button
                            type="button"
                            onClick={() => handleCopyAccount(key, accountCopyValue)}
                            aria-label={
                              isAccountCopied ? "Nomor rekening tersalin" : "Salin nomor rekening"
                            }
                            title={
                              isAccountCopied ? "Nomor rekening tersalin" : "Salin nomor rekening"
                            }
                            className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[#5F5A52] transition-[background-color,color] duration-150 ease-out hover:bg-[#F2EEE6] hover:text-[#1C1A17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                          >
                            {isAccountCopied ? (
                              <Check className="h-4 w-4 text-[#047857]" strokeWidth={1.5} />
                            ) : (
                              <Copy className="h-4 w-4" strokeWidth={1.5} />
                            )}
                          </button>
                        ) : null}
                      </div>
                    ) : transfer.toParticipantId === selfParticipantId ? (
                      <button
                        type="button"
                        onClick={onGoToParticipants}
                        className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#E7E0D5] bg-[#FAF7F2] px-3 text-xs font-medium text-[#047857] transition-[background-color,border-color] duration-150 ease-out hover:border-[#047857] hover:bg-[#ECFDF5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                      >
                        <Wallet className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                        Isi rekeningmu biar gampang ditransfer
                      </button>
                    ) : (
                      <p className="flex items-center justify-center gap-1.5 rounded-xl bg-[#FAF7F2] px-3 py-2 text-center text-xs text-[#8C857A]">
                        <Wallet className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                        {to?.name ?? "Penerima"} belum isi rekening
                      </p>
                    )}

                    {!canToggleTransfer ? (
                      !activeParticipantId ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="w-full"
                          onClick={onOpenIdentityPicker}
                        >
                          Pilih namamu untuk tandai lunas
                        </Button>
                      ) : (
                        <p className="rounded-xl bg-[#FAF7F2] px-3 py-2 text-center text-xs text-[#8C857A]">
                          Konfirmasi dilakukan oleh {from?.name ?? "pengirim"} atau{" "}
                          {to?.name ?? "penerima"}
                        </p>
                      )
                    ) : isPaidExact ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full"
                        disabled={isToggling}
                        onClick={() => onTogglePaid(transfer, false)}
                      >
                        {isToggling ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                        ) : (
                          "Batalkan lunas"
                        )}
                      </Button>
                    ) : isAmountChanged ? (
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="w-full"
                          disabled={isToggling}
                          onClick={() => onTogglePaid(transfer, false)}
                        >
                          Belum bayar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="w-full"
                          disabled={isToggling}
                          onClick={() => onTogglePaid(transfer, true)}
                        >
                          {isToggling ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                          ) : (
                            "Konfirmasi lunas"
                          )}
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        className="w-full"
                        disabled={isToggling}
                        onClick={() => onTogglePaid(transfer, true)}
                      >
                        {isToggling ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                        ) : (
                          <>
                            <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
                            {isReceiver ? "Sudah masuk" : "Sudah bayar"}
                          </>
                        )}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {settlementResult.totalRoomSpend > 0 ? (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#FCD34D] bg-[#FEF3C7] p-3.5 text-xs text-[#92400E]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" strokeWidth={1.5} />
          <p className="leading-relaxed">
            {totalRoundingAdjustment !== 0 ? (
              <>
                Total pas dengan struk. Termasuk penyesuaian pembulatan struk{" "}
                <RupiahText amount={totalRoundingAdjustment} className="font-semibold" /> yang dibagi
                merata agar jumlahnya sama persis.
              </>
            ) : (
              "Total pas dengan struk. Sisa pembulatan (jika ada) otomatis diratakan 1 rupiah per orang sesuai sisa terbesar, supaya jumlahnya sama persis."
            )}
          </p>
        </div>
      ) : null}

      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold text-[#1C1A17]">Rincian per orang</h2>
        <div className="space-y-2">
          {settlementResult.participantBalances.map((balance) => {
            const participant = participantMap.get(balance.participantId);
            if (!participant) return null;

            const details = breakdownByParticipant.get(balance.participantId) ?? {
              itemsSubtotal: 0,
              taxShare: 0,
              serviceShare: 0,
              discountShare: 0,
              roundingShare: 0,
            };
            const isExpanded = Boolean(expandedParticipantIds[balance.participantId]);
            const claimedBillsCount = bills.filter((bill) =>
              bill.items.some((item) =>
                item.claims.some((claim) => claim.participantId === balance.participantId),
              ),
            ).length;

            return (
              <div
                key={balance.participantId}
                className="rounded-2xl border border-[#E7E0D5] bg-white p-3.5"
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleParticipantDetails(balance.participantId)}
                  className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <AvatarBadge
                      name={participant.name}
                      color={participant.avatarColor}
                      size="sm"
                      singleInitial
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#1C1A17]">
                        {participant.name}
                      </p>
                      <p className="text-[11px] text-[#8C857A]">
                        Bayar <RupiahText amount={balance.totalPaid} /> · Bagian{" "}
                        <RupiahText amount={balance.totalOwed} />
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-right">
                      {balance.netBalance > 0 ? (
                        <>
                          <span className="block text-[11px] font-medium text-[#047857]">
                            Terima balik
                          </span>
                          <RupiahText
                            amount={balance.netBalance}
                            className="text-xs font-semibold text-[#047857]"
                          />
                        </>
                      ) : balance.netBalance < 0 ? (
                        <>
                          <span className="block text-[11px] font-medium text-[var(--owe)]">
                            Perlu transfer
                          </span>
                          <RupiahText
                            amount={Math.abs(balance.netBalance)}
                            className="text-xs font-semibold text-[var(--owe)]"
                          />
                        </>
                      ) : (
                        <span className="text-xs font-medium text-[#8C857A]">Sudah pas</span>
                      )}
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4 text-[#8C857A]" strokeWidth={1.5} />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-[#8C857A]" strokeWidth={1.5} />
                    )}
                  </div>
                </button>

                {isExpanded ? (
                  <div className="mt-3 space-y-3 border-t border-[#E7E0D5] pt-3 text-xs text-[#5F5A52]">
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold text-[#8C857A]">
                        Bagian konsumsi murni
                      </p>
                      <div className="flex justify-between">
                        <span>Subtotal pesanan</span>
                        <RupiahText amount={details.itemsSubtotal} />
                      </div>
                      {details.taxShare > 0 ? (
                        <div className="flex justify-between">
                          <span>Pajak / PB1</span>
                          <RupiahText amount={details.taxShare} />
                        </div>
                      ) : null}
                      {details.serviceShare > 0 ? (
                        <div className="flex justify-between">
                          <span>Service charge</span>
                          <RupiahText amount={details.serviceShare} />
                        </div>
                      ) : null}
                      {details.discountShare > 0 ? (
                        <div className="flex justify-between text-[#047857]">
                          <span>Diskon</span>
                          <RupiahText amount={-details.discountShare} />
                        </div>
                      ) : null}
                      {details.roundingShare !== 0 ? (
                        <div className="flex justify-between">
                          <span>Pembulatan</span>
                          <RupiahText amount={details.roundingShare} />
                        </div>
                      ) : null}
                      <div className="flex justify-between border-t border-dashed border-[#E7E0D5] pt-1.5 font-semibold text-[#1C1A17]">
                        <span>Total bagian</span>
                        <RupiahText amount={balance.totalOwed} />
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() => setInspectingParticipantId(balance.participantId)}
                    >
                      <ReceiptText className="h-4 w-4" strokeWidth={1.5} />
                      {claimedBillsCount > 0
                        ? `Lihat pesanan per struk (${claimedBillsCount} struk)`
                        : "Lihat pesanan per struk"}
                    </Button>

                    <div className="space-y-1.5 border-t border-dashed border-[#E7E0D5] pt-2.5">
                      <p className="text-[11px] font-semibold text-[#8C857A]">
                        Perhitungan talangan
                      </p>
                      <div className="flex justify-between">
                        <span>Sudah bayar ke kasir</span>
                        <RupiahText amount={balance.totalPaid} />
                      </div>
                      <div className="flex justify-between font-semibold">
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
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      <ParticipantOrdersSheet
        participant={inspectingParticipantId ? (participantMap.get(inspectingParticipantId) ?? null) : null}
        bills={bills}
        billResults={settlementResult.billResults}
        participantMap={participantMap}
        balance={
          inspectingParticipantId
            ? (settlementResult.participantBalances.find(
                (b) => b.participantId === inspectingParticipantId,
              ) ?? null)
            : null
        }
        onClose={() => setInspectingParticipantId(null)}
      />

      <MediatorExplainerSheet
        open={mediatorExplainerOpen}
        bills={bills}
        settlementResult={settlementResult}
        participantMap={participantMap}
        onClose={() => setMediatorExplainerOpen(false)}
      />

      <LunasCelebrationOverlay
        open={showCelebration}
        roomTitle={roomTitle}
        billCount={bills.length}
        transferCount={settlementResult.transfers.length}
        isExpenseMediatorActive={settlementResult.isExpenseMediatorActive}
        totalRoomSpend={settlementResult.totalRoomSpend}
        participantLines={celebrationParticipantLines}
        onClose={() => setShowCelebration(false)}
        onCopyWhatsApp={onCopyWhatsApp}
      />
    </div>
  );
}
