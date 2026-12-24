/**
 * Remembers which page to open after logging in with another site, while the
 * person is away there. A cookie, so the return address can stay an exact match
 * in Supabase's list. The value is checked with safeAppPath when it is read.
 */
export const loginReturnCookie = "login-return";
export const loginReturnPath = "/auth/callback";

export function rememberLoginReturn(path: string) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${loginReturnCookie}=${encodeURIComponent(path)}; Path=${loginReturnPath}; Max-Age=600; SameSite=Lax${secure}`;
}
