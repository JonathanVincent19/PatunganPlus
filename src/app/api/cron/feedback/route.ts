import { timingSafeEqual } from "node:crypto";
import { attachments, cutoff, objectName } from "@/lib/feedback/attachment";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const expected = Buffer.from("Bearer " + secret);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  if (!secret || secret.length < 32 || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return new Response(null, { status: 401 });
  }
  try {
    const db = getSupabaseAdmin();
    const now = cutoff(0);
    const hour = cutoff(1 / 24);
    const day = cutoff(1);
    const images = cutoff(30);
    const reports = cutoff(180);
    const jobs = await Promise.all([
      db.from("feedback_limits").delete().lt("at_time", day),
      db.from("feedback_admin_sessions").delete().lt("expires_at", now),
      db.from("feedback_reports").delete().eq("attachment", "none").lt("created_at", reports),
    ]);
    if (jobs.some(job => job.error)) throw new Error();
    const { data, error } = await db.from("feedback_reports").select("id,attachment")
      .or(`and(attachment.eq.pending,created_at.lt.${hour}),and(attachment.eq.ready,created_at.lt.${images})`)
      .order("created_at").limit(200);
    if (error) throw new Error();
    if (data.length) {
      const removed = await attachments().remove(data.map(row => objectName(row.id)));
      if (removed.error) throw new Error();
      // Jika Storage gagal, baris tetap ada untuk dicoba lagi besok.
      const ids = data.map(row => row.id);
      const deleted = await db.from("feedback_reports").delete().in("id", ids)
        .or(`attachment.eq.pending,created_at.lt.${reports}`);
      if (deleted.error) throw new Error();
      const cleared = await db.from("feedback_reports").update({ attachment: "none" }).in("id", ids);
      if (cleared.error) throw new Error();
    }
    return Response.json({ ok: true, processed: data.length });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
