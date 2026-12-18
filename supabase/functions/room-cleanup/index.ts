import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { timingSafeEqual } from "node:crypto";
import { runCleanup } from "./worker.mjs";

Deno.serve(async (request) => {
  const encoder = new TextEncoder();
  const expected = encoder.encode(Deno.env.get("ROOM_CLEANUP_SECRET") ?? "");
  const supplied = encoder.encode(request.headers.get("x-room-cleanup-secret") ?? "");
  if (request.method !== "POST" || !expected.length || expected.length !== supplied.length
      || !timingSafeEqual(expected, supplied)) {
    return new Response(null, { status: 401 });
  }

  try {
    const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const report = await runCleanup(client, { apply: true, emptyOnly: false });
    console.log(JSON.stringify(report));
    return Response.json(report, { status: report.failed ? 500 : 200 });
  } catch {
    return Response.json({ error: "Room cleanup failed" }, { status: 500 });
  }
});
