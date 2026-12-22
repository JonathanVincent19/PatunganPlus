import { randomBytes } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function localEnvironment() {
  const socket = join(homedir(), ".colima/patungan/docker.sock");
  const env = { ...process.env };
  if (existsSync(socket)) {
    delete env.DOCKER_CONTEXT;
    env.DOCKER_HOST = `unix://${socket}`;
  }
  const output = execFileSync("supabase", ["status", "-o", "env", "--agent", "no"], {
    env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
  });
  const status = Object.fromEntries(
    Array.from(output.matchAll(/^([A-Z_]+)="?([^"\r\n]+)"?$/gm), ([, name, value]) => [name, value]),
  );
  if (status.API_URL !== "http://127.0.0.1:54321" || !status.ANON_KEY || !status.SERVICE_ROLE_KEY) {
    throw new Error("Konfigurasi Supabase lokal tidak valid.");
  }
  return {
    ...env,
    NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
    GEMINI_API_KEY: env.LOCAL_GEMINI_API_KEY ?? "",
    FEEDBACK_ADMIN_EMAIL: env.LOCAL_FEEDBACK_ADMIN_EMAIL ?? "",
    FEEDBACK_ADMIN_USER_ID: env.LOCAL_FEEDBACK_ADMIN_USER_ID ?? "",
    FEEDBACK_RATE_SECRET: env.LOCAL_FEEDBACK_RATE_SECRET || randomBytes(32).toString("hex"),
    CRON_SECRET: env.LOCAL_CRON_SECRET ?? "",
    TELEGRAM_BOT_TOKEN: "",
    TELEGRAM_CHAT_ID: "",
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const env = localEnvironment();
    console.log("Development memakai Supabase lokal di 127.0.0.1:54321.");
    const child = spawn("next", ["dev", ...process.argv.slice(2)], { env, stdio: "inherit" });
    child.on("exit", code => { process.exitCode = code ?? 1; });
  } catch {
    console.error("Supabase lokal belum siap. Lihat docs/ROOM-RETENTION.md.");
    process.exitCode = 1;
  }
}
