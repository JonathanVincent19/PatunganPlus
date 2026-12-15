const resolvedBrandName = process.env.NEXT_PUBLIC_BRAND_NAME?.trim() || "Patungan+";

export const BRAND_CONFIG = {
  name: resolvedBrandName,
  usePunLockup: resolvedBrandName.toLowerCase() === "patungan+",
  punSuffix: "an+",
  archetype: "The Clever Companion",
  tagline: "Satu Link, Beres Tanpa Drama.",
  shortDescription:
    "Klik untuk bagi bill bareng. 100% akurat, tanpa drama, tanpa login.",
  locale: "id-ID",
  currency: "IDR",
  whatsappFooter: (brandName: string) => `Dihitung otomatis dengan ${brandName}`,
} as const;
