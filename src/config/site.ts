const LOCAL_FALLBACK_URL = "http://localhost:3000";

function parseUrl(raw: string | undefined): URL | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed);
  } catch {
    return null;
  }
}

/**
 * URL publik situs, dipakai untuk canonical, sitemap, robots, dan Open Graph.
 *
 * Urutan: `NEXT_PUBLIC_APP_URL`, lalu domain produksi yang disediakan Vercel
 * (`VERCEL_PROJECT_PRODUCTION_URL`, tanpa protokol), lalu localhost. Fallback Vercel
 * mencegah canonical dan sitemap menunjuk ke localhost bila variabel pertama lupa diisi.
 */
export function getSiteUrl(): URL {
  return (
    parseUrl(process.env.NEXT_PUBLIC_APP_URL) ??
    parseUrl(
      process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
        : undefined,
    ) ??
    new URL(LOCAL_FALLBACK_URL)
  );
}

/** Kode verifikasi Google Search Console (metode tag HTML). Opsional. */
export function getGoogleSiteVerification(): string | undefined {
  return process.env.GOOGLE_SITE_VERIFICATION?.trim() || undefined;
}
