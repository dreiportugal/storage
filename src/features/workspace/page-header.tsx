"use client";

import type { ReactNode } from "react";

import { Separator } from "@/components/ui/separator";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { useAlerts } from "@/features/alerts/alerts-provider";

/** The bar at the top of every page: its name on the left, actions on the right. */
export function PageHeader({
  title,
  icon,
  children,
}: {
  title: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  const { unread } = useAlerts();
  const { isMobile, open } = useSidebar();
  // The unread count is in the sidebar, which may be out of sight.
  const showDot = unread > 0 && (isMobile || !open);
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4 md:rounded-t-xl">
      <div className="relative -ml-2">
        <SidebarTrigger className="size-9 pointer-coarse:size-10" />
        {showDot && (
          <span className="pointer-events-none absolute top-1 right-1 size-2.5 rounded-full bg-primary ring-2 ring-background">
            <span className="sr-only">You have unread alerts</span>
          </span>
        )}
      </div>
      <Separator
        orientation="vertical"
        className="mr-1 data-[orientation=vertical]:h-5"
      />
      {icon}
      <h1 className="min-w-0 truncate font-semibold tracking-tight">{title}</h1>
      <div className="ml-auto flex shrink-0 items-center gap-2">{children}</div>
    </header>
  );
}
