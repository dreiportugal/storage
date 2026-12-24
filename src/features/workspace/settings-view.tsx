"use client";

import { useTheme } from "next-themes";
import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { LogoutIcon, MonitorIcon, MoonIcon, SunIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { limits } from "@/core/types";
import { getSupabase } from "@/data/supabase-client";
import { useDeviceAlerts } from "@/features/alerts/device-alerts";
import { openFresh } from "@/lib/open-fresh";

import { useWorkspace } from "./workspace-provider";

const themes = [
  { value: "system", label: "Match device", Icon: MonitorIcon },
  { value: "light", label: "Light", Icon: SunIcon },
  { value: "dark", label: "Dark", Icon: MoonIcon },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-t py-8 md:grid-cols-[12rem_1fr]">
      <h2 className="font-medium">{title}</h2>
      <div className="max-w-md">{children}</div>
    </section>
  );
}

export function SettingsView() {
  const { workspace, renameWorkspace, store } = useWorkspace();
  const { theme, setTheme } = useTheme();
  const deviceAlerts = useDeviceAlerts();
  const id = useId();
  const [name, setName] = useState(workspace.name);
  const [busy, setBusy] = useState(false);
  const changed = name.trim() !== "" && name.trim() !== workspace.name;

  return (
    <div className="w-full max-w-4xl p-6 md:p-10">
      <h1 className="mb-8 text-2xl font-semibold tracking-tight">Settings</h1>

      <Section title="Workspace">
        <form
          className="grid gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!changed) return;
            setBusy(true);
            if (await renameWorkspace(name.trim())) {
              toast.success("Workspace name saved");
            }
            setBusy(false);
          }}
        >
          <Label htmlFor={id}>Name</Label>
          <div className="flex gap-2">
            <Input
              id={id}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={limits.name}
              required
            />
            <Button type="submit" disabled={!changed || busy}>
              Save
            </Button>
          </div>
        </form>
      </Section>

      <Section title="Appearance">
        <fieldset>
          <legend className="sr-only">Theme</legend>
          <div className="grid grid-cols-3 gap-2">
            {themes.map(({ value, label, Icon }) => (
              <label key={value} className="relative cursor-pointer">
                <input
                  type="radio"
                  name={`${id}-theme`}
                  value={value}
                  checked={theme === value}
                  onChange={() => setTheme(value)}
                  className="peer sr-only"
                />
                <span className="flex flex-col items-center gap-2 rounded-md border p-3 text-center text-sm peer-checked:border-primary peer-checked:text-primary peer-checked:ring-1 peer-checked:ring-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
                  <Icon className="size-5" />
                  {label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </Section>

      <Section title="Alerts">
        <div className="flex items-start justify-between gap-6">
          <div className="grid gap-1">
            <Label htmlFor={`${id}-alerts`}>Show alerts on this device</Label>
            <p
              id={`${id}-alerts-hint`}
              className="text-sm text-muted-foreground"
            >
              {!deviceAlerts.supported
                ? "This browser can't show them."
                : deviceAlerts.blocked
                  ? "This browser blocks them. Allow notifications for this site in the browser's settings first."
                  : "For when Storage is open in another tab or window. While it's closed, alerts wait in your inbox."}
            </p>
          </div>
          <Switch
            id={`${id}-alerts`}
            aria-describedby={`${id}-alerts-hint`}
            disabled={!deviceAlerts.supported || deviceAlerts.blocked}
            checked={deviceAlerts.enabled}
            onCheckedChange={deviceAlerts.setEnabled}
          />
        </div>
      </Section>

      <Section title="Your data">
        {store.kind === "browser" ? (
          <p className="text-sm">
            Saved in this browser only. It isn&apos;t backed up, other devices
            can&apos;t see it, and clearing the browser&apos;s data erases it.
          </p>
        ) : (
          <div className="grid justify-items-start gap-4">
            <p className="text-sm">
              Saved to your account, so you can log in from any device.
            </p>
            <Button
              variant="outline"
              onClick={async () => {
                // "local" keeps the person's other devices logged in.
                const { error } = await getSupabase().auth.signOut({
                  scope: "local",
                });
                if (error) toast.error("Couldn't log out. Try again.");
                else openFresh("/login");
              }}
            >
              <LogoutIcon />
              Log out
            </Button>
          </div>
        )}
      </Section>

      <p className="border-t pt-6 text-xs text-muted-foreground">
        Icons:{" "}
        <a
          href="https://www.figma.com/community/file/1166831539721848736"
          className="underline underline-offset-2"
          rel="noreferrer"
          target="_blank"
        >
          Solar by 480 Design
        </a>
        , used under{" "}
        <a
          href="https://creativecommons.org/licenses/by/4.0/"
          className="underline underline-offset-2"
          rel="noreferrer"
          target="_blank"
        >
          CC BY 4.0
        </a>
        .
      </p>
    </div>
  );
}
