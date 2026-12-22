"use server";

import type { ActionResult } from "@/actions/types";
import { attachments, cutoff, objectName } from "@/lib/feedback/attachment";
import { hasSession, sameOrigin } from "@/lib/feedback/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { FeedbackDetail, FeedbackRow } from "@/lib/supabase/types";
import { editSchema, idSchema, listSchema, PAGE_SIZE, type ReportEdit, type ReportFilter } from "@/lib/validators/feedback";

async function authorized<T>(run: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    if (!await sameOrigin() || !await hasSession()) {
      return { ok: false, code: "LOGIN", error: "Silakan masuk lagi." };
    }
    return { ok: true, data: await run() };
  } catch {
    return { ok: false, error: "Laporan tidak tersedia atau sudah berubah. Muat ulang." };
  }
}

const fields = "id,created_at,kind,topic,message,attachment,status,priority";
const visible = () => getSupabaseAdmin().from("feedback_reports")
  .select(fields, { count: "exact" }).neq("attachment", "pending").gt("created_at", cutoff(180));

export async function listReports(filter: ReportFilter) {
  return authorized(async () => {
    const { page, kind, topic, status } = listSchema.parse(filter);
    let query = visible();
    if (kind) query = query.eq("kind", kind);
    if (topic) query = query.eq("topic", topic);
    if (status) query = query.eq("status", status);
    const first = page * PAGE_SIZE;
    const [rows, fresh] = await Promise.all([
      query.order("created_at", { ascending: false }).order("id").range(first, first + PAGE_SIZE - 1)
        .returns<FeedbackRow[]>(),
      getSupabaseAdmin().from("feedback_reports").select("id", { count: "exact", head: true })
        .neq("attachment", "pending").gt("created_at", cutoff(180)).eq("status", "new"),
    ]);
    if (rows.error || fresh.error) throw new Error();
    return { rows: rows.data, total: rows.count ?? 0, fresh: fresh.count ?? 0 };
  });
}

export async function getReport(id: string) {
  return authorized(async () => {
    const { data, error } = await getSupabaseAdmin().from("feedback_reports")
      .select(fields + ",email,context,error_code,device,app_version,note,revision")
      .eq("id", idSchema.parse(id)).neq("attachment", "pending")
      .gt("created_at", cutoff(180)).single<FeedbackDetail>();
    if (error) throw new Error();
    return data;
  });
}

export async function updateReport(input: ReportEdit) {
  return authorized(async () => {
    const { id, revision, ...patch } = editSchema.parse(input);
    const { error } = await getSupabaseAdmin().from("feedback_reports")
      .update({ ...patch, revision: revision + 1 }).eq("id", id).eq("revision", revision)
      .neq("attachment", "pending").gt("created_at", cutoff(180)).select("id").single();
    if (error) throw new Error();
    return null;
  });
}

export async function deleteSpam(id: string) {
  return authorized(async () => {
    const db = getSupabaseAdmin();
    const { data, error } = await db.from("feedback_reports").select("attachment")
      .eq("id", idSchema.parse(id)).neq("attachment", "pending").single();
    if (error) throw new Error();
    if (data.attachment === "ready") {
      const result = await attachments().remove([objectName(id)]);
      if (result.error) throw new Error();
    }
    const removed = await db.from("feedback_reports").delete().eq("id", id);
    if (removed.error) throw new Error();
    return null;
  });
}
