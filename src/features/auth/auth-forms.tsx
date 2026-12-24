"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSupabase } from "@/data/supabase-client";
import { getPublicEnv } from "@/lib/env";
import { openFresh } from "@/lib/open-fresh";
import { safeAppPath } from "@/lib/safe-path";

import { GoogleLogin, openGoogleLogin } from "./google-login";

const minPassword = 8;
const hasGoogle = getPublicEnv().NEXT_PUBLIC_GOOGLE_LOGIN === "true";
const linkStyle =
  "rounded-sm font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring";

type Failure = { code?: string; message: string; status?: number };

function explain(error: Failure) {
  switch (error.code) {
    case "invalid_credentials":
      return "That email and password don't match. Check both and try again.";
    case "email_not_confirmed":
      return "Confirm your email first. Open the link we sent you.";
    case "weak_password":
      return "Choose a stronger password: longer, or with more variety.";
    case "same_password":
      return "Choose a password you haven't used here before.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many attempts. Wait a few minutes, then try again.";
    case "reauthentication_needed":
      return "For your safety, log out first. Then choose Forgot your password? on the login page.";
    case "session_not_found":
      return "This link has expired. Ask for a new one.";
    default:
      return "That didn't work. Check your connection and try again.";
  }
}

/** Runs one request at a time and keeps the message to show, if any. */
function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function submit(send: () => Promise<{ error: Failure | null }>) {
    setBusy(true);
    setProblem(null);
    try {
      const { error } = await send();
      if (error) setProblem(explain(error));
      return !error;
    } catch {
      setProblem(explain({ message: "" }));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, problem, submit };
}

function AuthForm({
  title,
  description,
  problem,
  busy,
  action,
  onSubmit,
  children,
  footer,
}: {
  title: string;
  description?: string;
  problem: string | null;
  busy: boolean;
  action: string;
  onSubmit: (data: FormData) => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <form
      // Credentials must never end up in the address bar if scripts fail.
      method="post"
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(new FormData(event.currentTarget));
      }}
    >
      <div className="grid gap-1.5 text-center">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && (
          <p className="text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {children}
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {problem}
      </p>
      <Button type="submit" disabled={busy}>
        {action}
      </Button>
      {footer && (
        <div className="text-center text-sm text-muted-foreground">
          {footer}
        </div>
      )}
    </form>
  );
}

function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & React.ComponentProps<"input">) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        required
        aria-describedby={hint && `${id}-hint`}
        {...input}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

const EmailField = () => (
  <Field label="Email" name="email" type="email" autoComplete="email" />
);
const NewPasswordField = ({ label }: { label: string }) => (
  <Field
    label={label}
    name="password"
    type="password"
    autoComplete="new-password"
    minLength={minPassword}
    hint={`At least ${minPassword} characters.`}
  />
);

const text = (data: FormData, name: string) => String(data.get(name) ?? "");
const callback = (query = "") =>
  `${window.location.origin}/auth/callback${query}`;

function Sent({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="status" className="grid gap-2 text-center">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <p className="text-sm text-muted-foreground">{children}</p>
      <p className="mt-2 text-sm">
        <Link href="/login" className={linkStyle}>
          Back to log in
        </Link>
      </p>
    </div>
  );
}

/** Why /auth/callback sent the person back here. */
const returnProblems: Record<string, string | undefined> = {
  link: "That link has expired or was opened in a different browser. Log in, or ask for a new link.",
  google: "You weren't logged in with Google. Try again, or use your email.",
};

export function LoginForm() {
  const params = useSearchParams();
  const { busy, problem, submit } = useSubmit();
  const returnProblem = returnProblems[params.get("problem") ?? ""] ?? null;

  return (
    <AuthForm
      title="Log in"
      action="Log in"
      busy={busy}
      problem={problem ?? returnProblem}
      onSubmit={async (data) => {
        const done = await submit(() =>
          getSupabase().auth.signInWithPassword({
            email: text(data, "email"),
            password: text(data, "password"),
          }),
        );
        if (done) openFresh(safeAppPath(params.get("next")));
      }}
      footer={
        <>
          New here?{" "}
          <Link href="/signup" className={linkStyle}>
            Create an account
          </Link>
        </>
      }
    >
      {hasGoogle && (
        <GoogleLogin
          busy={busy}
          onClick={() =>
            void submit(() => openGoogleLogin(safeAppPath(params.get("next"))))
          }
        />
      )}
      <EmailField />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
      />
      <Link
        href="/forgot-password"
        className={`${linkStyle} justify-self-start text-sm`}
      >
        Forgot your password?
      </Link>
    </AuthForm>
  );
}

export function SignupForm() {
  const { busy, problem, submit } = useSubmit();
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <Sent title="Check your email">
        If that address can be used for a new account, a confirmation link is on
        its way. Open it in this browser.
      </Sent>
    );
  }
  return (
    <AuthForm
      title="Create an account"
      action="Create account"
      busy={busy}
      problem={problem}
      onSubmit={async (data) => {
        let signedIn = false;
        const done = await submit(async () => {
          const result = await getSupabase().auth.signUp({
            email: text(data, "email"),
            password: text(data, "password"),
            options: { emailRedirectTo: callback() },
          });
          signedIn = Boolean(result.data.session);
          return result;
        });
        if (!done) return;
        if (signedIn) openFresh("/app");
        else setSent(true);
      }}
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className={linkStyle}>
            Log in
          </Link>
        </>
      }
    >
      {hasGoogle && (
        <GoogleLogin
          busy={busy}
          onClick={() => void submit(() => openGoogleLogin("/app"))}
        />
      )}
      <EmailField />
      <NewPasswordField label="Password" />
    </AuthForm>
  );
}

export function ForgotPasswordForm() {
  const { busy, problem, submit } = useSubmit();
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <Sent title="Check your email">
        If that address has an account, a reset link is on its way. Open it in
        this browser.
      </Sent>
    );
  }
  return (
    <AuthForm
      title="Reset your password"
      description="We'll email you a link to choose a new one."
      action="Send reset link"
      busy={busy}
      problem={problem}
      onSubmit={async (data) => {
        const done = await submit(() =>
          getSupabase().auth.resetPasswordForEmail(text(data, "email"), {
            redirectTo: callback("?flow=recovery"),
          }),
        );
        if (done) setSent(true);
      }}
      footer={
        <Link href="/login" className={linkStyle}>
          Back to log in
        </Link>
      }
    >
      <EmailField />
    </AuthForm>
  );
}

export function ResetPasswordForm() {
  const { busy, problem, submit } = useSubmit();
  return (
    <AuthForm
      title="Choose a new password"
      action="Save password"
      busy={busy}
      problem={problem}
      onSubmit={async (data) => {
        const done = await submit(() =>
          getSupabase().auth.updateUser({ password: text(data, "password") }),
        );
        if (done) openFresh("/app");
      }}
    >
      <NewPasswordField label="New password" />
    </AuthForm>
  );
}
