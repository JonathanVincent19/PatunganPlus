import { createClient } from "@supabase/supabase-js";
import { pathToFileURL } from "node:url";
import { localEnvironment } from "./local-supabase.mjs";

const batchSize = 10;
const pageSize = 100;

async function readFolder(storage, id) {
  const files = [];
  for (;;) {
    const { data, error } = await storage.list(id, {
      limit: pageSize, offset: files.length, sortBy: { column: "name", order: "asc" },
    });
    if (error || !data) throw new Error("list");
    for (const file of data) {
      if (!file.id || !file.name || /[/\\]/.test(file.name) || /^\.{1,2}$/.test(file.name)) {
        throw new Error("unexpected-object");
      }
      files.push(file);
    }
    if (data.length < pageSize) return files;
  }
}

// Proses satu batch per pemanggilan. Penanda di rooms tetap ada setelah kegagalan.
export async function runCleanup(client, { apply = false, emptyOnly = true } = {}) {
  if (apply) {
    const prune = await client.rpc("prune_room_removal_notices");
    if (prune.error) throw new Error("prune-notices");
  }
  const now = new Date().toISOString();
  let query = client.from("rooms")
    .select("id, ever_had_bill, cleanup_started_at", { count: "exact" })
    .lte("expires_at", now)
    .or(`upload_hold_until.is.null,upload_hold_until.lte.${now}`);
  if (emptyOnly) query = query.eq("ever_had_bill", false);
  const { data, error, count } = await query.order("expires_at").order("id").limit(batchSize);
  if (error || !data) throw new Error("candidates");

  const storage = client.storage.from("receipts");
  const report = {
    mode: apply ? "apply" : "dry-run", emptyOnly, candidates: count, batch: data.length,
    withBillHistory: 0, retries: 0, files: 0, bytes: 0, skipped: 0, deleted: 0, failed: 0,
  };
  for (const room of data) {
    if (room.ever_had_bill) report.withBillHistory++;
    if (room.cleanup_started_at) report.retries++;
    try {
      if (apply) {
        const claim = await client.rpc("begin_room_cleanup", {
          p_room_id: room.id, p_empty_only: emptyOnly,
        });
        if (claim.error) throw new Error("claim");
        if (claim.data !== true) {
          report.skipped++;
          continue;
        }
      }
      const files = await readFolder(storage, room.id);
      report.files += files.length;
      for (const file of files) report.bytes += Number(file.metadata?.size ?? 0);
      if (!apply) continue;

      for (let i = 0; i < files.length; i += pageSize) {
        const paths = files.slice(i, i + pageSize).map(file => `${room.id}/${file.name}`);
        const result = await storage.remove(paths);
        if (result.error) throw new Error("remove");
      }
      if ((await readFolder(storage, room.id)).length) throw new Error("verify");
      const result = await client.rpc("finish_room_cleanup", { p_room_id: room.id });
      if (result.error) throw new Error("finalize");
      if (result.data === true) report.deleted++;
      else report.skipped++;
    } catch {
      report.failed++;
    }
  }
  return report;
}

async function main() {
  const args = process.argv.slice(2);
  const local = args.includes("--local") ? localEnvironment() : null;
  const url = local ? local.NEXT_PUBLIC_SUPABASE_URL : process.env.RETENTION_SUPABASE_URL;
  const key = local ? local.SUPABASE_SERVICE_ROLE_KEY : process.env.RETENTION_SERVICE_ROLE_KEY;
  if (!url || !key || args.some(arg => !["--local", "--apply", "--include-bills"].includes(arg))) {
    throw new Error("configuration");
  }
  const target = new URL(url);
  const apply = args.includes("--apply");
  if (apply && !local && process.env.RETENTION_ALLOW_DELETE_ORIGIN !== target.origin) {
    throw new Error("target");
  }
  const client = createClient(target.origin, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const report = await runCleanup(client, { apply, emptyOnly: !args.includes("--include-bills") });
  console.log(JSON.stringify(report));
  if (report.failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.error("Cleanup gagal. Periksa konfigurasi, target, dan koneksi database.");
    process.exitCode = 1;
  });
}
