import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium",
  {
    variants: {
      variant: {
        default: "bg-[var(--accent)] text-[var(--accent-foreground)]",
        secondary: "bg-[var(--surface-inset)] text-[var(--ink-secondary)]",
        success: "bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]",
        lunas: "bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] font-semibold",
        waiting: "bg-[#F2EEE6] text-[#5F5A52] border border-[#E7E0D5]",
        unclaimed: "bg-[#FEF3C7] text-[#B45309] border border-[#FCD34D]",
        owe: "bg-[var(--owe-soft)] text-[var(--owe)] border border-red-200",
        warning:
          "bg-[var(--warning-soft)] text-[var(--warning)] border border-[var(--warning-border)]",
        destructive: "bg-[var(--owe-soft)] text-[var(--owe)]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
