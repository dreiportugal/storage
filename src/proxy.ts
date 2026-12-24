import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { getSupabaseConfig } from "@/lib/env";
import { safeAppPath } from "@/lib/safe-path";

/**
 * Keeps the session fresh and sends people to the right page. This is only a
 * convenience: the database decides who can read or change data.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;
  const isApp = pathname === "/app" || pathname.startsWith("/app/");

  const config = getSupabaseConfig();
  if (!config) {
    // Without accounts there is nothing to log in to.
    return isApp
      ? NextResponse.next()
      : NextResponse.redirect(new URL("/app", request.url));
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies, headers) {
        for (const { name, value } of cookies) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookies) {
          response.cookies.set(name, value, options);
        }
        for (const [key, value] of Object.entries(headers)) {
          response.headers.set(key, value);
        }
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const isSignedIn = Boolean(data?.claims);

  let destination: URL | null = null;
  if (isApp && !isSignedIn) {
    destination = new URL("/login", request.url);
    destination.searchParams.set("next", pathname + search);
  } else if (isSignedIn && (pathname === "/login" || pathname === "/signup")) {
    destination = new URL(safeAppPath(searchParams.get("next")), request.url);
  }
  if (!destination) return response;

  const redirect = NextResponse.redirect(destination);
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  redirect.headers.set("Cache-Control", "private, no-store");
  return redirect;
}

export const config = {
  matcher: [
    "/app/:path*",
    "/login",
    "/signup",
    "/forgot-password",
    "/reset-password",
  ],
};
