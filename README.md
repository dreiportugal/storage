# Storage

Keep track of anything, in tables you design yourself. Built with [Next.js](https://nextjs.org) (App Router), TypeScript, Tailwind CSS, shadcn/ui and Supabase.

## Getting started

Requires Node.js 24.15+ and pnpm (`corepack enable`).

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Open <http://localhost:3000>. With no Supabase project set up, there is no login, and tables and uploaded files stay in the browser.

## Connecting Supabase

1. Create a project at [supabase.com](https://supabase.com) and save its database password somewhere safe.
2. Copy the project URL and the **publishable** key into `.env.local`. Never use the secret key: these values are visible to everyone.
3. Log in to the Supabase tool and choose the project. Run these in your own terminal, because they ask questions.

   ```bash
   pnpm supabase login
   pnpm supabase link
   ```

4. Create the tables and access rules, then apply the login settings in `supabase/config.jsonc`. Both show what will change and ask first.

   ```bash
   pnpm supabase db push --remote
   pnpm supabase config push
   ```

5. Check the result, then restart `pnpm dev` and create an account.

   ```bash
   pnpm supabase:check
   ```

The check uses the public key only. It confirms that every table exists and that people who aren't logged in can't read any of them.

For a live site, put its address in `supabase/config.jsonc` in place of `http://localhost:3000`, set `NEXT_PUBLIC_SITE_URL`, and use a separate Supabase project from the one you develop with. Supabase's built-in email only sends a few messages an hour, so set up your own SMTP server first.

The migrations also create a private `files` storage bucket for uploads. Row-level security, in the migrations whose names end in `access` or `access_rules`, decides who can read or change data and files. `supabase/tests/` checks those rules against an in-process PostgreSQL as part of `pnpm test`.

### Logging in with Google

This covers Gmail and Google Workspace accounts. Set up Supabase first.

1. In Supabase, open Authentication > Providers > Google and copy the callback URL shown there.
2. In [Google Auth Platform > Clients](https://console.cloud.google.com/auth/clients), create an OAuth client ID of type "Web application". Add `http://localhost:3000` (and your live address) as an authorized JavaScript origin, and the copied URL as an authorized redirect URI.
3. Back in Supabase, turn Google on and paste the client ID and client secret. The secret belongs only there, never in this project's files.
4. Run `pnpm supabase config push` again, so that Supabase accepts the return address.
5. Set `NEXT_PUBLIC_GOOGLE_LOGIN=true` in `.env.local`, restart `pnpm dev`, and run `pnpm supabase:check`.

Google's screen names the `supabase.co` address of your project until you set up a custom domain there.

## Alerts and reminders

Alert rules and reminders are checked by the app while it is open: when it loads, after changes, and every minute. Anything that came due while it was closed appears in the inbox the next time it is opened. Nothing is sent by email or push.

## Scripts

| Command              | What it does                                            |
| -------------------- | ------------------------------------------------------- |
| `pnpm dev`           | Development server                                      |
| `pnpm build`         | Production build                                        |
| `pnpm start`         | Serve the production build                              |
| `pnpm check`         | Lint, types, formatting and unit tests, in parallel     |
| `pnpm format`        | Format all files                                        |
| `pnpm test:watch`    | Unit tests in watch mode                                |
| `pnpm test:coverage` | Unit tests with coverage                                |
| `pnpm test:e2e`      | Playwright tests against the build (`pnpm build` first) |

Before the first e2e run: `pnpm exec playwright install chromium`.

A pre-commit hook lints and formats staged files.

## Structure

```
src/app/                 Routes, layouts, error pages, robots.txt, sitemap
src/core/                Data model, values, queries, formulas and button actions, free of framework code
src/data/                Database connections behind one interface (`store.ts`)
src/features/            Screens: workspace, tables, column types, views, files, import, search, alerts, login
supabase/                Database migrations and their tests
src/app/api/health/      Liveness probe
src/components/          Shared components
src/lib/                 Environment, logging, security headers, site details
src/instrumentation.ts   Startup validation and server error reporting
e2e/                     Playwright tests
```

Unit tests sit next to the code they cover as `*.test.ts(x)`.

## Environment variables

| Variable                               | Read at | Default                 |
| -------------------------------------- | ------- | ----------------------- |
| `NEXT_PUBLIC_SITE_URL`                 | Build   | `http://localhost:3000` |
| `NEXT_PUBLIC_SUPABASE_URL`             | Build   | unset                   |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Build   | unset                   |
| `NEXT_PUBLIC_GOOGLE_LOGIN`             | Build   | unset                   |
| `LOG_LEVEL`                            | Runtime | `info`                  |
| `DEPLOYMENT_VERSION`                   | Build   | unset                   |

Add application variables to the schemas in `src/lib/env.ts`; invalid values stop the build or the server's startup. Set `DEPLOYMENT_VERSION` (for example, to the commit SHA) to protect clients from version skew during rolling deployments.

## Deployment

```bash
docker build --build-arg NEXT_PUBLIC_SITE_URL=https://example.com -t storage .
docker run -p 3000:3000 storage
```

The image runs as a non-root user and has a health check on `/api/health`. Put a reverse proxy or load balancer in front of it for TLS and rate limiting.

When running several instances, build once and deploy the same image everywhere. The cache is per instance; see the [self-hosting guide](https://nextjs.org/docs/app/guides/self-hosting) for sharing it.

## Content Security Policy

Headers are set in `src/lib/security-headers.ts`. Add any third-party origins there.

The policy allows inline scripts because pages are prerendered, which rules out per-request nonces. If the app handles sensitive data, consider a [nonce-based policy](https://nextjs.org/docs/app/guides/content-security-policy); it requires rendering every page dynamically.
