import type { ReactNode } from "react";

import { AlertsProvider } from "@/features/alerts/alerts-provider";
import { AppShell } from "@/features/workspace/app-shell";
import { WorkspaceProvider } from "@/features/workspace/workspace-provider";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <WorkspaceProvider>
      <AlertsProvider>
        <AppShell>{children}</AppShell>
      </AlertsProvider>
    </WorkspaceProvider>
  );
}
