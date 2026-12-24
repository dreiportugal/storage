import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import { getSupabaseConfig } from "@/lib/env";
import { loginReturnCookie, loginReturnPath } from "@/lib/login-return";
import { safeAppPath } from "@/lib/safe-path";

/** Where links in emails land, and where Google sends people back to. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const flow = request.nextUrl.searchParams.get("flow");
  const isGoogle = flow === "google";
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
      const returnTo = isGoogle ? store.get(loginReturnCookie)?.value : null;
      store.delete({ name: loginReturnCookie, path: loginReturnPath });
      return NextResponse.redirect(
        new URL(
          flow === "recovery" ? "/reset-password" : safeAppPath(returnTo),
          request.url,
        ),
      );
    }
  }
  return NextResponse.redirect(
    new URL(`/login?problem=${isGoogle ? "google" : "link"}`, request.url),
  );
}
