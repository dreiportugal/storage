import { getSupabaseConfig } from "@/lib/env";

import { createBrowserStore } from "./browser-store";
import type { DataStore } from "./store";
import { getSupabase } from "./supabase-client";
import { createSupabaseStore } from "./supabase-store";

let store: DataStore | undefined;

/** The database for this edition of the app. Call it in the browser only. */
export function getStore(): DataStore {
  store ??= getSupabaseConfig()
    ? createSupabaseStore(getSupabase())
    : createBrowserStore(window.localStorage);
  return store;
}
