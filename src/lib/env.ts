import { z } from "zod";
import { getPublicEnv, parsePublicEnv, publicEnvSchema, type PublicEnv } from "./env-public";

export { getPublicEnv, parsePublicEnv, publicEnvSchema, type PublicEnv };

const serverEnvSchema = publicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z
    .string()
    .trim()
    .min(1, "SUPABASE_SERVICE_ROLE_KEY wajib diisi di environment server."),
  GEMINI_API_KEY: z.string().trim().min(1).optional(),
  GEMINI_OCR_MODEL: z.string().trim().min(1).default("gemini-3.5-flash-lite"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedServerEnv: ServerEnv | null = null;

function formatEnvIssues(issues: z.ZodError["issues"]): string {
  return issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ");
}

/**
 * Memvalidasi raw object environment server (dipakai langsung oleh test).
 */
export function parseServerEnv(raw: Record<string, string | undefined>): ServerEnv {
  const parsed = serverEnvSchema.safeParse({
    NEXT_PUBLIC_APP_URL: raw.NEXT_PUBLIC_APP_URL || undefined,
    NEXT_PUBLIC_BRAND_NAME: raw.NEXT_PUBLIC_BRAND_NAME || undefined,
    NEXT_PUBLIC_SUPABASE_URL: raw.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: raw.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: raw.SUPABASE_SERVICE_ROLE_KEY,
    GEMINI_API_KEY: raw.GEMINI_API_KEY || undefined,
    GEMINI_OCR_MODEL: raw.GEMINI_OCR_MODEL || undefined,
  });

  if (!parsed.success) {
    throw new Error(
      `Konfigurasi environment server tidak valid: ${formatEnvIssues(parsed.error.issues)}`,
    );
  }
  return parsed.data;
}

/**
 * Membaca dan memvalidasi environment server secara lazy (hanya untuk server runtime).
 */
export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() tidak boleh dipanggil di browser.");
  }
  if (cachedServerEnv) {
    return cachedServerEnv;
  }
  cachedServerEnv = parseServerEnv(process.env);
  return cachedServerEnv;
}
