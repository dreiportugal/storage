/** Limits a "return to" value to pages inside the app, never another site. */
export function safeAppPath(value: string | null | undefined): string {
  if (!value) return "/app";
  try {
    const url = new URL(value, "http://app.invalid");
    const isApp = url.pathname === "/app" || url.pathname.startsWith("/app/");
    return url.origin === "http://app.invalid" && isApp
      ? url.pathname + url.search
      : "/app";
  } catch {
    return "/app";
  }
}
