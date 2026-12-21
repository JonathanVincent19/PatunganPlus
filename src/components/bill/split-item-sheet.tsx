"use client";

import { Check, ChevronDown, UserRound } from "lucide-react";
import { useState } from "react";
import type { ActionResult } from "@/actions/types";
import { Button } from "@/components/ui/button";
import { RupiahText } from "@/components/ui/rupiah-text";
import { BottomSheet } from "@/components/ui/sheet";
import { calculateBillSplit } from "@/lib/engine";
import type { BillItemRecord, BillRecord, PaidTransferChange, ParticipantRecord } from "@/lib/supabase/types";
import { buildEditedBill, splitItemPrices, toEngineBills } from "@/lib/utils/bill-edit";
import type { SplitBillItemInput } from "@/lib/validators/bill";
import { PaidEditReview } from "./paid-edit-review";

export type SplitSelection = Pick<SplitBillItemInput, "separated" | "owners">;

export function SplitItemSheet({
  item, bill, itemCount, participants, activeParticipantId, embedded = false, confirm, close,
}: {
  item: BillItemRecord;
  bill?: BillRecord;
  itemCount: number;
  participants: readonly ParticipantRecord[];
  activeParticipantId?: string | null;
  embedded?: boolean;
  confirm: (selection: SplitSelection, confirmed: boolean) =>
    Promise<ActionResult<{ billId?: string; paidChanges?: PaidTransferChange[] }>>;
  close: () => void;
}) {
  const [separated, setSeparated] = useState<number | "all">(1);
  const initialOwners = item.claims.map((claim) => claim.participantId);
  const [owners, setOwners] = useState<string[][]>([initialOwners, []]);
  const [paidChanges, setPaidChanges] = useState<PaidTransferChange[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const parts = splitItemPrices(item, separated, itemCount);
  const canPick = participants.length > 0;
  const weights = new Map(item.claims.map((claim) => [claim.participantId, claim.shareCount]));

  function chooseMode(mode: number | "all") {
    setSeparated(mode);
    setOwners(Array.from({ length: mode === "all" ? item.quantity : 2 },
      (_, index) => index === 0 ? initialOwners : []));
  }

  // Dalam editor, tagihan akhir bisa masih berubah sebelum tombol Simpan.
  let preview: ReturnType<typeof calculateBillSplit> | null = null;
  if (parts && bill) {
    const index = bill.items.findIndex((row) => row.id === item.id);
    if (index >= 0) {
      const items = [
        ...bill.items.slice(0, index),
        ...parts.map((part, offset) => ({ ...part, notes: item.notes, sharedFee: item.sharedFee, isTaxable: item.isTaxable, hasService: item.hasService, name: item.name, id: offset === 0 ? item.id : undefined })),
        ...bill.items.slice(index + 1),
      ];
      const assigned = new Map(owners.map((group, offset) => [index + offset, group.map((participantId) => ({
        participantId, shareCount: offset === 0 ? weights.get(participantId) ?? 1 : 1,
      }))]));
      const [engineBill] = toEngineBills([buildEditedBill(bill, bill, items, assigned)]);
      if (engineBill) {
        try {
          preview = calculateBillSplit(engineBill, participants.map((person) => person.id));
        } catch {
          // Validasi server tetap berlaku untuk struk yang lama atau tidak konsisten.
        }
      }
    }
  }

  async function submit() {
    if (!parts || pending || stale) return;
    setPending(true);
    setError("");
    try {
      const result = await confirm({ separated, owners }, paidChanges.length > 0);
      if (result.ok) {
        if (result.data.paidChanges) setPaidChanges(result.data.paidChanges);
        else close();
      } else {
        setError(result.error);
        setStale(result.code === "BILL_EDIT_CONFLICT");
      }
    } catch {
      setError("Gagal menyimpan. Silakan coba lagi.");
    } finally {
      setPending(false);
    }
  }

  const title = paidChanges.length ? "Pembayaran lunas terdampak" : `Pisahkan ${item.name}`;
  const content = (
      <div className="space-y-3">
        {embedded && <h3 className="font-semibold">{title}</h3>}
        {paidChanges.length ? (
          <PaidEditReview changes={paidChanges} participants={participants} />
        ) : (
          <>
            {item.quantity > 2 && (
              <label className="relative block">
                <span className="sr-only">Cara memisahkan</span>
                <select className="min-h-11 w-full cursor-pointer appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--card)] pr-10 pl-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  value={separated} onChange={(event) => chooseMode(event.target.value === "all" ? "all" : Number(event.target.value))}>
                  {Array.from({ length: item.quantity - 1 }, (_, i) => (
                    <option key={i} value={i + 1}>{i === 0 ? "Pisahkan satu" : `Pisahkan ${i + 1}`} · {item.quantity - i - 1} + {i + 1}</option>
                  ))}
                  <option value="all">Pisahkan semua · {item.quantity} kartu ×1</option>
                </select>
                <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" />
              </label>
            )}
            {activeParticipantId && parts && (
              <Button type="button" variant="ghost" size="sm" className="w-full bg-[var(--primary-tint)] text-[var(--primary)] hover:bg-[var(--primary-soft)]" onClick={() => {
                setSeparated(1);
                setOwners([initialOwners.filter((id) => id !== activeParticipantId), [activeParticipantId]]);
              }}><UserRound aria-hidden />Pisahkan satu untuk saya</Button>
            )}
            {!parts && <p role="alert" className="text-sm text-[var(--warning)]">Hasil pemisahan melebihi batas 200 item per struk.</p>}
            {canPick && parts && (
              <p className="text-xs text-[var(--ink-secondary)]">Pilih nama yang ikut makan di tiap bagian.</p>
            )}
            {parts?.map((part, index) => (
              <fieldset key={index} className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3">
                <legend className="sr-only">Bagian {index + 1}</legend>
                <div className="flex flex-wrap items-baseline justify-between gap-1 text-sm font-semibold">
                  <span>Bagian {index + 1} <span className="text-[var(--ink-secondary)]">×{part.quantity}</span></span>
                  {canPick && !owners[index]?.length && <span className="text-xs font-medium text-[var(--warning)]">Belum dipilih</span>}
                  <RupiahText amount={part.totalPrice} />
                </div>
                {canPick && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {participants.map((person) => (
                      <label key={person.id} className="inline-flex min-h-11 min-w-11 max-w-full flex-[1_0_auto] cursor-pointer items-center justify-center gap-0.5 rounded-[10px] border border-[var(--border-strong)] bg-white px-1 text-xs font-medium text-[var(--ink-secondary)] has-checked:border-[var(--primary)] has-checked:bg-[var(--primary-soft)] has-checked:text-[var(--ink-deep)] has-focus-visible:ring-2 has-focus-visible:ring-[var(--ring)] has-focus-visible:ring-offset-2">
                        <input type="checkbox" className="peer sr-only"
                          checked={owners[index]?.includes(person.id) ?? false}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setOwners((current) => current.map((group, i) => i !== index ? group :
                              checked ? [...group, person.id] : group.filter((id) => id !== person.id)));
                          }}
                        />
                        <Check aria-hidden className="size-3 shrink-0 text-[var(--primary)] invisible peer-checked:visible" strokeWidth={3} />
                        <span className="-translate-x-[7px] peer-checked:translate-x-0 [overflow-wrap:anywhere]">{person.name}{index === 0 && (weights.get(person.id) ?? 0) > 1 ? ` (${weights.get(person.id)}×)` : ""}</span>
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
            ))}
            {preview && (
              <div className="space-y-1 border-t border-dashed border-[var(--border-strong)] pt-3 text-sm" aria-live="polite">
                <p className="mb-2 font-semibold">Bagian per orang di struk ini</p>
                {participants.map((person) => (
                  <p key={person.id} className="flex flex-wrap justify-between gap-1 text-[var(--ink-secondary)]">
                    <span className="[overflow-wrap:anywhere]">{person.name}</span>
                    <RupiahText className="ml-auto font-medium text-[var(--foreground)]" amount={preview.participantBreakdowns[person.id]?.total ?? 0} />
                  </p>
                ))}
                {!preview.isFullyClaimed && (
                  <p className="flex flex-wrap justify-between gap-1 font-medium text-[var(--warning)]">
                    Belum dipilih <RupiahText amount={preview.unclaimedTotal} />
                  </p>
                )}
              </div>
            )}
          </>
        )}
        {error && <p role="alert" className="text-sm text-[var(--owe)]">{error}</p>}
        {paidChanges.length > 0 && <p className="text-sm text-[var(--ink-secondary)]">Peserta akan melihat perubahan ini di Room.</p>}
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-[var(--border)] bg-white pt-3">
          <Button variant="outline" disabled={pending} onClick={close}>{stale ? "Tutup" : "Batal"}</Button>
          {!stale && <Button className="flex-1" disabled={!parts || pending} onClick={() => void submit()}>
            {pending ? "Menyimpan…" : paidChanges.length ? "Simpan & beri tahu" : "Pisahkan item"}
          </Button>}
        </div>
      </div>
  );
  if (embedded) return content;
  return <BottomSheet open onClose={close} dismissible={!pending} title={title}>{content}</BottomSheet>;
}
