/**
 * Pages are prerendered (Cache Components), so a per-request CSP nonce cannot be
 * injected and inline scripts must be allowed. If you need a strict CSP, see
 * "Content Security Policy" in the README.
 */
export function securityHeaders(isDev: boolean, supabaseUrl?: string) {
  const supabase = supabaseUrl ? ` ${new URL(supabaseUrl).origin}` : "";
  const csp = [
    "default-src 'self'",
    // React uses eval in development only.
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self'${supabase}${isDev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  return [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=()",
    },
    // Browsers ignore this over plain HTTP, so it is safe for local use.
    { key: "Strict-Transport-Security", value: "max-age=31536000" },
  ];
}
