import { cn } from "@/lib/utils";

const IDR_NUMBER_FORMATTER = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 0,
});

export interface RupiahTextProps {
  amount?: number;
  sen?: number;
  className?: string;
  showPositiveSign?: boolean;
}

/**
 * Menampilkan nominal Rupiah dengan angka tabular (Inter) dan prefix "Rp"
 * sedikit lebih kecil/ringan agar mata langsung tertuju pada angka nominal.
 */
export function RupiahText({ amount = 0, sen, className, showPositiveSign = false }: RupiahTextProps) {
  const safeAmount = sen ?? (Number.isFinite(amount) ? Math.trunc(amount) : 0);
  const sign = safeAmount < 0 ? "-" : showPositiveSign && safeAmount > 0 ? "+" : "";
  const fraction = Math.abs((sen ?? 0) % 100);
  const formattedAbs = IDR_NUMBER_FORMATTER.format(Math.floor(Math.abs(safeAmount) / (sen == null ? 1 : 100)))
    + (fraction ? "," + String(fraction).padStart(2, "0") : "");

  return (
    <span className={cn("font-mono-num inline-flex items-baseline whitespace-nowrap", className)}>
      {sign ? <span className="mr-[0.06em]">{sign}</span> : null}
      <span className="mr-[0.2em] text-[0.8em] font-medium opacity-75">Rp</span>
      <span>{formattedAbs}</span>
    </span>
  );
}
