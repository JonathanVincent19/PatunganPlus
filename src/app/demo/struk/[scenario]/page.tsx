import { notFound } from "next/navigation";
import { RoomShell } from "@/components/room/room-shell";
import { billEditDemo } from "@/lib/demo/bill-edit-room";

export const metadata = {
  title: "Contoh pemisahan dan edit struk",
  robots: { index: false, follow: false },
};

export default async function DemoBillEditPage({ params }: { params: Promise<{ scenario: string }> }) {
  const { scenario } = await params;
  if (scenario !== "sebelum-lunas" && scenario !== "setelah-lunas") notFound();

  return <RoomShell snapshot={billEditDemo(scenario === "setelah-lunas")} demoMode billEditDemoMode />;
}
