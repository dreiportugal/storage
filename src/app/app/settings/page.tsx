import type { Metadata } from "next";

import { SettingsView } from "@/features/workspace/settings-view";

// Shown once the workspace has loaded in the browser, so there is nothing to
// render ahead of time.
export const instant = false;

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return <SettingsView />;
}
