import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { IBM_Plex_Mono, Inter, Plus_Jakarta_Sans } from "next/font/google";
import { SiteAnalytics } from "@/components/site-analytics";
import { BRAND_CONFIG } from "@/config/brand";
import { getGoogleSiteVerification, getSiteUrl } from "@/config/site";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], display: "swap", variable: "--font-jakarta-local" });
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter-local" });
const receiptMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  preload: false,
  variable: "--font-receipt-local",
});

export const metadata: Metadata = {
  metadataBase: getSiteUrl(),
  title: {
    default: BRAND_CONFIG.seoTitle,
    template: `%s | ${BRAND_CONFIG.name}`,
  },
  description: BRAND_CONFIG.seoDescription,
  applicationName: BRAND_CONFIG.name,
  verification: { google: getGoogleSiteVerification() },
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: BRAND_CONFIG.name,
    title: `${BRAND_CONFIG.name} — ${BRAND_CONFIG.tagline}`,
    description: BRAND_CONFIG.shortDescription,
    images: [
      {
        url: "/brand/app-icon.png",
        width: 512,
        height: 512,
        alt: BRAND_CONFIG.name,
      },
    ],
  },
  twitter: {
    card: "summary",
    title: `${BRAND_CONFIG.name} — ${BRAND_CONFIG.tagline}`,
    description: BRAND_CONFIG.shortDescription,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="id" className={`${jakarta.variable} ${inter.variable} ${receiptMono.variable}`}>
      <body className="min-h-dvh bg-[var(--background)] text-[var(--foreground)] antialiased">
        <div className="mx-auto min-h-dvh w-full max-w-lg overflow-x-clip">{children}</div>
        <SiteAnalytics />
      </body>
    </html>
  );
}
