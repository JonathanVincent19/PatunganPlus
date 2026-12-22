import { BRAND_CONFIG } from "@/config/brand";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_MAP = {
  sm: {
    img: "h-7 w-7",
    text: "text-xl",
  },
  md: {
    img: "h-9 w-9",
    text: "text-2xl",
  },
  lg: {
    img: "h-12 w-12",
    text: "text-3xl",
  },
} as const;

export function BrandLogo({ size = "md", className }: BrandLogoProps) {
  const dims = SIZE_MAP[size];

  return (
    <span
      role="img"
      aria-label={BRAND_CONFIG.name}
      className={cn("inline-flex items-center gap-0.5 select-none", className)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/logomark-ui.webp"
        width={336}
        height={336}
        alt=""
        aria-hidden="true"
        className={cn(dims.img, "shrink-0 object-contain mix-blend-multiply")}
      />
      {BRAND_CONFIG.usePunLockup ? (
        <span
          aria-hidden="true"
          className={cn(
            "font-display inline-flex items-baseline font-bold tracking-tight text-[var(--primary)]",
            dims.text,
          )}
        >
          <span>{BRAND_CONFIG.punSuffix.replace("+", "")}</span>
          <sup className="-top-1.5 ml-0.5 text-[0.72em] font-bold">+</sup>
        </span>
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            "font-display ml-1.5 font-bold tracking-tight text-[var(--primary)]",
            dims.text,
          )}
        >
          {BRAND_CONFIG.name}
        </span>
      )}
    </span>
  );
}
