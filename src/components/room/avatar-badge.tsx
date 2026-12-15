import type { AvatarColor } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

/**
 * 8 warna pastel non-status (tanpa hijau & tanpa oranye) agar chip peserta
 * tidak pernah tertukar dengan status "Lunas" atau "Belum ada yang pilih".
 */
export const AVATAR_COLOR_CLASSES: Record<AvatarColor, string> = {
  sky: "bg-[#DBEAFE] text-[#1E40AF] border-[#BFDBFE]",
  indigo: "bg-[#EDE9FE] text-[#5B21B6] border-[#DDD6FE]",
  rose: "bg-[#FFE4E6] text-[#9F1239] border-[#FECDD3]",
  orange: "bg-[#FAE8FF] text-[#86198F] border-[#F5D0FE]",
  teal: "bg-[#CFFAFE] text-[#155E75] border-[#A5F3FC]",
  emerald: "bg-[#E0E7FF] text-[#3730A3] border-[#C7D2FE]",
  slate: "bg-[#E2E8F0] text-[#334155] border-[#CBD5E1]",
  amber: "bg-[#F2EEE6] text-[#5F5A52] border-[#E7E0D5]",
};

export function getParticipantInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0]?.[0] ?? "?";
  const second = parts.length > 1 ? (parts[1]?.[0] ?? "") : (parts[0]?.[1] ?? "");
  return `${first}${second}`.toUpperCase();
}

export function AvatarBadge({
  name,
  color,
  size = "md",
  singleInitial = false,
  className,
}: {
  name: string;
  color: AvatarColor;
  size?: "xs" | "sm" | "md";
  singleInitial?: boolean;
  className?: string;
}) {
  const initials = getParticipantInitials(name);
  const label = singleInitial ? initials.slice(0, 1) : initials;

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full border font-semibold select-none",
        size === "xs"
          ? "h-6 w-6 text-[10px]"
          : size === "sm"
            ? "h-7 w-7 text-[11px]"
            : "h-9 w-9 text-xs",
        AVATAR_COLOR_CLASSES[color],
        className,
      )}
    >
      {label}
    </span>
  );
}
