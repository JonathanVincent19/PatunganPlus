"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  /** false: tanpa tombol tutup, klik di luar dan Escape tidak menutup panel. */
  dismissible?: boolean;
}

export function BottomSheet({
  open,
  onClose,
  title,
  description,
  children,
  className,
  dismissible = true,
}: BottomSheetProps) {
  const titleId = React.useId();
  const panelRef = React.useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && dismissible) {
        onClose();
      }
    };

    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.overflow = previousBodyOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose, dismissible]);
  React.useEffect(() => {
    if (!open || !mounted || dismissible) return;
    // Panel wajib diisi: arahkan fokus ke dalam panel supaya pembaca layar langsung masuk.
    panelRef.current?.focus();
  }, [open, mounted, dismissible]);

  if (!open || !mounted) {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center overflow-hidden bg-stone-950/45 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={dismissible ? onClose : undefined}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cn(
          "grid max-h-[88dvh] outline-none w-full max-w-lg grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-t-2xl border border-[#E7E0D5] bg-white shadow-sm sm:max-h-[90dvh] sm:rounded-2xl",
          className,
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <div className={cn(
          "flex justify-between gap-3 border-b border-[#E7E0D5] px-5",
          description ? "items-start py-4" : "min-h-14 items-center py-1.5",
        )}>
          <div className="min-w-0">
            <h2 id={titleId} className="truncate text-base font-semibold text-[#1C1A17]">
              {title}
            </h2>
            {description ? (
              <p className="mt-1 text-xs leading-relaxed text-[#5F5A52]">{description}</p>
            ) : null}
          </div>
          {dismissible ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel"
              className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-[#8C857A] transition-[background-color,color] duration-150 ease-out hover:bg-[#F2EEE6] hover:text-[#1C1A17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <X className="h-5 w-5" strokeWidth={1.5} />
            </button>
          ) : null}
        </div>

        <div
          className="min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-5 py-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
