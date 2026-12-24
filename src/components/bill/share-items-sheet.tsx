"use client";

import { useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { AvatarBadge } from "@/components/room/avatar-badge";
import { exactSubtotal } from "@/lib/engine/precision";
import { allocateProportional } from "@/lib/engine";
import { Button } from "@/components/ui/button";
import { BottomSheet } from "@/components/ui/sheet";
import { RupiahText } from "@/components/ui/rupiah-text";
import type { BillRecord, PaidTransferChange, ParticipantRecord } from "@/lib/supabase/types";
import type { ActionResult } from "@/actions/types";
import type { SaveBillInput } from "@/lib/validators/bill";
import { PaidEditReview } from "./paid-edit-review";

export type ShareTarget = { bill: BillRecord; ids: string[]; revision: string };

export function ShareItemsSheet({ target, participants, save, close }: {
  target: ShareTarget;
  participants: ParticipantRecord[];
  save: (items: SaveBillInput["items"], confirmed: boolean) =>
    Promise<ActionResult<{ billId: string } | { paidChanges: PaidTransferChange[] }>>;
  close: () => void;
}) {
  const rows = target.bill.items.filter(i => target.ids.includes(i.id));
  const [selected, setSelected] = useState(() => {
    const diners = new Set(target.bill.items.flatMap(i => i.claims.map(c => c.participantId)));
    return participants.filter(p => !diners.size || diners.has(p.id)).map(p => p.id);
  });
  const [review, setReview] = useState<PaidTransferChange[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const splitOwners = selected.map(participantId => ({ participantId, shareCount: 1 }));
      const result = await save(target.bill.items.map(item => ({
        ...item, splitOwners: target.ids.includes(item.id) ? splitOwners : undefined,
      })), !!review);
      if (!result.ok) setError(result.error);
      else if ("paidChanges" in result.data) setReview(result.data.paidChanges);
      else close();
    } catch {
      setError("Gagal membagi item. Periksa koneksi dan coba lagi.");
    } finally {
      setBusy(false);
    }
  }
  const precise = rows.some(row => row.totalPriceSen != null);
  const preview = new Map(selected.map(id => [id, 0]));
  if (selected.length) {
    for (const row of rows) {
      const allocation = allocateProportional(precise ? row.totalPriceSen ?? row.totalPrice * 100 : row.totalPrice, selected.map(id => ({ id, weight: 1 })));
      for (const id of selected) preview.set(id, (preview.get(id) ?? 0) + (allocation[id] ?? 0));
    }
  }

  return (
    <BottomSheet open title={review ? "Periksa pembayaran" : "Bagi rata"}
      onClose={() => !busy && close()}>
      <div className="space-y-4">
        {review ? <PaidEditReview changes={review} participants={participants} /> : (
          <>
            <section className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5">
              <ul className="space-y-2 text-sm">
                {rows.map(row => (
                  <li className="flex items-baseline justify-between gap-3" key={row.id}>
                    <span className="min-w-0 break-words font-medium">{row.name}</span>
                    <RupiahText amount={row.totalPrice} sen={row.totalPriceSen} className="shrink-0 font-semibold" />
                  </li>
                ))}
              </ul>
              {rows.length > 1 && (
                <div className="receipt-divider mt-3 flex justify-between gap-2 pt-3 text-sm font-semibold">
                  <span>Total biaya</span><RupiahText sen={exactSubtotal(rows)} />
                </div>
              )}
            </section>
            {rows.some(i => i.claims.length > 0) && (
              <div className="flex items-start gap-2 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-soft)] p-3 text-xs leading-relaxed text-[var(--warning)]">
                <AlertTriangle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" />
                <span>Bagian peserta yang sudah memilih akan dihitung ulang secara rata.</span>
              </div>
            )}
            <section className="space-y-2" aria-label="Peserta yang ikut berbagi">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Dibagi ke {selected.length} orang</h3>
                <Button type="button" variant="ghost" size="sm" disabled={busy}
                  className="text-[var(--primary)]" onClick={() => setSelected(participants.map(p => p.id))}>Pilih semua</Button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {participants.map(p => {
                  const on = selected.includes(p.id);
                  return (
                    <button key={p.id} type="button" disabled={busy} aria-pressed={on}
                      onClick={() => setSelected(on ? selected.filter(id => id !== p.id) : [...selected, p.id])}
                      className={`flex min-h-12 min-w-0 cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 disabled:opacity-60 motion-reduce:transition-none ${on
                        ? "border-[var(--primary)] bg-[var(--primary-tint)]"
                        : "border-[var(--border)] bg-[var(--card)] hover:bg-[var(--surface-inset)]"}`}>
                      <AvatarBadge name={p.name} color={p.avatarColor} size="sm" singleInitial />
                      <span className="min-w-0 flex-1 break-words font-medium">{p.name}</span>
                      <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--card)]">
                        {on && <Check size={14} strokeWidth={2.5} className="text-[var(--primary)]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
            {selected.length > 0 && (
              <div className="rounded-xl bg-[var(--surface-inset)] px-3 py-3">

                {(() => {
                  const amounts = Array.from(preview.values());
                  const min = Math.min(...amounts);
                  const max = Math.max(...amounts);
                  return (
                    <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                      <span className="text-[var(--ink-secondary)]">Bagian item / orang</span>
                      <span className="text-base font-semibold text-[var(--foreground)]">
                        <RupiahText amount={min} sen={precise ? min : undefined} />{min !== max && <> – <RupiahText amount={max} sen={precise ? max : undefined} /></>}
                      </span>
                    </p>
                  );
                })()}
                <p className="mt-1 text-xs text-[var(--ink-secondary)]">Penyesuaian struk dihitung di ringkasan.</p>
              </div>
            )}
          </>
        )}
        {error && <p role="alert" className="text-sm text-[var(--owe)]">{error}</p>}
        <Button className="w-full" disabled={busy || !selected.length} onClick={submit}>
          {busy ? "Menyimpan…" : review ? "Simpan & beri tahu" : "Bagi rata"}
        </Button>
      </div>
    </BottomSheet>
  );
}
