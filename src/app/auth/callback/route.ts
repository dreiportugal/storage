import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import { getSupabaseConfig } from "@/lib/env";
import { safeAppPath } from "@/lib/safe-path";

/** Where links in confirmation and password emails land. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const isRecovery = request.nextUrl.searchParams.get("flow") === "recovery";
  const config = getSupabaseConfig();

  if (config && code) {
    const store = await cookies();
    const supabase = createServerClient(config.url, config.key, {
      cookies: {
        getAll: () => store.getAll(),
        setAll(items) {
          for (const { name, value, options } of items) {
            store.set(name, value, options);
          }
        },
      },
    });
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(
        new URL(
          isRecovery ? "/reset-password" : safeAppPath(null),
          request.url,
        ),
      );
    }
  }
  return NextResponse.redirect(new URL("/login?problem=link", request.url));
}
