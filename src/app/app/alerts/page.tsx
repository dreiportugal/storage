import type { Metadata } from "next";

import { AlertsView } from "@/features/alerts/alerts-view";

// Shown once the workspace has loaded in the browser, so there is nothing to
// render ahead of time.
export const instant = false;

export const metadata: Metadata = { title: "Alerts" };

export default function Page() {
  return <AlertsView />;
}
