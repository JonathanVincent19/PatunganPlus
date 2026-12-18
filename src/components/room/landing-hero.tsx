"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Camera, CheckCircle2, Send } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { CreateRoomForm } from "@/components/room/create-room-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RupiahText } from "@/components/ui/rupiah-text";
import { BottomSheet } from "@/components/ui/sheet";
import { BRAND_CONFIG } from "@/config/brand";
import { cn } from "@/lib/utils";

interface HeroReceiptLine {
  name: string;
  qtyLabel?: string;
  chips: ReadonlyArray<{ initial: string; colorClass: string }>;
  amount: number;
}

const HERO_RECEIPT_ITEMS: readonly HeroReceiptLine[] = [
  {
    name: "Sate ayam",
    qtyLabel: "×2",
    chips: [
      { initial: "D", colorClass: "bg-[#EDE9FE] text-[#5B21B6]" },
      { initial: "S", colorClass: "bg-[#FFE4E6] text-[#9F1239]" },
    ],
    amount: 70_000,
  },
  {
    name: "Sate kambing",
    chips: [{ initial: "B", colorClass: "bg-[#DBEAFE] text-[#1E40AF]" }],
    amount: 55_000,
  },
  {
    name: "Es teh",
    qtyLabel: "×3",
    chips: [
      { initial: "D", colorClass: "bg-[#EDE9FE] text-[#5B21B6]" },
      { initial: "R", colorClass: "bg-[#CFFAFE] text-[#155E75]" },
      { initial: "S", colorClass: "bg-[#FFE4E6] text-[#9F1239]" },
    ],
    amount: 15_000,
  },
];

function extractSlugFromInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const roomMatch = trimmed.match(/\/room\/([a-z0-9-]+)/i);
  if (roomMatch?.[1]) {
    return roomMatch[1].toLowerCase();
  }

  const normalized = trimmed.replace(/^\/+|\/+$/g, "").toLowerCase();
  if (/^[a-z0-9-]{8,80}$/.test(normalized)) {
    return normalized;
  }
  return null;
}

export function LandingHero() {
  const router = useRouter();
  const [createSheetOpen, setCreateSheetOpen] = React.useState(false);
  const [openRoomSheetOpen, setOpenRoomSheetOpen] = React.useState(false);
  const [roomLinkInput, setRoomLinkInput] = React.useState("");
  const [openRoomError, setOpenRoomError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (window.location.hash === "#buat-room") {
      setCreateSheetOpen(true);
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
  }, []);

  const handleOpenExistingRoom = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setOpenRoomError(null);

    const slug = extractSlugFromInput(roomLinkInput);
    if (!slug) {
      setOpenRoomError("Masukkan tautan atau kode slug room yang valid (mis. bukber-tim-abc123).");
      return;
    }

    setOpenRoomSheetOpen(false);
    router.push(`/room/${slug}`);
  };

  return (
    <main className="flex min-h-dvh flex-col justify-between px-5 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between gap-3">
        <BrandLogo size="sm" />
        <button
          type="button"
          onClick={() => {
            setOpenRoomError(null);
            setOpenRoomSheetOpen(true);
          }}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-[10px] px-3 text-sm font-medium text-[var(--foreground)] transition-[background-color] duration-150 ease-out hover:bg-[var(--surface-inset)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          Buka room
        </button>
      </header>

      <section className="my-auto py-6">
        <div className="space-y-3">
          <h1 className="font-display text-[34px] leading-[1.08] font-bold tracking-tight text-[var(--foreground)] sm:text-[38px]">
            Patungan, tanpa itung-itungan.
          </h1>
          <p className="text-[15px] leading-relaxed text-[var(--ink-secondary)]">
            Foto struknya, kirim satu link ke grup. Semua orang tap pesanannya sendiri, pajak sampai
            pembulatan kehitung pas.
          </p>
        </div>

        <div className="relative mt-7 mb-9 pr-4">
          <div className="receipt-serrated -rotate-1 drop-shadow-[0_10px_24px_rgba(30,37,34,0.06)]">
            <div className="rounded-t-2xl border-x border-t border-[var(--border)] bg-[var(--card)] px-4 pt-4 pb-3.5">
              <p className="text-sm font-semibold text-[var(--foreground)]">Warung Sate Bu Rini</p>

              <div className="mt-3 space-y-2.5">
                {HERO_RECEIPT_ITEMS.map((item) => (
                  <div key={item.name} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[var(--foreground)]">
                        {item.name}
                        {item.qtyLabel ? (
                          <span className="ml-1 text-[var(--ink-muted)]">{item.qtyLabel}</span>
                        ) : null}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <span className="inline-flex items-center -space-x-1">
                        {item.chips.map((chip) => (
                          <span
                            key={`${item.name}-${chip.initial}`}
                            className={cn(
                              "inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold ring-1 ring-white",
                              chip.colorClass,
                            )}
                          >
                            {chip.initial}
                          </span>
                        ))}
                      </span>
                      <span className="w-20 text-right font-semibold text-[#1C1A17]">
                        <RupiahText amount={item.amount} />
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="receipt-divider my-3" />

              <div className="flex items-baseline justify-between gap-2 pr-14 sm:pr-16">
                <div>
                  <span className="text-sm font-semibold text-[var(--foreground)]">Total</span>
                  <span className="ml-1.5 text-[11px] text-[var(--ink-muted)]">
                    +PB1 &amp; pembulatan
                  </span>
                </div>
                <span className="text-base font-bold text-[#1C1A17]">
                  <RupiahText amount={209_300} />
                </span>
              </div>
            </div>
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-2 -bottom-5 inline-flex items-end select-none"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logomark.png"
              alt=""
              className="h-24 w-24 shrink-0 object-contain mix-blend-multiply sm:h-28 sm:w-28"
            />
            {BRAND_CONFIG.usePunLockup ? (
              <span className="font-display -ml-7 inline-flex items-baseline pb-1.5 text-2xl leading-none font-extrabold tracking-tight text-[var(--primary)] [-webkit-text-stroke:4px_#FAF7F2] [paint-order:stroke_fill] sm:-ml-8 sm:pb-2 sm:text-3xl">
                <span>{BRAND_CONFIG.punSuffix.replace("+", "")}</span>
                <sup className="-top-2 ml-0.5 text-[0.7em] font-extrabold">+</sup>
              </span>
            ) : (
              <span className="font-display -ml-5 pb-2 text-sm leading-none font-bold tracking-tight text-[var(--primary)] [-webkit-text-stroke:3px_#FAF7F2] [paint-order:stroke_fill]">
                {BRAND_CONFIG.name}
              </span>
            )}
          </div>
        </div>

        <div className="space-y-3">
          <Button
            type="button"
            size="lg"
            onClick={() => setCreateSheetOpen(true)}
            className="h-13 w-full rounded-xl text-base font-semibold"
          >
            Bikin room
          </Button>

          <Link href="/demo" className="block">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-13 w-full rounded-xl bg-[var(--card)] text-base font-semibold"
            >
              Lihat contoh room
            </Button>
          </Link>
          <Link
            href="/cara-split-bill"
            className="group flex min-h-11 items-center justify-center gap-1 rounded-[10px] text-sm font-medium text-[var(--ink-secondary)] transition-[color] duration-150 ease-out hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            Cara split bill &amp; tanya jawab
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4 transition-transform duration-150 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none"
              strokeWidth={1.5}
            />
          </Link>
        </div>
      </section>

      <footer className="flex items-center justify-between gap-2 pt-3 text-xs text-[var(--ink-secondary)]">
        <div className="inline-flex items-center gap-1.5">
          <Camera className="h-4 w-4 shrink-0 text-[var(--primary)]" strokeWidth={1.5} />
          <span>Foto struk</span>
        </div>
        <div className="inline-flex items-center gap-1.5">
          <Send className="h-4 w-4 shrink-0 text-[var(--primary)]" strokeWidth={1.5} />
          <span>Kirim link</span>
        </div>
        <div className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--primary)]" strokeWidth={1.5} />
          <span>Beres</span>
        </div>
      </footer>

      <BottomSheet
        open={createSheetOpen}
        onClose={() => setCreateSheetOpen(false)}
        title="Bikin room patungan"
        description="Isi nama acara dan namamu. Teman lain bisa langsung gabung lewat link"
      >
        <CreateRoomForm inSheet />
      </BottomSheet>

      <BottomSheet
        open={openRoomSheetOpen}
        onClose={() => setOpenRoomSheetOpen(false)}
        title="Buka room yang sudah ada"
        description="Tempel tautan room dari grup WhatsApp atau masukkan kode slug-nya"
      >
        <form onSubmit={handleOpenExistingRoom} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="existing-room-link">Link atau slug room</Label>
            <Input
              id="existing-room-link"
              placeholder="Contoh: /room/bukber-tim-abc123 atau bukber-tim-abc123"
              value={roomLinkInput}
              onChange={(e) => setRoomLinkInput(e.target.value)}
              required
            />
          </div>

          {openRoomError ? (
            <div
              role="alert"
              className="rounded-[10px] border border-red-200 bg-[var(--owe-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--owe)]"
            >
              {openRoomError}
            </div>
          ) : null}

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => setOpenRoomSheetOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" className="flex-1">
              Masuk ke room
            </Button>
          </div>
        </form>
      </BottomSheet>
    </main>
  );
}
