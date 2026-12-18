import { createClient } from "@supabase/supabase-js";
import { pathToFileURL } from "node:url";
import { localEnvironment } from "./local-supabase.mjs";

import { runCleanup } from "../supabase/functions/room-cleanup/worker.mjs";
export { runCleanup };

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
