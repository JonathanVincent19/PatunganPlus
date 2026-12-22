import { afterEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { getGoogleSiteVerification, getSiteUrl } from "../site";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getSiteUrl", () => {
  it("memakai NEXT_PUBLIC_APP_URL bila valid", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://patungan.example");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "ignored.vercel.app");
    expect(getSiteUrl().origin).toBe("https://patungan.example");
  });

  it("jatuh ke domain produksi Vercel bila NEXT_PUBLIC_APP_URL kosong", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "patungan-plus.vercel.app");
    expect(getSiteUrl().origin).toBe("https://patungan-plus.vercel.app");
  });

  it("jatuh ke domain produksi Vercel bila NEXT_PUBLIC_APP_URL tidak valid", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "bukan url");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "patungan-plus.vercel.app");
    expect(getSiteUrl().origin).toBe("https://patungan-plus.vercel.app");
  });

  it("jatuh ke localhost bila tidak ada konfigurasi", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    expect(getSiteUrl().origin).toBe("http://localhost:3000");
  });
});

describe("getGoogleSiteVerification", () => {
  it("mengembalikan undefined bila kosong", () => {
    vi.stubEnv("GOOGLE_SITE_VERIFICATION", "  ");
    expect(getGoogleSiteVerification()).toBeUndefined();
  });

  it("mengembalikan kode yang sudah di-trim", () => {
    vi.stubEnv("GOOGLE_SITE_VERIFICATION", " abc123 ");
    expect(getGoogleSiteVerification()).toBe("abc123");
  });
});

describe("sitemap dan robots", () => {
  it("sitemap hanya memuat halaman publik dengan URL absolut", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://patungan.example");
    expect(sitemap().map((entry) => entry.url)).toEqual([
      "https://patungan.example/",
      "https://patungan.example/cara-split-bill",
      "https://patungan.example/demo",
    ]);
  });

  it("robots menunjuk ke sitemap dan tetap menutup /room/, /api/ dan /admin", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://patungan.example");
    const result = robots();
    expect(result.sitemap).toBe("https://patungan.example/sitemap.xml");
    const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rule?.disallow).toEqual(["/room/", "/api/", "/admin"]);
  });
});
