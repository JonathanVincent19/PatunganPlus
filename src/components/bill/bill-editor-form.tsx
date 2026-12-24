"use client";

import { FeedbackButton } from "@/components/feedback/feedback-sheet";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  SlidersHorizontal,
  Wallet,
  ChevronDown,
  ChevronUp,
  ImageIcon,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { receiptFingerprint } from "@/lib/utils/receipt-review";
import { saveBillAction } from "@/actions/bill";
import type { ActionResult } from "@/actions/types";
import type { SaveBillInput } from "@/lib/validators/bill";
import { splitItemPrices } from "@/lib/utils/bill-edit";
import { SplitItemSheet } from "./split-item-sheet";
import { PaidEditReview } from "./paid-edit-review";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RupiahText } from "@/components/ui/rupiah-text";
import { BottomSheet } from "@/components/ui/sheet";
import { PriceInput } from "./price-input";
import { projectCharges, projectPrices } from "@/lib/engine/precision";
import { formatSen } from "@/lib/formatters/currency";
import { MAX_ITEMS_PER_BILL, MAX_RUPIAH_FIELD } from "@/lib/validators/limits";
import type { BillItemRecord, BillRecord, PaidTransferChange, ParticipantRecord } from "@/lib/supabase/types";
import { computeBillTotals } from "@/lib/validators/bill";
import type { OcrDraftBill, OcrValidationSummary } from "@/lib/validators/ocr";

function EditorCheckbox({ checked, disabled, onChange, children }: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-sm leading-snug has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
      <span className="relative flex size-5 shrink-0 items-center justify-center">
        <input type="checkbox" checked={checked} disabled={disabled}
          onChange={event => onChange(event.target.checked)}
          className="peer absolute inset-0 size-full cursor-pointer opacity-0" />
        <span aria-hidden="true" className="pointer-events-none flex size-5 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--card)] text-transparent transition-colors peer-checked:border-[var(--primary)] peer-checked:bg-[var(--primary)] peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--primary)] peer-focus-visible:ring-offset-2">
          <Check size={14} strokeWidth={2.5} />
        </span>
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}

interface DraftBillItem {
  localKey: string;
  notes?: string;
  isTaxable?: boolean;
  hasService?: boolean;
  sharedFee?: boolean;
  id?: string;
  name: string;
  quantity: number;
  quantityInput: string;
  unitSen: number;
  totalSen: number;
  isTotalOverridden: boolean;
  editingManualTotal: boolean;
  splitOwners?: NonNullable<SaveBillInput["items"][number]["splitOwners"]>;
}

interface BillEditorFormProps {
  roomSlug: string;
  participants: ParticipantRecord[];
  defaultPayerId?: string | null;
  supportsDetails?: boolean;
  existingBills?: BillRecord[];
  initialBill?: BillRecord | null;
  ocrDraft?: OcrDraftBill | null;
  ocrValidation?: OcrValidationSummary | null;
  pendingReceiptFile?: File | null;
  onRescanRequest?: () => void;
  onViewExistingReceipt?: () => void;
  loadingExistingReceipt?: boolean;
  expectedRevision?: string;
  save?: (draft: SaveBillInput) => Promise<ActionResult<{ billId: string } | { paidChanges: PaidTransferChange[] }>>;
  getSenderClientId?: () => string | undefined;
  onSuccess: () => void;
  onSavingChange?: (busy: boolean) => void;
  onCancel: () => void;
}

function parseNonNegativeInt(raw: string): number {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  if (!Number.isSafeInteger(parsed)) return 0;
  return Math.min(parsed, MAX_RUPIAH_FIELD);
}

function sanitizeQuantityInput(raw: string): string {
  const digits = raw.replace(/[^\d]/g, "").slice(0, 3);
  if (!digits) return "";
  const parsed = Number.parseInt(digits, 10);
  if (!Number.isSafeInteger(parsed)) return "";
  if (parsed > 999) return "999";
  return digits;
}

function createEmptyItem(index: number): DraftBillItem {
  return {
    localKey: `item-${index}-${Math.random().toString(36).slice(2, 7)}`,
    name: "",
    quantity: 1,
    quantityInput: "1",
    unitSen: 0,
    totalSen: 0,
    isTotalOverridden: false,
    editingManualTotal: false,
  };
}

export function BillEditorForm({
  roomSlug,
  participants,
  defaultPayerId = null,
  supportsDetails = false,
  existingBills = [],
  initialBill,
  ocrDraft,
  ocrValidation,
  pendingReceiptFile,
  onRescanRequest,
  onViewExistingReceipt,
  loadingExistingReceipt,
  getSenderClientId,
  expectedRevision,
  save = saveBillAction,
  onSuccess,
  onSavingChange,
  onCancel,
}: BillEditorFormProps) {
  const router = useRouter();
  const isEditMode = Boolean(initialBill);

  const [title, setTitle] = React.useState(
    initialBill?.title ?? ocrDraft?.merchantName ?? "",
  );
  const [paidByParticipantId, setPaidByParticipantId] = React.useState(
    initialBill?.paidByParticipantId ??
      (defaultPayerId && participants.some((p) => p.id === defaultPayerId)
        ? defaultPayerId
        : participants[0]?.id ?? ""),
  );
  const [additionalPayments, setPayments] = React.useState(initialBill?.additionalPayments ?? []);
  const [useVoucher, setUseVoucher] = React.useState(false);
  const [items, setItems] = React.useState<DraftBillItem[]>(() => {
    if (initialBill && initialBill.items.length > 0) {
      return initialBill.items.map((item, idx) => {
        const unitSen = item.unitPriceSen ?? item.unitPrice * 100;
        const totalSen = item.totalPriceSen ?? item.totalPrice * 100;
        const isMismatch = item.quantity * unitSen !== totalSen;
        return {
          localKey: item.id || `existing-${idx}`,
          id: item.id,
          notes: item.notes || undefined,
          isTaxable: supportsDetails ? item.isTaxable : undefined,
          hasService: supportsDetails ? item.hasService : undefined,
          sharedFee: supportsDetails ? item.sharedFee : undefined,
          name: item.name,
          quantity: item.quantity,
          quantityInput: String(item.quantity),
          unitSen, totalSen,
          isTotalOverridden: isMismatch,
          editingManualTotal: isMismatch,
        };
      });
    }
    if (ocrDraft && ocrDraft.items.length > 0) {
      return ocrDraft.items.map((item, idx) => {
        const unitSen = item.unitPriceSen ?? item.unitPrice * 100;
        const totalSen = item.totalPriceSen ?? item.totalPrice * 100;
        const isMismatch = item.quantity * unitSen !== totalSen;
        return {
          notes: item.notes || undefined,
          localKey: `ocr-${idx}`,
          isTaxable: supportsDetails ? item.isTaxable : undefined,
          hasService: supportsDetails ? item.hasService : undefined,
          sharedFee: supportsDetails ? item.sharedFee : undefined,
          name: item.name,
          quantity: item.quantity,
          quantityInput: String(item.quantity),
          unitSen, totalSen,
          isTotalOverridden: isMismatch,
          editingManualTotal: isMismatch,
        };
      });
    }
    return [{ ...createEmptyItem(1), localKey: "first" }];
  });

  const source = initialBill ?? ocrDraft;
  // Semua nominal editor disimpan dalam sen, termasuk input manual.
  const [taxAmount, setTaxAmount] = React.useState(source?.sen?.taxAmount ?? (source?.taxAmount ?? 0) * 100);
  const [serviceCharge, setServiceCharge] = React.useState(source?.sen?.serviceCharge ?? (source?.serviceCharge ?? 0) * 100);
  const [baseDiscount, setDiscountAmount] = React.useState(source?.sen?.discountAmount ?? (source?.discountAmount ?? 0) * 100);
  const [roundingAdjustment, setRounding] = React.useState(source?.sen?.roundingAdjustment ?? (source?.roundingAdjustment ?? 0) * 100);

  const [showReceiptPreview, setShowReceiptPreview] = React.useState(false);
  const [localReceiptUrl, setLocalReceiptUrl] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);
  React.useEffect(() => { onSavingChange?.(isPending); }, [isPending, onSavingChange]);
  const [splitDraft, setSplitDraft] = React.useState<DraftBillItem | null>(null);
  const [paidReview, setPaidReview] = React.useState<{ draft: SaveBillInput; changes: PaidTransferChange[] } | null>(null);
  const [stale, setStale] = React.useState(false);
  const asBillItem = (item: DraftBillItem): BillItemRecord => {
    const stored = initialBill?.items.find((row) => row.id === item.id);
    const id = item.id ?? item.localKey;
    return {
      ...item, ...projectPrices(item.unitSen, item.totalSen), id, billId: initialBill?.id ?? "", sortOrder: 0,
      claims: item.splitOwners?.map((owner) => ({
        ...owner, id: owner.participantId, billItemId: id, createdAt: "",
      })) ?? stored?.claims ?? [],
    };
  };
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!pendingReceiptFile) {
      setLocalReceiptUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingReceiptFile);
    setLocalReceiptUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingReceiptFile]);

  const scale = ocrValidation?.inSen ? 1 : 100;
  const voucher = useVoucher ? (ocrValidation?.paymentVoucher ?? 0) * scale : 0;
  const discountAmount = baseDiscount + voucher;
  const charges = { taxAmount, serviceCharge, discountAmount, roundingAdjustment };
  const totals = computeBillTotals({ ...charges, items: items.map(i => ({ totalPrice: i.totalSen })) });
  const projected = projectCharges(items.map(i => projectPrices(i.unitSen, i.totalSen)), charges);
  const remainder = projected.grandTotal - additionalPayments.reduce((sum, p) => sum + p.amount, 0);
  const invalidPayment = additionalPayments.length > 0 && (remainder <= 0 || additionalPayments.some(p =>
    !p.amount || p.participantId === paidByParticipantId || !participants.some(person => person.id === p.participantId)));
  const invalidBasis = (taxAmount > 0 && !items.some(i => !i.sharedFee && i.isTaxable !== false))
    || (serviceCharge > 0 && !items.some(i => !i.sharedFee && i.hasService !== false));
  const printedTotal = ocrValidation?.receiptGrandTotal;
  const delta = printedTotal == null ? null : totals.grandTotal - printedTotal * scale;
  const needsReview = !!ocrValidation && delta !== 0;
  const fingerprint = receiptFingerprint({ title, items: items.map(i => ({ ...i, ...projectPrices(i.unitSen, i.totalSen) })), grandTotal: projected.grandTotal });
  const duplicate = !initialBill && existingBills.some(b => receiptFingerprint(b) === fingerprint);
  const [approval, setApproval] = React.useState("");
  const approvalKey = JSON.stringify([fingerprint, charges, items.map(i => i.totalSen)]);
  const approved = approval === approvalKey;
  const isDiscountExceeded = discountAmount > totals.maxAllowedDiscount;
  const isGrandTotalNegative = totals.grandTotal < 0;

  const handleAddItem = () => {
    setItems((prev) => [...prev, createEmptyItem(prev.length + 1)]);
  };

  const handleRemoveItem = (localKey: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((item) => item.localKey !== localKey));
  };

  const handleItemChange = (localKey: string, patch: Partial<DraftBillItem>) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.localKey !== localKey) return item;
        const updated = { ...item, ...patch };
        if (patch.unitSen !== undefined && !updated.isTotalOverridden) {
          updated.totalSen = updated.quantity * updated.unitSen;
        } else if (!updated.isTotalOverridden && patch.quantity !== undefined) {
          updated.totalSen = updated.quantity * updated.unitSen;
        }
        return updated;
      }),
    );
  };

  const handleQuantityInputChange = (localKey: string, raw: string) => {
    const sanitized = sanitizeQuantityInput(raw);
    const parsed = sanitized ? Number.parseInt(sanitized, 10) : 0;

    setItems((prev) =>
      prev.map((item) => {
        if (item.localKey !== localKey) return item;
        if (!sanitized || !Number.isSafeInteger(parsed) || parsed < 1) {
          return {
            ...item,
            quantityInput: sanitized,
            quantity: 1,
          };
        }
        const safeQty = Math.min(parsed, 999);
        return {
          ...item,
          quantityInput: String(safeQty),
          quantity: safeQty,
          totalSen: item.isTotalOverridden ? item.totalSen : safeQty * item.unitSen,
        };
      }),
    );
  };

  const handleQuantityBlur = (localKey: string) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.localKey !== localKey) return item;
        const parsed = item.quantityInput.trim()
          ? Number.parseInt(item.quantityInput.trim(), 10)
          : 0;
        if (Number.isSafeInteger(parsed) && parsed >= 1) {
          return item;
        }
        return {
          ...item,
          quantityInput: "1",
          quantity: 1,
          totalSen: item.isTotalOverridden ? item.totalSen : item.unitSen,
        };
      }),
    );
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPending || splitDraft || paidReview || event.target !== event.currentTarget) return;
    setErrorMessage(null);

    if (invalidBasis || invalidPayment || (needsReview && !approved)) return;
    const cleanedTitle = title.trim();
    if (!cleanedTitle) {
      setErrorMessage("Judul struk wajib diisi.");
      return;
    }

    if (!paidByParticipantId) {
      setErrorMessage("Pilih siapa yang membayar struk ini.");
      return;
    }

    const cleanedItems = items
      .map((item) => ({
        id: item.id,
        notes: supportsDetails ? item.notes : undefined,
        isTaxable: item.isTaxable, hasService: item.hasService, sharedFee: item.sharedFee,
        name: item.name.trim(),
        quantity: item.quantity,
        ...projectPrices(item.unitSen, item.totalSen),
        splitOwners: item.splitOwners,
      }))
      .filter((item) => item.name.length > 0);

    if (cleanedItems.length === 0) {
      setErrorMessage("Minimal isi 1 nama menu/item pada struk.");
      return;
    }

    if (isDiscountExceeded) {
      setErrorMessage(
        `Diskon melebihi batas maksimal ${formatSen(totals.maxAllowedDiscount)}.`,
      );
      return;
    }

    if (isGrandTotalNegative) {
      setErrorMessage("Grand total struk tidak boleh bernilai negatif.");
      return;
    }

    setIsPending(true);
    try {
      let uploadedReceiptPath: string | null = null;
      if (pendingReceiptFile) {
        const uploadForm = new FormData();
        uploadForm.append("image", pendingReceiptFile);

        const uploadResponse = await fetch(`/api/rooms/${roomSlug}/receipts`, {
          method: "POST",
          body: uploadForm,
        });
        const uploadPayload = (await uploadResponse.json()) as
          | { ok: true; data: { path: string } }
          | { ok: false; error: string };

        if (!uploadResponse.ok || !uploadPayload.ok) {
          setErrorMessage(
            !uploadPayload.ok
              ? uploadPayload.error
              : "Gagal mengunggah foto struk. Coba simpan ulang.",
          );
          setIsPending(false);
          return;
        }
        uploadedReceiptPath = uploadPayload.data.path;
      }

      await submitDraft({
        roomSlug,
        billId: initialBill?.id,
        expectedRevision,
        paidByParticipantId,
        additionalPayments,
        title: cleanedTitle,
        receiptImagePath: uploadedReceiptPath,
        ...projected,
        items: cleanedItems,
        senderClientId: getSenderClientId?.(),
      });

    } catch {
      setErrorMessage("Gagal menyimpan struk. Silakan coba lagi.");
      setIsPending(false);
    }
  };

  async function submitDraft(draft: SaveBillInput) {
    setErrorMessage(null);
    setIsPending(true);
    try {
      const result = await save(draft);
      if (!result.ok) {
        setErrorMessage(result.error);
        setStale(result.code === "BILL_EDIT_CONFLICT");
      } else if ("paidChanges" in result.data) {
        setPaidReview({ draft, changes: result.data.paidChanges });
      } else {
        router.refresh();
        onSuccess();
      }
    } catch {
      setErrorMessage("Gagal menyimpan struk. Silakan coba lagi.");
    } finally {
      setIsPending(false);
    }
  }

  const warnings = ocrValidation?.reviewWarnings ?? ocrValidation?.warnings ?? [];
  const subtotalWarning = ocrValidation?.hasSubtotalMismatch &&
    totals.subtotal !== (ocrValidation.receiptSubtotal ?? 0) * scale;
  const hasOcrWarnings = ocrValidation &&
    (subtotalWarning || ocrValidation.confidence !== "high" || warnings.length > 0);
  const components = [
    ["taxAmount", "Pajak", taxAmount, setTaxAmount],
    ["serviceCharge", "Service", serviceCharge, setServiceCharge],
    ["discountAmount", "Diskon", baseDiscount, setDiscountAmount],
  ] as const;
  return (
    <>
    <form onSubmit={handleSubmit} onChangeCapture={event => {
      // Panel laporan memakai portal dan tidak mengubah draf struk.
      if (event.currentTarget.contains(event.target as Node)) setApproval("");
    }} className="space-y-4">
      {ocrValidation ? (
        <div className="space-y-3">
          <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--background)]" aria-label="Hasil pindai struk">
            <div className="flex items-center justify-between gap-2 px-4 pt-3">
              <span className="text-xs font-medium text-[var(--ink-secondary)]">Hasil scan AI</span>
              <span className="text-xs text-[var(--ink-secondary)]">
                Keyakinan {ocrValidation.confidence === "high" ? "tinggi" : ocrValidation.confidence === "medium" ? "sedang" : "rendah"}
              </span>
            </div>
            {printedTotal != null && (
              <div className="px-4 pb-3 pt-2">
                <p className="text-xs text-[var(--ink-secondary)]">Total di struk</p>
                <RupiahText sen={printedTotal * scale} className="mt-1 text-2xl font-semibold" />
                <div className="mt-2 flex items-center gap-1.5 text-xs font-medium" aria-live="polite">
                  {delta === 0 ? <><CheckCircle2 size={15} className="text-[var(--primary)]" /><span className="text-[var(--primary)]">Total sudah cocok</span></> :
                    <><AlertTriangle size={15} className="text-[var(--warning)]" /><span className="text-[var(--warning)]">Periksa selisih <RupiahText sen={Math.abs(delta ?? 0)} /></span></>}
                </div>
              </div>
            )}
            {(components.some(([key, , value]) => {
              const printed = (ocrValidation.printed?.[key] ?? 0) * scale;
              return !!printed && (!value || value === printed);
            }) || !!ocrValidation.paymentVoucher) && (
              <div className="border-t border-dashed border-[var(--border)] px-4 py-1">
                {components.map(([key, label, value, setAmount]) => {
                  const printed = (ocrValidation.printed?.[key] ?? 0) * scale;
                  if (!printed || (value && value !== printed)) return null;
                  return (
                    <EditorCheckbox key={key} checked={value === 0} disabled={isPending}
                      onChange={checked => setAmount(checked ? 0 : printed)}>
                      <span className="flex flex-wrap items-baseline justify-between gap-x-2 font-medium">
                        <span>{label} tercetak</span><RupiahText sen={printed} />
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--ink-secondary)]">Sudah termasuk harga menu</span>
                    </EditorCheckbox>
                  );
                })}
                {!!ocrValidation.paymentVoucher && (
                  <EditorCheckbox checked={useVoucher} disabled={isPending} onChange={setUseVoucher}>
                    <span className="flex flex-wrap items-baseline justify-between gap-x-2 font-medium">
                      <span>Voucher pembayaran</span><RupiahText sen={ocrValidation.paymentVoucher * scale} />
                    </span>
                    <span className="mt-0.5 block text-xs text-[var(--ink-secondary)]">Potong tagihan grup</span>
                  </EditorCheckbox>
                )}
              </div>
            )}
            {(localReceiptUrl || onRescanRequest) && (
              <div className="flex flex-wrap items-center gap-1 border-t border-[var(--border)] px-2 py-1">
                {localReceiptUrl && (
                  <Button type="button" variant="ghost" size="sm" aria-expanded={showReceiptPreview}
                    onClick={() => setShowReceiptPreview(prev => !prev)} className="flex-1 text-[var(--primary)]">
                    <ImageIcon strokeWidth={1.5} />
                    {showReceiptPreview ? "Tutup foto" : "Cek foto"}
                    {showReceiptPreview ? <ChevronUp /> : <ChevronDown />}
                  </Button>
                )}
                {onRescanRequest && (
                  <Button type="button" variant="ghost" size="sm" disabled={isPending}
                    onClick={onRescanRequest} className="flex-1">
                    <Camera strokeWidth={1.5} /> Scan ulang
                  </Button>
                )}
              </div>
            )}
          </section>
          <FeedbackButton context="review" code={needsReview ? "OCR_MISMATCH" : null} />
          {showReceiptPreview && localReceiptUrl && (
            <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={localReceiptUrl} alt="Foto struk yang dipindai"
                className="mx-auto max-h-80 w-full object-contain" />
            </div>
          )}
          {hasOcrWarnings ? (
            <div
              role="alert"
              className="space-y-1.5 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-soft)] p-3.5 text-xs text-[var(--warning)]"
            >
              <div className="flex items-start gap-2 font-semibold">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning-accent)]"
                  strokeWidth={1.5}
                />
                <span>Periksa angka struk sebelum menyimpan</span>
              </div>

              {subtotalWarning && ocrValidation.receiptSubtotal !== null && (
                <p className="pl-6">Jumlah item {formatSen(totals.subtotal)}, subtotal tercetak {formatSen(ocrValidation.receiptSubtotal * scale)}.</p>
              )}
              {warnings.length > 0 ? (
                <ul className="list-disc space-y-1 pl-9 leading-relaxed">
                  {warnings.map((warning, idx) => (
                    <li key={`${idx}-${warning.slice(0, 12)}`}>{warning}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {isEditMode && initialBill?.hasReceiptImage && onViewExistingReceipt ? (
        <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-inset)] px-3 py-2 text-xs">
          <span className="text-[var(--ink-secondary)]">Struk ini memiliki lampiran foto asli</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onViewExistingReceipt}
            disabled={loadingExistingReceipt}
          >
            {loadingExistingReceipt ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
            ) : (
              <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.5} />
            )}
            Lihat foto struk
          </Button>
        </div>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor="bill-title">Nama tempat / struk</Label>
        <Input
          id="bill-title"
          placeholder="Contoh: Bakmi GM / Kopi Kenangan"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          required
          disabled={isPending}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="bill-payer">Dibayar oleh</Label>
        <select
          id="bill-payer"
          value={paidByParticipantId}
          onChange={(e) => setPaidByParticipantId(e.target.value)}
          disabled={isPending}
          className="flex min-h-11 w-full cursor-pointer rounded-[10px] border border-[var(--border-strong)] bg-[var(--card)] px-3.5 py-2 text-base text-[var(--foreground)] transition-[border-color,box-shadow] duration-150 ease-out focus-visible:border-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]/25 sm:text-sm"
        >
          {participants.map((participant) => (
            <option key={participant.id} value={participant.id}>
              {participant.name}
            </option>
          ))}
        </select>
        {supportsDetails && participants.length > 1 && (
          <div className="space-y-2 pt-1">
            {additionalPayments.length > 0 && (
              <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Wallet size={16} strokeWidth={1.5} className="text-[var(--primary)]" />
                  Pembayaran tambahan
                </div>
                {additionalPayments.map((payment, index) => (
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_44px] items-end gap-2" key={index}>
                    <div className="min-w-0 space-y-1">
                      <Label htmlFor={`dp-payer-${index}`} className="text-xs">Pembayar</Label>
                      <select id={`dp-payer-${index}`} aria-label={`Pembayar tambahan ${index + 1}`}
                        className="min-h-11 w-full cursor-pointer rounded-[10px] border border-[var(--border-strong)] bg-[var(--card)] px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                        disabled={isPending} value={payment.participantId}
                        onChange={e => setPayments(prev => prev.map((p, i) =>
                          i === index ? { ...p, participantId: e.target.value } : p))}>
                        {participants.filter(p => p.id === payment.participantId || (p.id !== paidByParticipantId &&
                          !additionalPayments.some(v => v.participantId === p.id))).map(p =>
                            <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </div>
                    <div className="min-w-0 space-y-1">
                      <Label htmlFor={`dp-amount-${index}`} className="text-xs">Nominal (Rp)</Label>
                      <Input id={`dp-amount-${index}`} className="px-2 font-mono-num" inputMode="numeric"
                        aria-label={`Nominal DP ${index + 1}`} placeholder="0"
                        value={payment.amount || ""} disabled={isPending}
                        onChange={e => setPayments(prev => prev.map((p, i) =>
                          i === index ? { ...p, amount: parseNonNegativeInt(e.target.value) } : p))} />
                    </div>
                    <Button type="button" variant="ghost" size="icon" aria-label="Hapus DP" disabled={isPending}
                      className="text-[var(--owe)]" onClick={() => setPayments(prev => prev.filter((_, i) => i !== index))}>
                      <Trash2 strokeWidth={1.5} />
                    </Button>
                  </div>
                ))}
                {invalidPayment ? (
                  <p role="alert" className="text-xs leading-relaxed text-[var(--warning)]">
                    Pilih pembayar berbeda dan nominal di antara Rp0 dan total tagihan.
                  </p>
                ) : (
                  <div className="receipt-divider pt-3 flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                    <span className="text-[var(--ink-secondary)]">Sisa dibayar {participants.find(p => p.id === paidByParticipantId)?.name}</span>
                    <RupiahText amount={remainder} className="font-semibold text-[var(--foreground)]" />
                  </div>
                )}
              </div>
            )}
            {additionalPayments.length + 1 < participants.length && (
              <Button type="button" variant="ghost" size="sm" className="text-[var(--primary)]" disabled={isPending} onClick={() => {
                const next = participants.find(p => p.id !== paidByParticipantId &&
                  !additionalPayments.some(v => v.participantId === p.id));
                if (next) setPayments([...additionalPayments, { participantId: next.id, amount: 0 }]);
              }}><Plus strokeWidth={1.5} /> DP atau pembayar lain</Button>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <Label>Daftar item ({items.length})</Label>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-muted)]">
              {isEditMode
                ? "Mengedit item lama tetap menjaga pilihan peserta yang sudah ada."
                : "Cek jumlah dan harga tiap menu."}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAddItem}
            disabled={isPending}
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Item
          </Button>
        </div>

        <div className="space-y-2.5">
          {items.map((item, idx) => (
            <div
              key={item.localKey}
              className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
            >
              <div className="flex items-center gap-2">
                <Input
                  aria-label={`Nama item ${idx + 1}`}
                  placeholder={`Nama menu ${idx + 1}`}
                  value={item.name}
                  onChange={(e) => handleItemChange(item.localKey, { name: e.target.value })}
                  maxLength={120}
                  required
                  disabled={isPending}
                />
                {items.length > 1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={`Hapus item ${idx + 1}`}
                    onClick={() => handleRemoveItem(item.localKey)}
                    disabled={isPending}
                  >
                    <Trash2 className="h-4 w-4 text-[var(--owe)]" strokeWidth={1.5} />
                  </Button>
                ) : null}
              </div>
              {item.notes !== undefined && (
                <div className="space-y-1">
                  <Label htmlFor={`item-notes-${item.localKey}`} className="text-xs text-[var(--ink-secondary)]">Isi paket</Label>
                  <Input id={`item-notes-${item.localKey}`} aria-label={`Isi paket ${idx + 1}`}
                    placeholder="Catatan tambahan" value={item.notes} maxLength={240} disabled={isPending}
                    onChange={e => handleItemChange(item.localKey, { notes: e.target.value })} />
                </div>
              )}

              <div className="grid grid-cols-[80px_1fr] gap-2">
                <div>
                  <Label htmlFor={`item-qty-${item.localKey}`} className="mb-1 text-xs">
                    Jumlah
                  </Label>
                  <Input
                    id={`item-qty-${item.localKey}`}
                    inputMode="numeric"
                    aria-label={`Jumlah item ${idx + 1}`}
                    placeholder="1"
                    value={item.quantityInput}
                    onChange={(e) => handleQuantityInputChange(item.localKey, e.target.value)}
                    onBlur={() => handleQuantityBlur(item.localKey)}
                    className="font-mono-num text-center"
                    disabled={isPending}
                  />
                </div>
                <div>
                  <Label htmlFor={`item-unit-${item.localKey}`} className="mb-1 text-xs">
                    Harga satuan (Rp)
                  </Label>
                  <PriceInput
                    id={`item-unit-${item.localKey}`}
                    aria-label={`Harga satuan item ${idx + 1}`}
                    sen={item.unitSen}
                    placeholder="0"
                    onAmount={value => handleItemChange(item.localKey, { unitSen: value })}
                    className="font-mono-num"
                    disabled={isPending}
                  />
                </div>
              </div>

              {item.quantity >= 2 && item.totalSen > 0 && items.length < MAX_ITEMS_PER_BILL && (
                <Button type="button" variant="ghost" disabled={isPending}
                  onClick={event => {
                    const invalid = event.currentTarget.form?.querySelector<HTMLInputElement>("input:invalid:not(:placeholder-shown)");
                    if (invalid) invalid.reportValidity();
                    else setSplitDraft(item);
                  }}>Pisahkan item</Button>
              )}

              {item.editingManualTotal ? (
                <div className="space-y-1.5 border-t border-dashed border-[var(--border)] pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={`item-total-${item.localKey}`} className="text-xs">
                      Total harga (paket/khusus)
                    </Label>
                    <button
                      type="button"
                      onClick={() =>
                        handleItemChange(item.localKey, {
                          editingManualTotal: false,
                          isTotalOverridden: false,
                          totalSen: item.quantity * item.unitSen,
                        })
                      }
                      className="-my-2 inline-flex min-h-11 cursor-pointer items-center px-1.5 text-xs font-medium text-[#047857] hover:underline"
                    >
                      Hitung otomatis
                    </button>
                  </div>
                  <PriceInput
                    id={`item-total-${item.localKey}`}
                    aria-label={`Total harga item ${idx + 1}`}
                    sen={item.totalSen}
                    placeholder="0"
                    onAmount={value => handleItemChange(item.localKey, { totalSen: value })}
                    className="font-mono-num font-semibold"
                    disabled={isPending}
                  />
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 border-t border-dashed border-[var(--border)] pt-2">
                  <span className="inline-flex items-baseline text-sm text-[var(--ink-secondary)]">
                    Total
                    <RupiahText
                      sen={item.totalSen}
                      className="ml-1.5 text-base font-semibold text-[var(--foreground)]"
                    />
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleItemChange(item.localKey, {
                        editingManualTotal: true,
                        isTotalOverridden: true,
                      })
                    }
                    className="-my-2 inline-flex min-h-11 cursor-pointer items-center px-1.5 text-xs font-medium text-[var(--ink-muted)] hover:text-[#047857]"
                  >
                    Ubah total
                  </button>
                </div>
              )}
              {supportsDetails && (
                <details className="group border-t border-[var(--border)] text-xs">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md py-2 text-[var(--ink-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] [&::-webkit-details-marker]:hidden">
                    <SlidersHorizontal size={14} strokeWidth={1.5} className="shrink-0" />
                    <span className="min-w-0 flex-1 font-medium">
                      {item.sharedFee ? "Biaya bersama" :
                        [item.isTaxable === false && "Tanpa pajak", item.hasService === false && "Tanpa service"]
                          .filter(Boolean).join(" · ") || "Atur pajak & biaya"}
                    </span>
                    <ChevronDown size={15} strokeWidth={1.5} className="shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                  </summary>
                  <div className="space-y-1 border-t border-dashed border-[var(--border)] py-1">
                    <EditorCheckbox disabled={isPending} checked={!!item.sharedFee}
                      onChange={checked => handleItemChange(item.localKey, { sharedFee: checked })}>
                      <span className="font-medium">Biaya bersama</span>
                      <span className="mt-0.5 block text-xs text-[var(--ink-secondary)]">Di luar pajak, service, dan diskon menu</span>
                    </EditorCheckbox>
                    {!item.sharedFee && (
                      <div className="grid grid-cols-2 gap-3">
                        {(["isTaxable", "hasService"] as const).map(field => (
                          <EditorCheckbox key={field} disabled={isPending} checked={item[field] !== false}
                            onChange={checked => handleItemChange(item.localKey, { [field]: checked })}>
                            {field === "isTaxable" ? "Kena pajak" : "Kena service"}
                          </EditorCheckbox>
                        ))}
                      </div>
                    )}
                  </div>
                </details>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="space-y-1">
          <Label htmlFor="bill-tax">Pajak / PB1 (Rp)</Label>
          <PriceInput
            id="bill-tax"
            sen={taxAmount}
            placeholder="0"
            onAmount={setTaxAmount}
            className="font-mono-num"
            disabled={isPending}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bill-service">Service charge (Rp)</Label>
          <PriceInput
            id="bill-service"
            sen={serviceCharge}
            placeholder="0"
            onAmount={setServiceCharge}
            className="font-mono-num"
            disabled={isPending}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bill-discount">Diskon / promo (Rp)</Label>
          <PriceInput
            id="bill-discount"
            sen={baseDiscount}
            placeholder="0"
            onAmount={setDiscountAmount}
            className="font-mono-num"
            disabled={isPending}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bill-rounding">Pembulatan POS (+/-)</Label>
          <PriceInput
            id="bill-rounding" signed
            sen={roundingAdjustment}
            placeholder="0"
            onAmount={setRounding}
            className="font-mono-num"
            disabled={isPending}
          />
        </div>
      </div>

      {isDiscountExceeded ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-soft)] px-3.5 py-2.5 text-xs text-[var(--warning)]"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>
              Diskon maksimal adalah{" "}
              <strong className="font-mono-num">{formatSen(totals.maxAllowedDiscount)}</strong>.
            </span>
          </div>
          <button
            type="button"
            onClick={() => { setUseVoucher(false); setDiscountAmount(totals.maxAllowedDiscount); }}
            className="shrink-0 cursor-pointer font-semibold underline"
          >
            Sesuaikan
          </button>
        </div>
      ) : null}

      <div className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-inset)] p-3.5 text-xs">
        <div className="flex justify-between text-[var(--ink-secondary)]">
          <span>Subtotal item</span>
          <span className="font-mono-num">{formatSen(totals.subtotal)}</span>
        </div>
        <div className="flex justify-between text-[var(--ink-secondary)]">
          <span>Pajak + Service</span>
          <span className="font-mono-num">{formatSen(taxAmount + serviceCharge)}</span>
        </div>
        {discountAmount > 0 ? (
          <div className="flex justify-between text-[var(--primary)]">
            <span>Diskon</span>
            <span className="font-mono-num">-{formatSen(discountAmount)}</span>
          </div>
        ) : null}
        {roundingAdjustment !== 0 ? (
          <div className="flex justify-between text-[var(--ink-secondary)]">
            <span>Pembulatan</span>
            <span className="font-mono-num">{formatSen(roundingAdjustment)}</span>
          </div>
        ) : null}
        {totals.grandTotal % 100 !== 0 && (
          <div className="flex justify-between text-[var(--ink-secondary)]">
            <span>Ke Rupiah terdekat</span>
            <span className="font-mono-num">{formatSen(projected.grandTotal * 100 - totals.grandTotal)}</span>
          </div>
        )}
        <div className="receipt-divider my-1.5" />
        <div className="flex justify-between text-sm font-semibold text-[var(--foreground)]">
          <span>Grand total</span>
          <span className="font-mono-num text-lg">{formatSen(projected.grandTotal * 100)}</span>
        </div>
      </div>

      {invalidBasis && <p role="alert" className="text-sm text-[var(--warning)]">
        Ada pajak atau service tanpa item yang dikenai biaya. Periksa pengaturan item.
      </p>}
      {duplicate && <p role="alert" className="rounded-xl bg-[var(--warning-soft)] p-3 text-sm text-[var(--warning)]">
        Ada struk dengan judul, item, dan total yang sama di Room. Pastikan ini pesanan lain.
      </p>}
      {ocrValidation && (
        <div aria-live="polite" className={needsReview
          ? "rounded-xl border border-[var(--warning-border)] bg-[var(--warning-soft)] p-3 text-sm text-[var(--warning)]"
          : "flex items-center gap-2 text-sm font-medium text-[var(--primary)]"}>
          {needsReview ? (
            <>
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle size={17} strokeWidth={1.5} />
                {delta === null ? "Cek total struk" : <>Selisih <RupiahText sen={Math.abs(delta)} /></>}
              </div>
              <p className="mt-1 text-xs leading-relaxed">
                {delta === null ? "Total struk belum terbaca." :
                  <>Total tercetak <RupiahText sen={(printedTotal ?? 0) * scale} />. Hitungan {delta > 0 ? "lebih" : "kurang"} dari struk.</>}
              </p>
              <div className="mt-2 border-t border-[var(--warning-border)] pt-1">
                <EditorCheckbox checked={approved} disabled={isPending}
                  onChange={checked => setApproval(checked ? approvalKey : "")}>
                  Saya sudah cek dan pakai <RupiahText amount={projected.grandTotal} className="font-semibold" />
                </EditorCheckbox>
              </div>
            </>
          ) : <><CheckCircle2 size={17} strokeWidth={1.5} /> Total cocok dengan struk.</>}
        </div>
      )}
      {errorMessage ? (
        <div
          role="alert"
          className="rounded-[10px] border border-red-200 bg-[var(--owe-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--owe)]"
        >
          {errorMessage}
        </div>
      ) : null}

      <div className="flex gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          className="flex-1"
          onClick={onCancel}
          disabled={isPending}
        >
          Batal
        </Button>
        <Button
          type="submit"
          className="flex-1"
          disabled={invalidBasis || invalidPayment || (needsReview && !approved) || stale || isPending || isDiscountExceeded || isGrandTotalNegative}
        >
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
              Menyimpan...
            </>
          ) : isEditMode ? (
            "Simpan perubahan"
          ) : (
            "Simpan struk"
          )}
        </Button>
      </div>
    </form>
      {splitDraft && (
        <SplitItemSheet item={asBillItem(splitDraft)} itemCount={items.length}
          participants={expectedRevision || supportsDetails ? participants : []}
          close={() => setSplitDraft(null)}
          confirm={async ({ separated, owners }) => {
            const parts = splitItemPrices(asBillItem(splitDraft), separated, items.length);
            if (!parts) return { ok: false, error: "Jumlah item melebihi batas struk." };
            const weights = new Map(asBillItem(splitDraft).claims.map((claim) => [claim.participantId, claim.shareCount]));
            const replacements = parts.map((part, index) => {
              const unitSen = part.unitPriceSen ?? part.unitPrice * 100;
              const totalSen = part.totalPriceSen ?? part.totalPrice * 100;
              const override = totalSen !== unitSen * part.quantity;
              return {
                ...splitDraft, quantity: part.quantity, unitSen, totalSen,
                id: index === 0 ? splitDraft.id : undefined,
                localKey: index === 0 ? splitDraft.localKey : window.crypto.randomUUID(),
                quantityInput: String(part.quantity),
                isTotalOverridden: override,
                editingManualTotal: override,
                splitOwners: expectedRevision || supportsDetails ? owners[index]?.map((participantId) => ({
                  participantId, shareCount: index === 0 ? weights.get(participantId) ?? 1 : 1,
                })) : undefined,
              };
            });
            setItems(current => current.flatMap(row => row.localKey === splitDraft.localKey ? replacements : [row]));
            return { ok: true, data: {} };
          }} />
      )}

      {paidReview && (
      <BottomSheet open containFocus dismissible={!isPending} title="Pembayaran lunas terdampak" onClose={() => setPaidReview(null)}>
      <div className="space-y-3">
        <PaidEditReview changes={paidReview.changes} participants={participants} />
        <p className="text-sm text-[var(--ink-secondary)]">Peserta akan melihat perubahan ini di Room.</p>
        {errorMessage && <p role="alert" className="text-sm text-[var(--owe)]">{errorMessage}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={isPending} onClick={() => stale ? onCancel() : setPaidReview(null)}>
            {stale ? "Tutup" : "Kembali"}
          </Button>
          {!stale && (
            <Button className="flex-1" disabled={isPending}
              onClick={() => void submitDraft({ ...paidReview.draft, confirmPaidChanges: true })}>
              {isPending ? "Menyimpan…" : "Simpan & beri tahu"}
            </Button>
          )}
        </div>
      </div>
      </BottomSheet>
      )}

    </>
  );
}
