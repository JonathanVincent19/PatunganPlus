import { AVATAR_COLOR_CLASSES, getParticipantInitials } from "@/components/room/avatar-badge";
import type { AvatarColor } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

export interface AvatarStackItem {
  id: string;
  name: string;
  avatarColor: AvatarColor;
}

export function AvatarStack({
  participants,
  maxVisible = 4,
  size = "sm",
  ringClassName = "ring-white",
  className,
}: {
  participants: readonly AvatarStackItem[];
  maxVisible?: number;
  size?: "xs" | "sm";
  ringClassName?: string;
  className?: string;
}) {
  if (participants.length === 0) {
    return null;
  }

  const visible = participants.slice(0, maxVisible);
  const overflow = participants.length - visible.length;
  const dimensionClass = size === "xs" ? "h-6 w-6 text-[10px]" : "h-7 w-7 text-[11px]";
  const overflowDimensionClass =
    size === "xs" ? "h-6 min-w-6 px-1 text-[10px]" : "h-7 min-w-7 px-1.5 text-[11px]";

  return (
    <div
      className={cn(
        "inline-flex items-center",
        size === "xs" ? "-space-x-1.5" : "-space-x-2",
        className,
      )}
      aria-label={`${participants.length} peserta`}
    >
      {visible.map((participant) => (
        <span
          key={participant.id}
          title={participant.name}
          className={cn(
            "inline-flex items-center justify-center rounded-full border font-semibold ring-2 select-none",
            dimensionClass,
            ringClassName,
            AVATAR_COLOR_CLASSES[participant.avatarColor],
          )}
        >
          {getParticipantInitials(participant.name).slice(0, 1)}
        </span>
      ))}
      {overflow > 0 ? (
        <span
          className={cn(
            "font-mono-num inline-flex items-center justify-center rounded-full bg-[#047857] font-semibold text-white ring-2 select-none",
            overflowDimensionClass,
            ringClassName,
          )}
        >
          +{overflow}
        </span>
      ) : null}
    </div>
  );
}
