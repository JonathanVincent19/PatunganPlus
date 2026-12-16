import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/config/site";

// Hanya halaman publik. Halaman /room/* sengaja tidak masuk (privat, noindex).
const PUBLIC_PATHS = ["/", "/cara-split-bill", "/demo"] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const base = getSiteUrl();
  return PUBLIC_PATHS.map((path) => ({ url: new URL(path, base).toString() }));
}
