import { AdminPanel } from "@/components/feedback/admin-panel";
import { sessionExpiry } from "@/lib/feedback/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kotak masukan", robots: { index: false, follow: false } };

export default async function AdminPage() {
  const expiry = await sessionExpiry().catch(() => 0);
  return <AdminPanel remainingMs={Math.max(0, (expiry || 0) - Date.now())} />;
}
