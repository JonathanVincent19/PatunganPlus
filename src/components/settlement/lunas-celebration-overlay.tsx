"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui/button";
import { RupiahText } from "@/components/ui/rupiah-text";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { BRAND_CONFIG } from "@/config/brand";
import { cn } from "@/lib/utils";

export interface LunasReceiptLine {
  id: string;
  name: string;
  amount: number;
}

interface LunasCelebrationOverlayProps {
  open: boolean;
  roomTitle: string;
  billCount: number;
  transferCount: number;
  isExpenseMediatorActive: boolean;
  totalRoomSpend: number;
  participantLines: readonly LunasReceiptLine[];
  onClose: () => void;
  onCopyWhatsApp: () => void;
}

const ROW_BASE_DELAY_MS = 860;
const ROW_STEP_MS = 120;
const COUNT_UP_DURATION_MS = 650;
const CELEBRATION_EXIT_MS = 600;

function delayStyle(ms: number): React.CSSProperties {
  return { "--lunas-delay": `${ms}ms` } as React.CSSProperties;
}

export function LunasCelebrationOverlay({
  open,
  roomTitle,
  billCount,
  transferCount,
  isExpenseMediatorActive,
  totalRoomSpend,
  participantLines,
  onClose,
  onCopyWhatsApp,
}: LunasCelebrationOverlayProps) {
  const titleId = React.useId();
  const [mounted, setMounted] = React.useState(false);
  const [isClosing, setIsClosing] = React.useState(false);
  const [displayedTotal, setDisplayedTotal] = React.useState(() => Math.trunc(totalRoomSpend));
  const exitTimerRef = React.useRef<number | null>(null);
  const onCloseRef = React.useRef(onClose);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const displayLines = React.useMemo<readonly LunasReceiptLine[]>(() => {
    if (participantLines.length <= 6) {
      return participantLines;
    }

    const head = participantLines.slice(0, 5);
    const tail = participantLines.slice(5);
    const overflowSum = tail.reduce((sum, line) => sum + line.amount, 0);

    return [
      ...head,
      {
        id: "__overflow__",
        name: `+${tail.length} peserta lainnya`,
        amount: overflowSum,
      },
    ];
  }, [participantLines]);

  const timings = React.useMemo(() => {
    const totalDelayMs = ROW_BASE_DELAY_MS + displayLines.length * ROW_STEP_MS + 60;
    const noteDelayMs = totalDelayMs + 120;
    const stampDelayMs = totalDelayMs + 460;
    const recoilDelayMs = stampDelayMs + 180;
    const actionsDelayMs = stampDelayMs + 320;
    const autoCloseDelayMs = actionsDelayMs + 3400;

    return {
      totalDelayMs,
      noteDelayMs,
      stampDelayMs,
      recoilDelayMs,
      actionsDelayMs,
      autoCloseDelayMs,
    };
  }, [displayLines.length]);

  const startExit = React.useCallback(() => {
    if (exitTimerRef.current !== null) return;
    setIsClosing(true);
    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      setIsClosing(false);
      onCloseRef.current();
    }, CELEBRATION_EXIT_MS);
  }, []);

  React.useEffect(() => {
    if (!open) {
      setIsClosing(false);
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      return;
    }

    const safeTotal = Number.isFinite(totalRoomSpend) ? Math.trunc(totalRoomSpend) : 0;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;

    if (prefersReducedMotion || safeTotal === 0) {
      setDisplayedTotal(safeTotal);
    } else {
      setDisplayedTotal(0);
      const startTime = performance.now() + timings.totalDelayMs;

      const tick = (now: number) => {
        const progress = Math.min(Math.max((now - startTime) / COUNT_UP_DURATION_MS, 0), 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplayedTotal(progress >= 1 ? safeTotal : Math.round(safeTotal * eased));
        if (progress < 1) {
          rafId = window.requestAnimationFrame(tick);
        }
      };

      rafId = window.requestAnimationFrame(tick);
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        startExit();
      }
    };

    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    const autoCloseTimer = window.setTimeout(() => {
      startExit();
    }, timings.autoCloseDelayMs);

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.overflow = previousBodyOverflow;
      window.clearTimeout(autoCloseTimer);
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, totalRoomSpend, timings.totalDelayMs, timings.autoCloseDelayMs, startExit]);

  if (!open || !mounted) {
    return null;
  }

  const summaryMeta =
    transferCount > 0 && isExpenseMediatorActive
      ? `Beres lewat ${transferCount} transfer · Expense Mediator`
      : transferCount > 0
        ? `Beres lewat ${transferCount} transfer · ${participantLines.length} orang`
        : `Semua pas · ${participantLines.length} orang`;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={startExit}
      className={cn(
        "lunas-table-dots fixed inset-0 z-50 flex flex-col items-center justify-between overflow-hidden px-5 pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(1.75rem+env(safe-area-inset-bottom))]",
        isClosing ? "animate-lunas-backdrop-out" : "animate-lunas-backdrop-in",
      )}
    >
      <div aria-hidden="true" className="h-1 shrink-0" />

      <div
        onClick={(event) => event.stopPropagation()}
        className={cn(
          "my-auto w-full max-w-[340px]",
          isClosing ? "animate-lunas-receipt-out" : "animate-lunas-receipt-in",
        )}
      >
        <div className="animate-lunas-recoil" style={delayStyle(timings.recoilDelayMs)}>
          <div className="lunas-receipt-paper px-5 pt-5 pb-6">
            <div className="flex flex-col items-center text-center">
              <BrandLogo size="lg" />
              <h2
                id={titleId}
                className="font-display mt-3 text-2xl leading-[1.1] font-extrabold text-[#1C1A17]"
              >
                Beres semua.
              </h2>
              <p className="font-receipt-mono mt-1 max-w-full truncate text-[11px] text-[#5F5A52]">
                {roomTitle} · {billCount} struk
              </p>
            </div>

            <div className="my-3.5 border-t-[1.5px] border-dashed border-[#C9C1B4]" />

            {displayLines.length > 0 ? (
              <>
                <div className="font-receipt-mono space-y-1.5 text-xs">
                  {displayLines.map((line, index) => (
                    <div
                      key={line.id}
                      style={delayStyle(ROW_BASE_DELAY_MS + index * ROW_STEP_MS)}
                      className="animate-lunas-row flex items-center justify-between gap-3"
                    >
                      <span className="flex min-w-0 items-center gap-2 text-[#1C1A17]">
                        <Check
                          className="h-3.5 w-3.5 shrink-0 text-[#047857]"
                          strokeWidth={1.5}
                        />
                        <span className="truncate">{line.name}</span>
                      </span>
                      <RupiahText
                        amount={line.amount}
                        className="font-receipt-mono shrink-0 text-xs font-medium text-[#1C1A17]"
                      />
                    </div>
                  ))}
                </div>

                <div className="my-3.5 border-t-[1.5px] border-dashed border-[#C9C1B4]" />
              </>
            ) : null}

            <div
              style={delayStyle(timings.totalDelayMs)}
              className="animate-lunas-row flex items-baseline justify-between gap-2"
            >
              <span className="font-receipt-mono text-xs font-semibold tracking-[0.06em] text-[#5F5A52]">
                TOTAL
              </span>
              <RupiahText
                amount={displayedTotal}
                className="font-receipt-mono text-base font-bold text-[#1C1A17]"
              />
            </div>

            <div style={delayStyle(timings.noteDelayMs)} className="animate-lunas-row mt-2.5">
              <p className="font-receipt-mono text-[11px] text-[#5F5A52]">{summaryMeta}</p>
              <p className="mt-2 pr-20 text-xs leading-relaxed text-[#5F5A52]">
                Nggak ada yang nyangkut. Sampai nongkrong berikutnya.
              </p>
              <div className="font-receipt-mono mt-3 flex items-center justify-between gap-2 border-t border-dashed border-[#DFD8CC] pt-2 text-[10px] text-[#8C857A]">
                <span className="truncate">{BRAND_CONFIG.tagline}</span>
                <span className="shrink-0">IDR · PAS</span>
              </div>
            </div>

            <span
              style={delayStyle(timings.stampDelayMs)}
              className="animate-lunas-stamp font-display pointer-events-none absolute right-3 bottom-12 inline-flex items-center justify-center rounded-md border-[2.5px] border-[#047857] bg-[#FAF7F2]/80 px-3 py-1 text-2xl font-extrabold tracking-[0.12em] text-[#047857] uppercase outline-1 -outline-offset-4 outline-[#047857]/35 select-none"
            >
              LUNAS
            </span>
          </div>
        </div>
      </div>

      <div
        onClick={(event) => event.stopPropagation()}
        style={isClosing ? undefined : delayStyle(timings.actionsDelayMs)}
        className={cn(
          "w-full max-w-[340px] space-y-2",
          isClosing ? "animate-lunas-actions-out" : "animate-lunas-row",
        )}
      >
        <Button
          type="button"
          size="lg"
          className="w-full bg-[#FAF7F2] text-[#063B2B] shadow-none hover:bg-white active:bg-[#F2EEE6]"
          onClick={() => {
            onCopyWhatsApp();
            startExit();
          }}
        >
          <WhatsAppIcon className="h-4 w-4" />
          Salin untuk WhatsApp
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="w-full text-[#A7F3D0] hover:bg-white/10 hover:text-white"
          onClick={startExit}
        >
          Tutup
        </Button>
      </div>
    </div>,
    document.body,
  );
}
