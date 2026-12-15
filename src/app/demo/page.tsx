import type { Metadata } from "next";
import { RoomShell } from "@/components/room/room-shell";
import { BRAND_CONFIG } from "@/config/brand";
import { DEMO_ROOM_SNAPSHOT } from "@/lib/demo/sample-room";

export const metadata: Metadata = {
  title: "Contoh Room Interaktif",
  description: `Coba langsung pengalaman split-bill dan expense mediator di ${BRAND_CONFIG.name} tanpa perlu membuat room.`,
  alternates: { canonical: "/demo" },
};

export default function DemoRoomPage() {
  return <RoomShell snapshot={DEMO_ROOM_SNAPSHOT} demoMode />;
}
