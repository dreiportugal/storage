import type { Metadata } from "next";

import { HomeView } from "@/features/workspace/home-view";

// Shown once the workspace has loaded in the browser, so there is nothing to
// render ahead of time.
export const instant = false;

export const metadata: Metadata = { title: "Home" };

export default function Page() {
  return <HomeView />;
}
