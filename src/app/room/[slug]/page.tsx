import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RoomShell } from "@/components/room/room-shell";
import { RoomUnavailable } from "@/components/room/room-unavailable";
import { BRAND_CONFIG } from "@/config/brand";
import { formatRupiah } from "@/lib/formatters/currency";
import { getRoomSnapshotBySlug, wasShortRoomRemoved } from "@/lib/supabase/room-queries";
import { roomSlugSchema } from "@/lib/validators/common";

export const dynamic = "force-dynamic";

const ROOM_ROBOTS: Metadata["robots"] = {
  index: false,
  follow: false,
  nocache: true,
  googleBot: {
    index: false,
    follow: false,
    noimageindex: true,
  },
};

interface RoomPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: RoomPageProps): Promise<Metadata> {
  const { slug } = await params;

  if (!roomSlugSchema.safeParse(slug).success) {
    return {
      title: "Room Tidak Ditemukan",
      description: BRAND_CONFIG.shortDescription,
      robots: ROOM_ROBOTS,
    };
  }

  try {
    const snapshot = await getRoomSnapshotBySlug(slug);
    if (!snapshot) {
      return {
        title: "Room Tidak Ditemukan",
        description: BRAND_CONFIG.shortDescription,
        robots: ROOM_ROBOTS,
      };
    }

    const totalSpend = snapshot.bills.reduce((sum, bill) => sum + bill.grandTotal, 0);
    const metaSummary =
      snapshot.bills.length > 0
        ? `${snapshot.bills.length} struk · ${snapshot.participants.length} orang · Total ${formatRupiah(totalSpend)}. Tap buat pilih pesananmu, pajak & service langsung kehitung.`
        : `${snapshot.participants.length} orang · ${BRAND_CONFIG.shortDescription}`;

    const ogTitle = `${snapshot.room.title} — ${BRAND_CONFIG.name}`;
    return {
      title: snapshot.room.title,
      description: metaSummary,
      robots: ROOM_ROBOTS,
      openGraph: {
        type: "website",
        locale: "id_ID",
        siteName: BRAND_CONFIG.name,
        title: ogTitle,
        description: metaSummary,
      },
      twitter: {
        card: "summary_large_image",
        title: ogTitle,
        description: metaSummary,
      },
    };
  } catch {
    return {
      title: BRAND_CONFIG.name,
      description: BRAND_CONFIG.shortDescription,
      robots: ROOM_ROBOTS,
    };
  }
}

export default async function RoomPage({ params }: RoomPageProps) {
  const { slug } = await params;
  if (!roomSlugSchema.safeParse(slug).success) {
    notFound();
  }
  const snapshot = await getRoomSnapshotBySlug(slug);

  if (!snapshot) {
    if (await wasShortRoomRemoved(slug)) return <RoomUnavailable removed />;
    notFound();
  }

  return <RoomShell snapshot={snapshot} />;
}
