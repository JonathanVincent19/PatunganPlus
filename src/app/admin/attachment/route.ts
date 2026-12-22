import { hasSession } from "@/lib/feedback/session";
import { attachments, cutoff, objectName } from "@/lib/feedback/attachment";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { idSchema } from "@/lib/validators/feedback";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const missing = () => new Response(null, { status: 404 });
  try {
    const id = idSchema.safeParse(new URL(request.url).searchParams.get("id"));
    if (!id.success || !await hasSession()) return missing();
    const { data, error } = await getSupabaseAdmin().from("feedback_reports")
      .select("id").eq("id", id.data).eq("attachment", "ready").gt("created_at", cutoff(30)).single();
    if (error || !data) return missing();
    const file = await attachments().download(objectName(id.data));
    if (file.error) return missing();
    return new Response(file.data, { headers: {
      "Content-Type": "image/jpeg", "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; sandbox", "Cross-Origin-Resource-Policy": "same-origin",
    } });
  } catch {
    return missing();
  }
}
