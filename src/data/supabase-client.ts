import { createBrowserClient } from "@supabase/ssr";

import { getSupabaseConfig } from "@/lib/env";

/** The signed-in person's connection. Browser only; returns one shared client. */
export function getSupabase() {
  const config = getSupabaseConfig();
  if (!config) throw new Error("Supabase is not configured");
  return createBrowserClient(config.url, config.key);
}
