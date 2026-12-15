import type { Metadata } from "next";
import { LandingHero } from "@/components/room/landing-hero";
import { BRAND_CONFIG } from "@/config/brand";
import { getSiteUrl } from "@/config/site";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

function buildJsonLd() {
  const url = new URL("/", getSiteUrl()).toString();
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: BRAND_CONFIG.name,
      alternateName: [BRAND_CONFIG.name.replace(/\+$/, " Plus")],
      url,
      inLanguage: BRAND_CONFIG.locale,
    },
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: BRAND_CONFIG.name,
      url,
      description: BRAND_CONFIG.seoDescription,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      inLanguage: BRAND_CONFIG.locale,
    },
  ];
}

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        // "<" di-escape agar nilai dari env tidak bisa menutup tag script.
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(buildJsonLd()).replace(/</g, "\\u003c"),
        }}
      />
      <LandingHero />
    </>
  );
}
