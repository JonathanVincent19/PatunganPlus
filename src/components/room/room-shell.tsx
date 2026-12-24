"use client";

import { exactSubtotal } from "@/lib/engine/precision";
import { FeedbackButton } from "@/components/feedback/feedback-sheet";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  ImageIcon,
  Loader2,
  Pencil,
  PenLine,
  Share2,
  UsersRound,
  Scissors,
  ChevronDown,
  Trash2,
} from "lucide-react";
import { isSharedFee } from "@/lib/utils/receipt-review";
import { ShareItemsSheet, type ShareTarget } from "@/components/bill/share-items-sheet";
import { saveBillAction, deleteBillAction, getReceiptSignedUrlAction, splitBillItemAction } from "@/actions/bill";
import { setItemClaimAction } from "@/actions/claim";
import { upsertParticipantAction } from "@/actions/participant";
import { toggleSettlementPaidAction } from "@/actions/settlement";
import { BillEditorForm } from "@/components/bill/bill-editor-form";
import type { ActionResult } from "@/actions/types";
import type { BillEditResult } from "@/lib/supabase/bill-edit";
import { PaidEditReview } from "@/components/bill/paid-edit-review";
import { SplitItemSheet } from "@/components/bill/split-item-sheet";
import { ClaimableItemCard } from "@/components/bill/claimable-item-card";
import {
  ReceiptUploadSheet,
  type OcrReadyPayload,
} from "@/components/bill/receipt-upload-sheet";
import { UnclaimedWarningBanner } from "@/components/bill/unclaimed-warning-banner";
import { AvatarBadge } from "@/components/room/avatar-badge";
import { AvatarStack } from "@/components/room/avatar-stack";
import { CreateRoomForm } from "@/components/room/create-room-form";
import { IdentityBar, type QuickJoinPayload } from "@/components/room/identity-bar";
import { ParticipantsSheet } from "@/components/room/participants-sheet";
import { RoomExpiry } from "@/components/room/room-expiry";
import { SettlementView } from "@/components/settlement/settlement-view";
import { Button } from "@/components/ui/button";
import { RupiahText } from "@/components/ui/rupiah-text";
import { BottomSheet } from "@/components/ui/sheet";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { useRoomRealtime } from "@/hooks/use-room-realtime";
import {
  calculateRoomBalances,
  formatWhatsAppSummary,
  type SimplifiedTransfer,
} from "@/lib/engine";
import {
  AVATAR_COLORS,
  type AvatarColor,
  type BillRecord,
  type BillItemRecord,
  type ParticipantRecord,
  type RoomSnapshot,
} from "@/lib/supabase/types";
import { computeBillTotals, type SaveBillInput, type SplitBillItemInput } from "@/lib/validators/bill";
import { MAX_ITEMS_PER_BILL } from "@/lib/validators/limits";
import { buildEditedBill, getPaidTransferChanges, splitItemPrices, toEngineBills } from "@/lib/utils/bill-edit";
import { cn } from "@/lib/utils";
import { applyOptimisticClaim } from "@/lib/utils/optimistic-claims";
import { applyOptimisticSettlementToggle } from "@/lib/utils/optimistic-settlements";
import {
  getActiveParticipantIds,
  getIdentityState,
  resolveHostParticipantId,
} from "@/lib/utils/identity-lock";
import { loadRoomHost, loadRoomIdentity, saveRoomIdentity } from "@/lib/utils/room-identity";

type RoomTab = "bills" | "participants" | "summary";

export function RoomShell({
  snapshot,
  demoMode = false,
  billEditDemoMode = false,
}: {
  snapshot: RoomSnapshot;
  demoMode?: boolean;
  billEditDemoMode?: boolean;
}) {
  const router = useRouter();
  const [roomSnapshot, setRoomSnapshot] = React.useState<RoomSnapshot>(snapshot);
  const [activeTab, setActiveTab] = React.useState<RoomTab>("bills");
  const [selectedBillId, setSelectedBillId] = React.useState<string>(
    snapshot.bills[0]?.id ?? "",
  );
  const [activeParticipantId, setActiveParticipantId] = React.useState<string | null>(
    demoMode ? (snapshot.participants[0]?.id ?? null) : null,
  );
  const [hostParticipantId, setHostParticipantId] = React.useState<string | null>(
    demoMode ? (snapshot.participants[0]?.id ?? null) : null,
  );
  const [identityPickerOpen, setIdentityPickerOpen] = React.useState(false);
  const [pendingClaimItemId, setPendingClaimItemId] = React.useState<string | null>(null);
  const [highlightedItemId, setHighlightedItemId] = React.useState<string | null>(null);
  const hasAutoPromptedSlugRef = React.useRef<string | null>(null);

  const [demoCreateSheetOpen, setDemoCreateSheetOpen] = React.useState(false);
  const [demoPromptReason, setDemoPromptReason] = React.useState<string | null>(null);

  const [discard, setDiscard] = React.useState<"close" | "rescan" | null>(null);
  const [savingBill, setSavingBill] = React.useState(false);
  const [billSheetOpen, setBillSheetOpen] = React.useState(false);
  const [billSheetStep, setBillSheetStep] = React.useState<"upload" | "editor">("upload");
  const [editingRevision, setEditingRevision] = React.useState<string>();
  const [shareTarget, setShareTarget] = React.useState<ShareTarget | null>(null);
  const [splitTarget, setSplitTarget] = React.useState<{
    item: BillItemRecord; bill: BillRecord; revision: string;
  } | null>(null);
  const [demoLoaded, setDemoLoaded] = React.useState(false);
  const [noticeOpen, setNoticeOpen] = React.useState(false);
  const [editingBill, setEditingBill] = React.useState<BillRecord | null>(null);
  const [ocrDraftState, setOcrDraftState] = React.useState<OcrReadyPayload | null>(null);
  const [confirmDeleteBillId, setConfirmDeleteBillId] = React.useState<string | null>(null);
  const [deletingBillId, setDeletingBillId] = React.useState<string | null>(null);
  const [copiedLink, setCopiedLink] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const [receiptModalUrl, setReceiptModalUrl] = React.useState<string | null>(null);
  const [loadingReceiptUrl, setLoadingReceiptUrl] = React.useState(false);

  React.useEffect(() => {
    setRoomSnapshot(snapshot);
  }, [snapshot]);

  const demoStorageKey = `patungan-demo-bill-edit:v2:${snapshot.room.slug}`;
  React.useEffect(() => {
    if (!billEditDemoMode) return;
    function loadDemo() {
      try {
        const saved = window.localStorage.getItem(demoStorageKey);
        setRoomSnapshot(saved ? JSON.parse(saved) as RoomSnapshot : snapshot);
      } catch {
        setRoomSnapshot(snapshot);
      }
    }
    loadDemo();
    setDemoLoaded(true);
    function syncDemo(event: StorageEvent) {
      if (event.key === demoStorageKey) loadDemo();
    }
    window.addEventListener("storage", syncDemo);
    return () => window.removeEventListener("storage", syncDemo);
  }, [billEditDemoMode, demoStorageKey, snapshot]);

  const { status: realtimeStatus, getClientId, syncNow, scheduleDebouncedSync } = useRoomRealtime({
    roomId: roomSnapshot.room.id,
    roomSlug: roomSnapshot.room.slug,
    enabled: !demoMode,
    onSnapshot: React.useCallback((freshSnapshot: RoomSnapshot) => {
      setRoomSnapshot(freshSnapshot);
    }, []),
  });

  // Muat identitas aktif dan status Host dari storage secara aman pasca hydration
  React.useEffect(() => {
    const slug = roomSnapshot.room.slug;
    const savedId = loadRoomIdentity(slug);
    const resolvedHostId = resolveHostParticipantId({
      demoMode,
      storedHostId: loadRoomHost(slug),
      ownerId: roomSnapshot.room.ownerId,
      hostVerified: roomSnapshot.room.hostVerified,
      participants: roomSnapshot.participants,
    });
    setHostParticipantId(resolvedHostId);

    const hasParticipant = (id: string | null) =>
      id !== null && roomSnapshot.participants.some((p) => p.id === id);
    const reserved = roomSnapshot.room.ownerId && !resolvedHostId ? roomSnapshot.room.ownerId : null;
    if (savedId && savedId !== reserved && hasParticipant(savedId)) {
      setActiveParticipantId(savedId);
      hasAutoPromptedSlugRef.current = slug;
    } else if (!demoMode && hasParticipant(resolvedHostId)) {
      setActiveParticipantId(resolvedHostId);
      if (resolvedHostId) saveRoomIdentity(slug, resolvedHostId);
      hasAutoPromptedSlugRef.current = slug;
    } else if (!demoMode) {
      setActiveParticipantId((prev) =>
        prev && prev !== reserved && roomSnapshot.participants.some((p) => p.id === prev) ? prev : null,
      );
      if (hasAutoPromptedSlugRef.current !== roomSnapshot.room.slug) {
        hasAutoPromptedSlugRef.current = roomSnapshot.room.slug;
        setIdentityPickerOpen(true);
      }
    }
  }, [roomSnapshot.room.slug, roomSnapshot.room.ownerId, roomSnapshot.room.hostVerified, roomSnapshot.participants, demoMode]);

  React.useEffect(() => {
    if (roomSnapshot.bills.length === 0) {
      setSelectedBillId("");
      return;
    }
    const stillExists = roomSnapshot.bills.some((b) => b.id === selectedBillId);
    if (!stillExists) {
      setSelectedBillId(roomSnapshot.bills[0]?.id ?? "");
    }
  }, [roomSnapshot.bills, selectedBillId]);

  const participantMap = React.useMemo(() => {
    const map = new Map<string, ParticipantRecord>();
    for (const participant of roomSnapshot.participants) {
      map.set(participant.id, participant);
    }
    return map;
  }, [roomSnapshot.participants]);

  const activeParticipant = React.useMemo(
    () => (activeParticipantId ? participantMap.get(activeParticipantId) ?? null : null),
    [activeParticipantId, participantMap],
  );

  const identityState = React.useMemo(
    () => getIdentityState(hostParticipantId, activeParticipant?.id ?? null),
    [hostParticipantId, activeParticipant],
  );
  const ownerId = roomSnapshot.room.ownerId ?? hostParticipantId;
  const hostParticipant = ownerId
    ? (participantMap.get(ownerId) ?? null)
    : null;
  const activeParticipantIds = React.useMemo(
    () => getActiveParticipantIds(roomSnapshot.bills),
    [roomSnapshot.bills],
  );

  const activeBill = React.useMemo(
    () =>
      roomSnapshot.bills.find((b) => b.id === selectedBillId) ?? roomSnapshot.bills[0] ?? null,
    [roomSnapshot.bills, selectedBillId],
  );

  const itemNumbers = React.useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const item of activeBill?.items ?? []) {
      const key = item.name.trim().toLowerCase();
      const group = groups.get(key) ?? [];
      group.push(item.id);
      groups.set(key, group);
    }
    return new Map(Array.from(groups.values()).filter((group) => group.length > 1)
      .flatMap((group) => group.map((id, index) => [id, index + 1] as const)));
  }, [activeBill]);

  const { settlementResult, settlementCalcFailed } = React.useMemo(() => {
    const engineParticipants = roomSnapshot.participants.map((p) => ({
      id: p.id,
      name: p.name,
      paymentMethod: p.paymentMethod,
      paymentAccount: p.paymentAccount,
    }));
    try {
      return {
        settlementResult: calculateRoomBalances(
          engineParticipants,
          toEngineBills(roomSnapshot.bills),
        ),
        settlementCalcFailed: false,
      };
    } catch {
      // Data tersimpan yang tidak konsisten (mis. angka di luar batas aman) tidak boleh
      // membuat seluruh Room crash. Tampilkan hasil kosong dan beri tahu pengguna.
      return {
        settlementResult: calculateRoomBalances(engineParticipants, []),
        settlementCalcFailed: true,
      };
    }
  }, [roomSnapshot.participants, roomSnapshot.bills]);

  const unclaimedSummary = React.useMemo(() => {
    let count = 0;
    let firstUnclaimedBillId: string | null = null;
    let firstUnclaimedItemId: string | null = null;

    for (const bill of roomSnapshot.bills) {
      for (const item of bill.items) {
        if (item.claims.length === 0) {
          count += 1;
          if (!firstUnclaimedBillId) {
            firstUnclaimedBillId = bill.id;
            firstUnclaimedItemId = item.id;
          }
        }
      }
    }

    return {
      count,
      firstUnclaimedBillId,
      firstUnclaimedItemId,
    };
  }, [roomSnapshot.bills]);

  const activeBillSplit = React.useMemo(
    () =>
      activeBill
        ? settlementResult.billResults.find((r) => r.billId === activeBill.id) ?? null
        : null,
    [activeBill, settlementResult.billResults],
  );

  const activeParticipantBalance = React.useMemo(
    () =>
      activeParticipant
        ? settlementResult.participantBalances.find(
            (b) => b.participantId === activeParticipant.id,
          ) ?? null
        : null,
    [activeParticipant, settlementResult.participantBalances],
  );

  const persistIdentity = (participantId: string) => {
    setActiveParticipantId(participantId);
    saveRoomIdentity(roomSnapshot.room.slug, participantId);
  };

  const executeClaimMutation = async (
    billItemId: string,
    participantId: string,
    nextShareCount: number,
  ) => {
    setActionError(null);

    let previousShareCount = 0;
    for (const bill of roomSnapshot.bills) {
      const targetItem = bill.items.find((i) => i.id === billItemId);
      if (targetItem) {
        previousShareCount =
          targetItem.claims.find((c) => c.participantId === participantId)?.shareCount ?? 0;
        break;
      }
    }

    setRoomSnapshot((prev) => ({
      ...prev,
      bills: applyOptimisticClaim(prev.bills, {
        billItemId,
        participantId,
        shareCount: nextShareCount,
      }),
    }));

    if (demoMode) {
      return;
    }

    try {
      const result = await setItemClaimAction({
        roomSlug: roomSnapshot.room.slug,
        billItemId,
        participantId,
        shareCount: nextShareCount,
        senderClientId: getClientId(),
      });

      if (!result.ok) {
        setRoomSnapshot((prev) => ({
          ...prev,
          bills: applyOptimisticClaim(prev.bills, {
            billItemId,
            participantId,
            shareCount: previousShareCount,
          }),
        }));
        setActionError(result.error);
      } else if (roomSnapshot.room.billEditRevision) {
        scheduleDebouncedSync();
      }
    } catch {
      setRoomSnapshot((prev) => ({
        ...prev,
        bills: applyOptimisticClaim(prev.bills, {
          billItemId,
          participantId,
          shareCount: previousShareCount,
        }),
      }));
      setActionError("Gagal memperbarui klaim item. Periksa koneksi lalu coba lagi.");
    }
  };

  const handleSetClaim = (billItemId: string, nextShareCount: number) => {
    if (!activeParticipant) {
      setPendingClaimItemId(billItemId);
      setIdentityPickerOpen(true);
      return;
    }
    void executeClaimMutation(billItemId, activeParticipant.id, nextShareCount);
  };

  const handleSelectIdentity = (participantId: string) => {
    if (!identityState.isHost && participantId === ownerId) return;
    persistIdentity(participantId);
    setIdentityPickerOpen(false);
    if (pendingClaimItemId) {
      const targetId = pendingClaimItemId;
      setPendingClaimItemId(null);
      void executeClaimMutation(targetId, participantId, 1);
    }
  };

  const handleQuickJoinParticipant = async (
    payload: QuickJoinPayload,
  ): Promise<{ ok: true } | { ok: false; error: string }> => {
    const trimmedName = payload.name.trim();
    if (!trimmedName) {
      return { ok: false, error: "Nama peserta wajib diisi." };
    }

    if (demoMode) {
      const avatarColor: AvatarColor =
        AVATAR_COLORS[roomSnapshot.participants.length % AVATAR_COLORS.length] ?? "emerald";
      const newParticipant: ParticipantRecord = {
        id: `demo-guest-${Date.now()}`,
        roomId: roomSnapshot.room.id,
        name: trimmedName,
        paymentMethod: payload.paymentMethod,
        paymentAccount: payload.paymentAccount,
        avatarColor,
        createdAt: new Date().toISOString(),
      };
      setRoomSnapshot((prev) => ({
        ...prev,
        participants: [...prev.participants, newParticipant],
      }));
      handleSelectIdentity(newParticipant.id);
      showToast(`Masuk sebagai ${trimmedName} (mode contoh)`);
      return { ok: true };
    }

    try {
      const result = await upsertParticipantAction({
        roomSlug: roomSnapshot.room.slug,
        asSelf: true,
        name: trimmedName,
        paymentMethod: payload.paymentMethod,
        paymentAccount: payload.paymentAccount,
        senderClientId: getClientId(),
      });

      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      const fallbackColor: AvatarColor =
        AVATAR_COLORS[roomSnapshot.participants.length % AVATAR_COLORS.length] ?? "emerald";
      const avatarColor = (result.data.avatarColor as AvatarColor | undefined) ?? fallbackColor;

      const newParticipant: ParticipantRecord = {
        id: result.data.participantId,
        roomId: roomSnapshot.room.id,
        name: trimmedName,
        paymentMethod: payload.paymentMethod,
        paymentAccount: payload.paymentAccount,
        avatarColor,
        createdAt: new Date().toISOString(),
      };

      setRoomSnapshot((prev) => {
        if (prev.participants.some((p) => p.id === newParticipant.id)) {
          return prev;
        }
        return {
          ...prev,
          participants: [...prev.participants, newParticipant],
        };
      });

      const pendingTargetId = pendingClaimItemId;
      setPendingClaimItemId(null);
      setIdentityPickerOpen(false);
      persistIdentity(newParticipant.id);

      if (pendingTargetId) {
        void executeClaimMutation(pendingTargetId, newParticipant.id, 1);
      }

      showToast(`Masuk sebagai ${trimmedName}`);
      void syncNow();
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: "Gagal menyimpan namamu. Periksa koneksi internet lalu coba lagi.",
      };
    }
  };

  const handleJumpToUnclaimed = (preferredBillId?: string) => {
    let targetBillId = unclaimedSummary.firstUnclaimedBillId;
    let targetItemId = unclaimedSummary.firstUnclaimedItemId;

    if (preferredBillId) {
      const preferredBill = roomSnapshot.bills.find((b) => b.id === preferredBillId);
      const preferredItem = preferredBill?.items.find((i) => i.claims.length === 0);
      if (preferredBill && preferredItem) {
        targetBillId = preferredBill.id;
        targetItemId = preferredItem.id;
      }
    }

    if (!targetBillId || !targetItemId) return;

    setActiveTab("bills");
    setSelectedBillId(targetBillId);
    setHighlightedItemId(targetItemId);

    window.setTimeout(() => {
      document.getElementById(`bill-item-${targetItemId}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 80);

    window.setTimeout(() => {
      setHighlightedItemId((current) => (current === targetItemId ? null : current));
    }, 2200);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setActionError("Gagal menyalin tautan room.");
    }
  };

  const [splittingEqually, setSplittingEqually] = React.useState(false);
  const [togglingTransferKey, setTogglingTransferKey] = React.useState<string | null>(null);
  const [copiedWhatsApp, setCopiedWhatsApp] = React.useState(false);
  const [toastMessage, setToastMessage] = React.useState<string | null>(null);
  const toastTimerRef = React.useRef<number | null>(null);

  const showToast = React.useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  React.useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleToggleSettlementPaid = async (
    transfer: SimplifiedTransfer,
    nextIsPaid: boolean,
  ) => {
    if (!demoMode && !activeParticipant) {
      setIdentityPickerOpen(true);
      return;
    }

    const key = `${transfer.fromParticipantId}:${transfer.toParticipantId}`;
    setActionError(null);
    const previousSettlements = roomSnapshot.settlements;

    setRoomSnapshot((prev) => ({
      ...prev,
      settlements: applyOptimisticSettlementToggle(prev.settlements, {
        roomId: prev.room.id,
        fromParticipantId: transfer.fromParticipantId,
        toParticipantId: transfer.toParticipantId,
        amount: transfer.amount,
        isPaid: nextIsPaid,
      }),
    }));

    if (demoMode) {
      showToast(nextIsPaid ? "Ditandai lunas (mode contoh)." : "Status lunas dibatalkan.");
      return;
    }

    if (!activeParticipant) {
      return;
    }

    setTogglingTransferKey(key);
    try {
      const result = await toggleSettlementPaidAction({
        roomSlug: roomSnapshot.room.slug,
        expectedRevision: roomSnapshot.room.billEditRevision,
        actorParticipantId: activeParticipant.id,
        fromParticipantId: transfer.fromParticipantId,
        toParticipantId: transfer.toParticipantId,
        amount: transfer.amount,
        isPaid: nextIsPaid,
        senderClientId: getClientId(),
      });

      if (!result.ok) {
        setRoomSnapshot((prev) => ({ ...prev, settlements: previousSettlements }));
        setActionError(result.error);
        if (result.code === "BILL_EDIT_CONFLICT") await syncNow();
        return;
      }

      setRoomSnapshot((prev) => {
        const exists = prev.settlements.some(
          (item) =>
            item.fromParticipantId === result.data.fromParticipantId &&
            item.toParticipantId === result.data.toParticipantId,
        );
        return {
          ...prev,
          settlements: exists
            ? prev.settlements.map((item) =>
                item.fromParticipantId === result.data.fromParticipantId &&
                item.toParticipantId === result.data.toParticipantId
                  ? result.data
                  : item,
              )
            : [...prev.settlements, result.data],
        };
      });
      await syncNow();
      showToast(nextIsPaid ? "Transfer ditandai lunas." : "Status lunas dibatalkan.");
    } catch {
      setRoomSnapshot((prev) => ({ ...prev, settlements: previousSettlements }));
      setActionError("Gagal memperbarui status transfer. Periksa koneksi lalu coba lagi.");
    } finally {
      setTogglingTransferKey(null);
    }
  };

  const handleCopyWhatsAppSummary = async () => {
    try {
      const roomUrl =
        typeof window !== "undefined" ? window.location.href : `/room/${roomSnapshot.room.slug}`;
      const summaryText = formatWhatsAppSummary({
        roomTitle: roomSnapshot.room.title,
        roomUrl,
        billCount: roomSnapshot.bills.length,
        participants: roomSnapshot.participants.map((p) => ({
          id: p.id,
          name: p.name,
          paymentMethod: p.paymentMethod,
          paymentAccount: p.paymentAccount,
        })),
        settlement: settlementResult,
        settlementStatuses: roomSnapshot.settlements.map((s) => ({
          fromParticipantId: s.fromParticipantId,
          toParticipantId: s.toParticipantId,
          amount: s.amount,
          isPaid: s.isPaid,
        })),
      });

      await navigator.clipboard.writeText(summaryText);
      setCopiedWhatsApp(true);
      showToast("Ringkasan WhatsApp tersalin ke clipboard.");
      window.setTimeout(() => setCopiedWhatsApp(false), 2500);
    } catch {
      setActionError("Gagal menyalin ringkasan WhatsApp ke clipboard.");
    }
  };

  const [leaveConfirmOpen, setLeaveConfirmOpen] = React.useState(false);

  const openDemoCreateSheet = (reason?: string) => {
    setDemoPromptReason(
      reason ?? "Buat room asli untuk menyimpan struk, scan AI, dan undang teman via link.",
    );
    setDemoCreateSheetOpen(true);
  };

  const handleOpenAddBill = () => {
    if (demoMode) {
      openDemoCreateSheet("Simpan struk baru dan scan struk AI tersedia di room asli.");
      return;
    }
    setEditingBill(null);
    setOcrDraftState(null);
    setBillSheetStep("upload");
    setActionError(null);
    setBillSheetOpen(true);
  };

  const handleOpenAddManualBill = () => {
    if (demoMode) {
      openDemoCreateSheet("Ketik struk manual tersedia di room asli.");
      return;
    }
    setEditingBill(null);
    setOcrDraftState(null);
    setBillSheetStep("editor");
    setActionError(null);
    setBillSheetOpen(true);
  };

  const canShare = (billEditDemoMode || !demoMode) && !!roomSnapshot.room.billEditRevision &&
    roomSnapshot.participants.length > 1;
  const sharedFees = activeBill?.items.filter(i => !i.claims.length && (i.sharedFee ?? isSharedFee(i.name))) ?? [];
  function openShare(bill: BillRecord, ids: string[]) {
    const revision = roomSnapshot.room.billEditRevision;
    if (revision) setShareTarget({ bill, ids, revision });
  }

  const handleSplitUnclaimedEqually = async (billId: string) => {
    const targetBill = roomSnapshot.bills.find((b) => b.id === billId);
    if (!targetBill || roomSnapshot.participants.length === 0 || splittingEqually) {
      return;
    }

    const unclaimedItems = targetBill.items.filter((item) => item.claims.length === 0);
    if (unclaimedItems.length === 0) {
      return;
    }

    setActionError(null);
    if (canShare) {
      openShare(targetBill, unclaimedItems.map(i => i.id));
      return;
    }

    if (demoMode) {
      setRoomSnapshot((prev) => {
        let nextBills = prev.bills;
        for (const item of unclaimedItems) {
          for (const participant of prev.participants) {
            nextBills = applyOptimisticClaim(nextBills, {
              billItemId: item.id,
              participantId: participant.id,
              shareCount: 1,
            });
          }
        }
        return { ...prev, bills: nextBills };
      });
      return;
    }

    setSplittingEqually(true);
    setRoomSnapshot((prev) => {
      let nextBills = prev.bills;
      for (const item of unclaimedItems) {
        for (const participant of prev.participants) {
          nextBills = applyOptimisticClaim(nextBills, {
            billItemId: item.id,
            participantId: participant.id,
            shareCount: 1,
          });
        }
      }
      return { ...prev, bills: nextBills };
    });

    try {
      const clientId = getClientId();
      const results = await Promise.all(
        unclaimedItems.flatMap((item) =>
          roomSnapshot.participants.map((participant) =>
            setItemClaimAction({
              roomSlug: roomSnapshot.room.slug,
              billItemId: item.id,
              participantId: participant.id,
              shareCount: 1,
              senderClientId: clientId,
            }),
          ),
        ),
      );
      const firstFailed = results.find((res) => !res.ok);
      if (firstFailed && !firstFailed.ok) {
        setActionError(firstFailed.error);
      }
      await syncNow();
    } catch {
      setActionError("Gagal membagi rata item. Periksa koneksi lalu coba lagi.");
      await syncNow();
    } finally {
      setSplittingEqually(false);
    }
  };

  function saveDemoBill(draft: SaveBillInput): ActionResult<BillEditResult> {
    const bill = roomSnapshot.bills.find((row) => row.id === draft.billId);
    if (!bill || draft.expectedRevision !== roomSnapshot.room.billEditRevision) {
      return { ok: false, code: "BILL_EDIT_CONFLICT", error: "Room berubah. Buka lagi struknya." };
    }
    const items = draft.items.map((item) => ({ ...item, id: item.id ?? window.crypto.randomUUID() }));
    const owners = new Map(items.flatMap((item, index) =>
      item.splitOwners ? [[index, item.splitOwners] as const] : []));
    const edited = buildEditedBill(bill, { ...draft, ...computeBillTotals(draft) }, items, owners);
    const changes = getPaidTransferChanges(roomSnapshot, edited);
    if (changes.length > 0 && !draft.confirmPaidChanges) {
      return { ok: true, data: { paidChanges: changes } };
    }
    const updated: RoomSnapshot = {
      ...roomSnapshot,
      bills: roomSnapshot.bills.map((row) => row.id === edited.id ? edited : row),
      room: {
        ...roomSnapshot.room,
        billEditRevision: window.crypto.randomUUID(),
        billEditNotice: changes.length ? {
          id: window.crypto.randomUUID(), createdAt: new Date().toISOString(), title: bill.title, transfers: changes,
        } : roomSnapshot.room.billEditNotice,
      },
    };
    setRoomSnapshot(updated);
    try {
      window.localStorage.setItem(demoStorageKey, JSON.stringify(updated));
    } catch {
      // Mode contoh tetap dapat digunakan tanpa penyimpanan browser.
    }
    return { ok: true, data: { billId: edited.id } };
  }

  async function splitDemoBill(draft: SplitBillItemInput): Promise<ActionResult<BillEditResult>> {
    const bill = roomSnapshot.bills.find((row) => row.id === draft.billId);
    const item = bill?.items.find((row) => row.id === draft.itemId);
    const parts = item && bill ? splitItemPrices(item, draft.separated, bill.items.length) : null;
    if (!bill || !item || !parts) return { ok: false, error: "Item tidak bisa dipisah." };
    return saveDemoBill({
      ...bill, ...draft,
      items: bill.items.flatMap<SaveBillInput["items"][number]>((row) => row.id !== item.id ? [row] : parts.map((part, index) => ({
        ...part, notes: row.notes, sharedFee: row.sharedFee, isTaxable: row.isTaxable, hasService: row.hasService, name: row.name, id: index === 0 ? row.id : undefined,
        splitOwners: draft.owners[index]?.map((participantId) => ({
          participantId,
          shareCount: (index === 0 ? row.claims.find((claim) => claim.participantId === participantId)?.shareCount : 1) ?? 1,
        })),
      }))),
    });
  }

  const handleOpenEditBill = (bill: BillRecord) => {
    if (demoMode && !billEditDemoMode) {
      openDemoCreateSheet("Edit struk dan simpan perubahan tersedia di room asli.");
      return;
    }
    setEditingRevision(roomSnapshot.room.billEditRevision);
    setEditingBill(bill);
    setOcrDraftState(null);
    setBillSheetStep("editor");
    setActionError(null);
    setBillSheetOpen(true);
  };

  React.useEffect(() => {
    if (!billSheetOpen || billSheetStep !== "editor") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [billSheetOpen, billSheetStep]);

  const handleCloseBillSheet = () => {
    setSavingBill(false);
    setDiscard(null);
    setBillSheetOpen(false);
    setOcrDraftState(null);
    setEditingBill(null);
  };

  const handleDeleteBill = async (billId: string) => {
    setActionError(null);
    setDeletingBillId(billId);
    try {
      const result = await deleteBillAction({
        roomSlug: roomSnapshot.room.slug,
        billId,
        senderClientId: getClientId(),
      });
      if (!result.ok) {
        setActionError(result.error);
        setDeletingBillId(null);
        return;
      }
      setDeletingBillId(null);
      setConfirmDeleteBillId(null);
      await syncNow();
      router.refresh();
    } catch {
      setActionError("Gagal menghapus struk.");
      setDeletingBillId(null);
    }
  };

  const handleViewReceiptImage = async (billId: string) => {
    setActionError(null);
    setLoadingReceiptUrl(true);
    try {
      const result = await getReceiptSignedUrlAction({
        roomSlug: roomSnapshot.room.slug,
        billId,
      });
      setLoadingReceiptUrl(false);
      if (!result.ok) {
        setActionError(result.error);
        return;
      }
      setReceiptModalUrl(result.data.signedUrl);
    } catch {
      setLoadingReceiptUrl(false);
      setActionError("Gagal memuat foto struk.");
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#FAF7F2]">
      <header className="sticky top-0 z-30 border-b border-[#E7E0D5] bg-[#FAF7F2]">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (demoMode) {
                  router.push("/");
                  return;
                }
                setLeaveConfirmOpen(true);
              }}
              aria-label="Kembali ke beranda"
              className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[#1C1A17] transition-[background-color] duration-150 ease-out hover:bg-[#F2EEE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={1.5} />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logomark.png"
              alt=""
              className="h-7 w-7 shrink-0 object-contain mix-blend-multiply"
            />
            <div className="min-w-0">
              <h1 className="font-display truncate text-base font-bold text-[#1C1A17]">
                {roomSnapshot.room.title}
              </h1>
              <p className="truncate text-xs text-[#8C857A]">
                {roomSnapshot.bills.length} struk · {roomSnapshot.participants.length} orang
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("participants")}
              aria-label="Buka tab peserta dan rekening"
              className="inline-flex min-h-11 cursor-pointer items-center rounded-full px-1.5 transition-[background-color] duration-150 ease-out hover:bg-[#F2EEE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <AvatarStack
                participants={roomSnapshot.participants}
                maxVisible={4}
                size="sm"
                ringClassName="ring-[#FAF7F2]"
              />
            </button>

            <button
              type="button"
              onClick={handleCopyLink}
              aria-label={copiedLink ? "Link tersalin" : "Bagikan link room"}
              title={copiedLink ? "Link tersalin" : "Bagikan link room"}
              className={cn(
                "inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-[background-color,border-color,color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
                copiedLink
                  ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]"
                  : "border-[#E7E0D5] bg-white text-[#1C1A17] hover:bg-[#F2EEE6]",
              )}
            >
              {copiedLink ? (
                <>
                  <Check className="h-4 w-4" strokeWidth={1.5} />
                  <span className="hidden sm:inline">Tersalin</span>
                </>
              ) : (
                <Share2 className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>
          </div>
        </div>

        <div className="px-4 pb-2.5">
          <nav
            className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#F2EEE6] p-1"
            aria-label="Navigasi room"
          >
            <button
              type="button"
              onClick={() => setActiveTab("bills")}
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-[10px] px-2 text-xs font-semibold transition-[background-color,color] duration-150 ease-out",
                activeTab === "bills"
                  ? "bg-[#1C1A17] text-white"
                  : "text-[#5F5A52] hover:text-[#1C1A17]",
              )}
            >
              <span className="truncate">Struk ({roomSnapshot.bills.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("participants")}
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-[10px] px-2 text-xs font-semibold transition-[background-color,color] duration-150 ease-out",
                activeTab === "participants"
                  ? "bg-[#1C1A17] text-white"
                  : "text-[#5F5A52] hover:text-[#1C1A17]",
              )}
            >
              <span className="truncate">Peserta ({roomSnapshot.participants.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("summary")}
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-[10px] px-2 text-xs font-semibold transition-[background-color,color] duration-150 ease-out",
                activeTab === "summary"
                  ? "bg-[#1C1A17] text-white"
                  : "text-[#5F5A52] hover:text-[#1C1A17]",
              )}
            >
              <span className="truncate">Ringkasan</span>
            </button>
          </nav>
        </div>

        <IdentityBar
          participants={roomSnapshot.participants}
          activeParticipant={activeParticipant}
          hostParticipant={hostParticipant}
          isHost={identityState.isHost}
          isActingAsOther={identityState.isActingAsOther}
          canSwitchIdentity={identityState.canSwitchIdentity}
          activeParticipantIds={activeParticipantIds}
          realtimeStatus={realtimeStatus}
          pickerOpen={identityPickerOpen}
          hasPendingClaim={Boolean(pendingClaimItemId)}
          onOpenPicker={() => {
            if (identityState.canSwitchIdentity) setIdentityPickerOpen(true);
          }}
          onClosePicker={() => {
            setIdentityPickerOpen(false);
            setPendingClaimItemId(null);
          }}
          onSelectParticipant={handleSelectIdentity}
          onQuickJoin={handleQuickJoinParticipant}
        />
      </header>

      <main className="flex-1 space-y-4 px-4 py-4 pb-28">
        {!demoMode && roomSnapshot.room.expiresAt && (
          <RoomExpiry
            key={roomSnapshot.room.id}
            slug={roomSnapshot.room.slug}
            expiresAt={roomSnapshot.room.expiresAt}
            everHadBill={roomSnapshot.room.everHadBill ?? (roomSnapshot.bills.length > 0)}
            onExtended={() => showToast("Masa berlaku Room diperpanjang.")}
          />
        )}
        {demoMode && (
          <div className="flex items-center gap-2 rounded-2xl border border-[#A7F3D0] bg-[var(--primary-tint)] px-3 py-2 text-xs text-[var(--primary)]">
            <span className="min-w-0 flex-1 leading-snug font-medium">
              {!billEditDemoMode
                ? "Mode contoh interaktif — coba tap menu di struk dan lihat hitungannya langsung"
                : roomSnapshot.room.billEditNotice
                  ? "Contoh setelah lunas"
                  : snapshot.settlements.length > 0
                    ? "Contoh lunas · Edit biaya layanan jadi Rp50.000, lalu simpan."
                    : "Contoh · Ketuk Pisahkan item, lalu Pisahkan satu untuk saya."}
            </span>
            {billEditDemoMode && demoLoaded && (
              <Button variant="ghost" size="icon" aria-label="Ulangi contoh" title="Ulangi contoh"
                className="shrink-0 text-[var(--primary)] hover:bg-[var(--primary-soft)]"
                onClick={() => {
                  try { window.localStorage.removeItem(demoStorageKey); } catch { /* Simulasi lokal. */ }
                  setRoomSnapshot(snapshot);
                }}>
                <RotateCcw aria-hidden />
              </Button>
            )}
            <Button type="button" size="sm" onClick={() => openDemoCreateSheet()} className="shrink-0">
              Bikin room asli
            </Button>
          </div>
        )}

        {roomSnapshot.room.billEditNotice && (
          <div role="status">
            <button type="button" onClick={() => setNoticeOpen(true)}
              className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-soft)] px-3 py-2.5 text-left focus-visible:ring-2 focus-visible:ring-[var(--ring)]">
              <AlertCircle aria-hidden className="size-5 shrink-0 text-[var(--warning)]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{roomSnapshot.room.billEditNotice.title} diperbarui</span>
                <span className="block text-xs leading-5 text-[var(--ink-secondary)]">
                  {roomSnapshot.room.billEditNotice.transfers.length} transfer lunas perlu ditinjau
                </span>
              </span>
              <span className="sr-only">Lihat perubahan</span>
              <ChevronRight aria-hidden className="size-4 shrink-0" />
            </button>
          </div>
        )}

        {settlementCalcFailed ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-[var(--owe-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--owe)]"
          >
            Perhitungan patungan gagal karena ada data struk yang tidak valid. Periksa nominal di
            setiap struk, lalu simpan ulang.
          </div>
        ) : null}
        {actionError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-[var(--owe-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--owe)]"
          >
            {actionError}
          </div>
        ) : null}

        {activeTab === "bills" ? (
          roomSnapshot.bills.length === 0 ? (
            <div className="rounded-2xl border border-[#E7E0D5] bg-white p-6 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/empty-receipt-illustration.png"
                alt="Ilustrasi memindai struk belanja"
                className="mx-auto h-40 w-40 object-contain mix-blend-multiply"
              />
              <h2 className="font-display mt-2 text-lg font-bold text-[#1C1A17]">
                Belum ada struk.
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5F5A52]">
                Foto struk pertama, sisanya biar dihitung otomatis.
              </p>
              <div className="mt-5 space-y-2">
                <Button type="button" size="lg" className="w-full" onClick={handleOpenAddBill}>
                  <Camera className="h-4 w-4" strokeWidth={1.5} />
                  Foto struk
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="w-full"
                  onClick={handleOpenAddManualBill}
                >
                  <PenLine className="h-4 w-4" strokeWidth={1.5} />
                  Ketik manual
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {roomSnapshot.bills.length > 1 ? (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {roomSnapshot.bills.map((bill) => {
                    const payer = participantMap.get(bill.paidByParticipantId);
                    const isSelected = bill.id === activeBill?.id;
                    const hasUnclaimed = bill.items.some((item) => item.claims.length === 0);
                    return (
                      <button
                        key={bill.id}
                        type="button"
                        onClick={() => setSelectedBillId(bill.id)}
                        className={cn(
                          "min-h-11 shrink-0 cursor-pointer rounded-xl border px-3.5 py-2 text-left transition-[background-color,border-color,color] duration-150 ease-out",
                          isSelected
                            ? "border-[#047857] bg-[#ECFDF5] text-[#065F46]"
                            : "border-[#E7E0D5] bg-white text-[#1C1A17] hover:bg-[#F2EEE6]",
                        )}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          <span>{bill.title}</span>
                          {hasUnclaimed ? (
                            <span
                              title="Masih ada item tanpa pemilik"
                              className="h-2 w-2 rounded-full bg-[#F59E0B]"
                            />
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-[11px] opacity-85">
                          {payer?.name ?? "Peserta"} · <RupiahText amount={bill.grandTotal} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {activeBill && activeBillSplit && activeBillSplit.unclaimedItemIds.length > 0 ? (
                <UnclaimedWarningBanner
                  unclaimedCount={activeBillSplit.unclaimedItemIds.length}
                  totalUnclaimedAmount={activeBillSplit.unclaimedTotal}
                  onJumpToUnclaimed={() => handleJumpToUnclaimed(activeBill.id)}
                  onSplitEqually={() => handleSplitUnclaimedEqually(activeBill.id)}
                  isSplittingEqually={splittingEqually}
                />
              ) : unclaimedSummary.count > 0 ? (
                <UnclaimedWarningBanner
                  unclaimedCount={unclaimedSummary.count}
                  totalUnclaimedAmount={settlementResult.totalUnclaimed}
                  actionLabel="Buka struk terkait"
                  onJumpToUnclaimed={() => handleJumpToUnclaimed()}
                />
              ) : null}

              {activeBill ? (
                <section aria-label={`Struk ${activeBill.title}`} className="receipt-serrated">
                  <div className="rounded-t-2xl border-x border-t border-[#E7E0D5] bg-white p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="font-display truncate text-base font-bold text-[#1C1A17]">
                          {activeBill.title}
                        </h2>
                        <p className="mt-0.5 text-xs text-[#8C857A]">
                          Dibayar{" "}
                          <span className="font-medium text-[#5F5A52]">
                            {participantMap.get(activeBill.paidByParticipantId)?.name ?? "Peserta"}
                            {activeBill.additionalPayments?.map(p => (
                              <span className="block" key={p.participantId}>
                                + {participantMap.get(p.participantId)?.name} <RupiahText amount={p.amount} />
                              </span>
                            ))}
                          </span>
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {(() => {
                          const payer = participantMap.get(activeBill.paidByParticipantId);
                          return payer ? (
                            <AvatarBadge
                              name={payer.name}
                              color={payer.avatarColor}
                              size="sm"
                              singleInitial
                            />
                          ) : null;
                        })()}
                        {activeBill.hasReceiptImage ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleViewReceiptImage(activeBill.id)}
                            disabled={loadingReceiptUrl}
                          >
                            {loadingReceiptUrl ? (
                              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                            ) : (
                              <ImageIcon className="h-4 w-4" strokeWidth={1.5} />
                            )}
                            Foto
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit ${activeBill.title}`}
                          onClick={() => handleOpenEditBill(activeBill)}
                        >
                          <Pencil className="h-4 w-4 text-[#5F5A52]" strokeWidth={1.5} />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Hapus ${activeBill.title}`}
                          onClick={() => {
                            if (demoMode) {
                              openDemoCreateSheet("Hapus struk tersedia di room asli.");
                              return;
                            }
                            setConfirmDeleteBillId(
                              confirmDeleteBillId === activeBill.id ? null : activeBill.id,
                            );
                          }}
                        >
                          <Trash2 className="h-4 w-4 text-[var(--owe)]" strokeWidth={1.5} />
                        </Button>
                      </div>
                    </div>

                    {confirmDeleteBillId === activeBill.id ? (
                      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-[var(--owe-soft)] px-3 py-2.5 text-xs text-[var(--owe)]">
                        <span>Hapus struk ini beserta semua pilihan menunya?</span>
                        <div className="flex shrink-0 gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmDeleteBillId(null)}
                            disabled={deletingBillId === activeBill.id}
                          >
                            Batal
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            onClick={() => handleDeleteBill(activeBill.id)}
                            disabled={deletingBillId === activeBill.id}
                          >
                            {deletingBillId === activeBill.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                            ) : (
                              "Ya, hapus"
                            )}
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    <div className="receipt-divider my-3.5" />

                    <div className="mb-2 flex items-center justify-between text-[11px] text-[#8C857A]">
                      <span>Tap menu yang kamu pesan</span>
                      <span className="font-receipt-mono">{activeBill.items.length} item</span>
                    </div>

                    <div>
                      {activeBill.items.map((item) => (
                        <div key={item.id}>
                          <ClaimableItemCard
                            item={item}
                            itemNumber={itemNumbers.get(item.id)}
                            participantMap={participantMap}
                            totalParticipantsCount={roomSnapshot.participants.length}
                            activeParticipantId={activeParticipant?.id ?? null}
                            isHighlighted={highlightedItemId === item.id}
                            onSetClaim={handleSetClaim}
                          />
                          <div className="flex flex-wrap items-center gap-2 px-2">
                            {canShare && item.totalPrice > 0 && (
                              <Button type="button" variant="ghost" size="sm"
                                className="text-[var(--primary)]"
                                onClick={() => openShare(activeBill, [item.id])}><UsersRound strokeWidth={1.5} /> Bagi semua</Button>
                            )}
                            {item.quantity >= 2 && item.totalPrice > 0 && activeBill.items.length < MAX_ITEMS_PER_BILL &&
                              (billEditDemoMode || !demoMode) && roomSnapshot.room.billEditRevision && (
                              <Button variant="ghost" size="sm" type="button"
                                onClick={() => {
                                  const revision = roomSnapshot.room.billEditRevision;
                                  if (revision) setSplitTarget({ item, bill: activeBill, revision });
                                }}>
                                <Scissors strokeWidth={1.5} /> Pisahkan item
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="receipt-divider my-3.5" />

                    {canShare && sharedFees.length > 0 && (
                      <Button type="button" variant="outline" className="mb-3 w-full"
                        onClick={() => openShare(activeBill, sharedFees.map(i => i.id))}>
                        <UsersRound strokeWidth={1.5} /> Bagi biaya bersama ({sharedFees.length})
                      </Button>
                    )}
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between text-[#5F5A52]">
                        <span>Subtotal</span>
                        <RupiahText amount={activeBill.subtotal} sen={activeBill.sen && exactSubtotal(activeBill.items)} />
                      </div>
                      {(activeBill.sen?.taxAmount ?? activeBill.taxAmount) !== 0 ? (
                        <div className="flex justify-between text-[#5F5A52]">
                          <span>Pajak / PB1</span>
                          <RupiahText amount={activeBill.taxAmount} sen={activeBill.sen && activeBill.sen.taxAmount} />
                        </div>
                      ) : null}
                      {(activeBill.sen?.serviceCharge ?? activeBill.serviceCharge) !== 0 ? (
                        <div className="flex justify-between text-[#5F5A52]">
                          <span>Service charge</span>
                          <RupiahText amount={activeBill.serviceCharge} sen={activeBill.sen && activeBill.sen.serviceCharge} />
                        </div>
                      ) : null}
                      {(activeBill.sen?.discountAmount ?? activeBill.discountAmount) !== 0 ? (
                        <div className="flex justify-between text-[#047857]">
                          <span>Diskon</span>
                          <RupiahText amount={-activeBill.discountAmount} sen={activeBill.sen && -activeBill.sen.discountAmount} />
                        </div>
                      ) : null}
                      {(activeBill.sen?.roundingAdjustment ?? activeBill.roundingAdjustment) !== 0 ? (
                        <div className="flex justify-between text-[#5F5A52]">
                          <span>Pembulatan</span>
                          <RupiahText amount={activeBill.roundingAdjustment} sen={activeBill.sen && activeBill.sen.roundingAdjustment} />
                        </div>
                      ) : null}
                      <div className="receipt-divider my-2" />
                      <div className="flex items-baseline justify-between text-base font-bold text-[#1C1A17]">
                        <span>Total</span>
                        <RupiahText amount={activeBill.grandTotal} className="text-lg font-bold" />
                      </div>
                      <div className="pt-1">
                        {activeBill.items.reduce((sum, item) => sum + item.totalPrice, 0) ===
                        activeBill.subtotal ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#047857]">
                            <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            Jumlah item sesuai subtotal
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309]">
                            <AlertCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
                            Jumlah item berbeda dengan subtotal struk
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              ) : null}
            </div>
          )
        ) : null}

        {activeTab === "participants" ? (
          <ParticipantsSheet
            mergeRevision={roomSnapshot.room.billEditHistory && !roomSnapshot.room.billEditNotice &&
              !roomSnapshot.settlements.some(s => s.isPaid) && !demoMode ? roomSnapshot.room.billEditRevision : undefined}
            roomSlug={roomSnapshot.room.slug}
            participants={roomSnapshot.participants}
            bills={roomSnapshot.bills}
            isHost={identityState.isHost}
            hostParticipantId={ownerId}
            actorParticipantId={activeParticipant?.id ?? null}
            selfParticipantId={identityState.selfParticipantId}
            onRequireIdentity={() => setIdentityPickerOpen(true)}
            getSenderClientId={getClientId}
            onMutated={() => {
              void syncNow();
            }}
            onDemoActionBlocked={
              demoMode
                ? () =>
                    openDemoCreateSheet(
                      "Tambah, edit, atau hapus peserta tersedia di room asli.",
                    )
                : undefined
            }
          />
        ) : null}

        {activeTab === "summary" ? (
          <SettlementView
            roomTitle={roomSnapshot.room.title}
            participants={roomSnapshot.participants}
            bills={roomSnapshot.bills}
            settlementResult={settlementResult}
            settlements={roomSnapshot.settlements}
            activeParticipantId={activeParticipant?.id ?? null}
            selfParticipantId={identityState.selfParticipantId}
            unclaimedCount={unclaimedSummary.count}
            togglingTransferKey={togglingTransferKey}
            copiedWhatsApp={copiedWhatsApp}
            onTogglePaid={handleToggleSettlementPaid}
            onJumpToUnclaimed={() => handleJumpToUnclaimed()}
            onGoToParticipants={() => setActiveTab("participants")}
            onOpenIdentityPicker={() => setIdentityPickerOpen(true)}
            onCopyWhatsApp={handleCopyWhatsAppSummary}
          />
        ) : null}
        {!demoMode && <FeedbackButton context="room" />}
      </main>

      {toastMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 bottom-22 z-30 mx-auto flex max-w-lg justify-center px-4"
        >
          <div className="rounded-xl bg-[#1C1A17] px-4 py-2.5 text-xs font-medium text-white shadow-md">
            {toastMessage}
          </div>
        </div>
      ) : null}

      <footer className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-lg border-t border-[#E7E0D5] bg-[#FAF7F2] px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {activeTab === "summary" ? (
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="flex-1 bg-white"
              onClick={handleCopyLink}
            >
              {copiedLink ? (
                <>
                  <Check className="h-4 w-4 text-[#047857]" strokeWidth={1.5} />
                  Link tersalin
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4" strokeWidth={1.5} />
                  Bagikan link
                </>
              )}
            </Button>
            <Button
              type="button"
              size="lg"
              className="flex-1"
              onClick={handleCopyWhatsAppSummary}
            >
              {copiedWhatsApp ? (
                <>
                  <Check className="h-4 w-4" strokeWidth={1.5} />
                  Tersalin
                </>
              ) : (
                <>
                  <WhatsAppIcon className="h-4 w-4" />
                  Salin untuk WhatsApp
                </>
              )}
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            {activeParticipant ? (
              <button
                type="button"
                onClick={() => setActiveTab("summary")}
                className="min-h-12 min-w-0 flex-1 cursor-pointer rounded-xl px-2 py-1 text-left transition-[background-color] duration-150 ease-out hover:bg-[#F2EEE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <span className="block truncate text-xs text-[#5F5A52]">
                  Bagianmu ({activeParticipant.name})
                </span>
                <span className="block truncate text-lg font-bold text-[#1C1A17]">
                  <RupiahText amount={activeParticipantBalance?.totalOwed ?? 0} />
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIdentityPickerOpen(true)}
                className="min-h-12 min-w-0 flex-1 cursor-pointer rounded-xl px-2 py-1 text-left transition-[background-color] duration-150 ease-out hover:bg-[#F2EEE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <span className="block truncate text-[11px] text-[#8C857A]">
                  Belum masuk
                </span>
                <span className="block truncate text-xs font-semibold text-[#B45309]">
                  Tap untuk tulis atau pilih namamu
                </span>
              </button>
            )}

            <Button type="button" size="lg" className="shrink-0" onClick={handleOpenAddBill}>
              <Camera className="h-4 w-4" strokeWidth={1.5} />
              Foto struk
            </Button>
          </div>
        )}
      </footer>

      {shareTarget && (
        <ShareItemsSheet target={shareTarget} participants={roomSnapshot.participants}
          close={() => setShareTarget(null)}
          save={async (items, confirmPaidChanges) => {
            const draft = {
              ...shareTarget.bill, items, billId: shareTarget.bill.id, roomSlug: roomSnapshot.room.slug,
              expectedRevision: shareTarget.revision, senderClientId: getClientId(), confirmPaidChanges,
            };
            if (billEditDemoMode) return saveDemoBill(draft);
            const result = await saveBillAction(draft);
            if (result.ok && "billId" in result.data) await syncNow();
            return result;
          }} />
      )}
      {splitTarget && (
        <SplitItemSheet
          item={splitTarget.item} bill={splitTarget.bill} activeParticipantId={activeParticipantId}
          itemCount={splitTarget.bill.items.length} participants={roomSnapshot.participants}
          close={() => setSplitTarget(null)}
          confirm={async (selection, confirmed) => {
            const draft = {
              ...selection, roomSlug: roomSnapshot.room.slug, billId: splitTarget.bill.id,
              itemId: splitTarget.item.id, expectedRevision: splitTarget.revision,
              confirmPaidChanges: confirmed, senderClientId: getClientId(),
            };
            const result = await (billEditDemoMode ? splitDemoBill(draft) : splitBillItemAction(draft));
            if (!result.ok || "billId" in result.data) {
              if (!demoMode) await syncNow();
              if (result.ok) showToast("Item sudah dipisah.");
            }
            return result;
          }}
        />
      )}
      {noticeOpen && roomSnapshot.room.billEditNotice && (
        <BottomSheet open onClose={() => setNoticeOpen(false)} title="Perubahan pembayaran">
          <PaidEditReview changes={roomSnapshot.room.billEditNotice.transfers} participants={roomSnapshot.participants} />
          {roomSnapshot.room.billEditHistory?.map(notice => (
            <details key={notice.id} className="group mt-3 border-t border-[var(--border)] text-sm">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{notice.title}</span>
                  <span className="block text-xs text-[var(--ink-secondary)]">{new Date(notice.createdAt).toLocaleString("id-ID")}</span>
                </span>
                <ChevronDown size={16} className="shrink-0 text-[var(--ink-secondary)] group-open:rotate-180" />
              </summary>
              <PaidEditReview changes={notice.transfers} participants={roomSnapshot.participants} />
            </details>
          ))}
        </BottomSheet>
      )}

      <BottomSheet
        open={billSheetOpen}
        containFocus
        dismissible={!savingBill}
        onClose={() => billSheetStep === "editor" ? setDiscard("close") : handleCloseBillSheet()}
        title={
          editingBill
            ? `Edit struk: ${editingBill.title}`
            : billSheetStep === "upload"
              ? "Tambah struk baru"
              : ocrDraftState
                ? "Verifikasi hasil scan struk"
                : "Tambah struk manual"
        }
        description={
          editingBill
            ? "Perbarui item, pajak/PB1, service charge, diskon, dan pembulatan struk"
            : billSheetStep === "upload"
              ? "Foto struk untuk dibaca AI atau langsung isi manual"
              : ocrDraftState
                ? "Cek kembali seluruh item dan angka sebelum disimpan ke room"
                : "Isi item, pajak/PB1, service charge, diskon, dan pembulatan struk"
        }
      >
        {billSheetStep === "upload" && !editingBill ? (
          <ReceiptUploadSheet
            roomSlug={roomSnapshot.room.slug}
            onOcrReady={(payload) => {
              setOcrDraftState(payload);
              setBillSheetStep("editor");
            }}
            onChooseManual={() => {
              setOcrDraftState(null);
              setBillSheetStep("editor");
            }}
            onCancel={handleCloseBillSheet}
          />
        ) : (
          <BillEditorForm
            key={editingBill?.id ?? (ocrDraftState ? "ocr-draft" : "manual-new")}
            roomSlug={roomSnapshot.room.slug}
            participants={roomSnapshot.participants}
            defaultPayerId={activeParticipant?.id ?? null}
            supportsDetails={!!roomSnapshot.room.billEditHistory || billEditDemoMode}
            existingBills={roomSnapshot.bills}
            initialBill={editingBill}
            expectedRevision={editingBill ? editingRevision : undefined}
            save={billEditDemoMode ? async (draft) => saveDemoBill(draft) : undefined}
            ocrDraft={ocrDraftState?.draft ?? null}
            ocrValidation={ocrDraftState?.validation ?? null}
            pendingReceiptFile={ocrDraftState?.receiptFile ?? null}
            getSenderClientId={getClientId}
            onRescanRequest={
              !editingBill && ocrDraftState
                ? () => setDiscard("rescan")
                : undefined
            }
            onViewExistingReceipt={
              editingBill?.hasReceiptImage
                ? () => handleViewReceiptImage(editingBill.id)
                : undefined
            }
            loadingExistingReceipt={loadingReceiptUrl}
            onSuccess={() => {
              handleCloseBillSheet();
              if (!demoMode) void syncNow();
            }}
            onSavingChange={setSavingBill}
            onCancel={() => setDiscard("close")}
          />
        )}
      </BottomSheet>

      {discard && (
        <BottomSheet open containFocus title="Buang perubahan struk?" onClose={() => setDiscard(null)}
          description="Perubahan yang belum disimpan akan hilang.">
          <div className="flex gap-2">
            <Button type="button" className="flex-1" onClick={() => setDiscard(null)}>Lanjut edit</Button>
            <Button type="button" variant="outline" className="flex-1 text-[var(--owe)]" onClick={() => {
              if (discard === "rescan") {
                setDiscard(null);
                setOcrDraftState(null);
                setBillSheetStep("upload");
              } else {
                handleCloseBillSheet();
                if (!demoMode) void syncNow();
              }
            }}>{discard === "rescan" ? "Buang & scan" : "Buang draf"}</Button>
          </div>
        </BottomSheet>
      )}

      <BottomSheet
        containFocus
        open={Boolean(receiptModalUrl)}
        onClose={() => setReceiptModalUrl(null)}
        title="Foto struk asli"
        description="Tautan aman sementara (berlaku 15 menit)"
      >
        {receiptModalUrl ? (
          <div className="space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={receiptModalUrl}
              alt="Foto struk"
              className="w-full rounded-xl border border-[var(--border)] object-contain"
            />
          </div>
        ) : null}
      </BottomSheet>

      <BottomSheet
        open={leaveConfirmOpen}
        onClose={() => setLeaveConfirmOpen(false)}
        title="Keluar dari room ini?"
        description="Karena tanpa login, pastikan link room sudah kamu salin supaya bisa balik lagi nanti."
      >
        <div className="space-y-3">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full"
            onClick={handleCopyLink}
          >
            {copiedLink ? (
              <>
                <Check className="h-4 w-4 text-[#047857]" strokeWidth={1.5} />
                Link tersalin
              </>
            ) : (
              <>
                <Share2 className="h-4 w-4" strokeWidth={1.5} />
                Salin link dulu
              </>
            )}
          </Button>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              className="w-full"
              onClick={() => setLeaveConfirmOpen(false)}
            >
              Tetap di room
            </Button>
            <Button
              type="button"
              size="lg"
              className="w-full"
              onClick={() => {
                setLeaveConfirmOpen(false);
                router.push("/");
              }}
            >
              Ya, keluar
            </Button>
          </div>
        </div>
      </BottomSheet>

      <BottomSheet
        open={demoCreateSheetOpen}
        onClose={() => setDemoCreateSheetOpen(false)}
        title="Bikin room patungan asli"
        description={
          demoPromptReason ?? "Isi nama acara dan namamu. Teman lain bisa langsung gabung lewat link"
        }
      >
        <CreateRoomForm inSheet />
      </BottomSheet>
    </div>
  );
}
