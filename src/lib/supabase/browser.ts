import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getPublicEnv } from "@/lib/env-public";

let browserClient: SupabaseClient | null = null;

/**
 * Supabase client browser khusus untuk berlangganan channel Realtime Broadcast.
 * Tidak digunakan untuk query tabel sensitif (seluruh tabel dikunci RLS deny-all).
 */
export function getSupabaseBrowser(): SupabaseClient {
  if (browserClient) {
    return browserClient;
  }

  const env = getPublicEnv();
  browserClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return browserClient;
}
