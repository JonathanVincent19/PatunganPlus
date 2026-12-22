import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { pairTelegram } from "./telegram-local.mjs";

// Proyek Docker terpisah. Jangan memuat .env atau mengubah volume patungan-local.
process.chdir(fileURLToPath(new URL("..", import.meta.url)));
// Colima hanya berbagi direktori home, template di /var/folders bisa terbaca sebagai folder kosong.
const workdir = join(process.cwd(), "node_modules/.cache/patungan-feedback-local");
const dir = join(workdir, "supabase");
const env = { ...process.env };
const socket = join(homedir(), ".colima/patungan/docker.sock");
const stopping = process.argv.includes("--stop");
if (!stopping && !existsSync(socket) && existsSync(join(homedir(), ".colima/patungan/colima.yaml"))) {
  console.log("Menyalakan Colima profil patungan…");
  execFileSync("colima", ["start", "patungan", "--activate=false", "--memory", "4",
    "--disk", "24", "--cpu", "2", "--runtime", "docker"], { stdio: "inherit" });
}
if (existsSync(socket)) {
  delete env.DOCKER_CONTEXT;
  env.DOCKER_HOST = "unix://" + socket;
}
mkdirSync(dir, { recursive: true });
const config = readFileSync("supabase/config.toml", "utf8")
  .replace('project_id = "patungan-local"', 'project_id = "patungan-feedback-local"')
  .replace("port = 54321", "port = 55421")
  .replace("port = 54322", "port = 55422")
  .replace("[local_smtp]\nenabled = false", "[local_smtp]\nenabled = true\nport = 55424");
if (!config.startsWith('project_id = "patungan-feedback-local"') || !config.includes("port = 55424")) {
  throw new Error("Konfigurasi Supabase berubah. Periksa pengaturan uji lokal.");
}
writeFileSync(join(dir, "config.toml"), config + `
[auth]
site_url = "http://127.0.0.1:3168"
enable_signup = false

[auth.email]
otp_expiry = 600
otp_length = 8

[auth.email.template.magic_link]
subject = "Kode masuk Patungan+ lokal"
content_path = "./supabase/otp.html"
`);
writeFileSync(join(dir, "otp.html"), "<p>Kode masuk Patungan+ lokal</p><strong>{{ .Token }}</strong>");
cpSync("supabase/migrations", join(dir, "migrations"), { recursive: true });

function cli(args) {
  return execFileSync("supabase", [...args, "--agent", "no"], {
    cwd: workdir, env, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"],
  });
}

async function start() {
  console.log("Menyiapkan Supabase khusus tes masukan…");
  const network = "patungan-feedback-loopback";
  const option = "com.docker.network.bridge.host_binding_ipv4";
  const docker = args => execFileSync("docker", args, {
    env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  const networks = docker(["network", "ls", "--format", "{{.Name}}"]).split("\n");
  if (!networks.includes(network)) {
    docker(["network", "create", "--driver", "bridge", "--opt", option + "=127.0.0.1", network]);
  }
  if (docker(["network", "inspect", network, "--format", `{{index .Options "${option}"}}`]) !== "127.0.0.1") {
    throw new Error();
  }
  cli(["start", "--network-id", network, "-x", "studio,postgres-meta,imgproxy,edge-runtime,vector,logflare,supavisor"]);
  const output = cli(["status", "-o", "env"]);
  const status = Object.fromEntries(Array.from(output.matchAll(/^([A-Z_]+)="?([^"\r\n]+)"?$/gm),
    ([, name, value]) => [name, value]));
  if (status.API_URL !== "http://127.0.0.1:55421" || !status.ANON_KEY || !status.SERVICE_ROLE_KEY) {
    throw new Error();
  }
  const db = createClient(status.API_URL, status.SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const email = "admin@example.com";
  const { data, error } = await db.auth.admin.listUsers();
  if (error) throw new Error();
  const user = data.users.find(row => row.email === email) ??
    (await db.auth.admin.createUser({ email, email_confirm: true })).data.user;
  if (!user?.email_confirmed_at) throw new Error();
  const check = await db.from("feedback_reports").select("id").limit(1);
  if (check.error) throw new Error();

  console.log("Email admin uji", email, "· Kotak OTP http://127.0.0.1:55424");
  if (process.argv.includes("--setup")) return;
  const bot = process.argv.includes("--telegram") ? await pairTelegram() : null;
  console.log("Tes masukan http://127.0.0.1:3168 · Dashboard http://127.0.0.1:3168/admin");
  console.log(bot ? "Telegram uji aktif. Gunakan data fiktif." : "Telegram nonaktif.");
  const child = spawn("next", ["dev", "-H", "127.0.0.1", "-p", "3168"], {
    stdio: "inherit",
    env: {
      ...env, NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3168",
      NEXT_PUBLIC_SUPABASE_URL: status.API_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
      FEEDBACK_ADMIN_EMAIL: email, FEEDBACK_ADMIN_USER_ID: user.id,
      FEEDBACK_RATE_SECRET: randomBytes(32).toString("hex"),
      TELEGRAM_BOT_TOKEN: bot?.token ?? "", TELEGRAM_CHAT_ID: bot?.chat ?? "",
      FEEDBACK_LOCAL_TELEGRAM: bot ? "1" : "", CRON_SECRET: "", GEMINI_API_KEY: "",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  });
  child.on("exit", code => { process.exitCode = code ?? 1; });
}

try {
  if (stopping) cli(["stop"]);
  else await start();
} catch {
  console.error("Tes belum berjalan. Periksa Docker/Colima, Supabase CLI, port lokal dan konfigurasi bot.");
  process.exitCode = 1;
}
