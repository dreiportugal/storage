"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  Suspense,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  AddIcon,
  BellIcon,
  HomeIcon,
  SearchIcon,
  SettingsIcon,
} from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Kbd } from "@/components/ui/kbd";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  useSidebar,
} from "@/components/ui/sidebar";
import { byPosition } from "@/core/position";
import type { Table } from "@/core/types";
import { useAlerts } from "@/features/alerts/alerts-provider";
import { ImportDialog } from "@/features/import/import-dialog";
import { SearchDialog } from "@/features/search/search-dialog";

import { BinIcon } from "./bin-icon";
import { TableDialog } from "./table-dialog";
import { useWorkspace } from "./workspace-provider";

type ShellActions = {
  newTable: () => void;
  /** Imports into the given table, or into a new one. */
  importFile: (table?: Table) => void;
  search: () => void;
};
const ShellContext = createContext<ShellActions | null>(null);

/**
 * Opens the dialogs that live in the shell. They belong here because finishing
 * them leaves the current page, which would freeze a dialog owned by that page.
 */
export function useShell() {
  const value = use(ShellContext);
  if (!value) throw new Error("useShell needs an AppShell");
  return value;
}

/** A table's icon keeps its size when the sidebar shrinks to icons. */
const tableButton =
  "pl-1.5 group-data-[collapsible=icon]:p-1! [&>span:last-child]:truncate";

function Navigation({
  pathname,
  onCreate,
  onSearch,
}: {
  pathname: string | null;
  onCreate: () => void;
  onSearch: () => void;
}) {
  const { workspace, tables, store } = useWorkspace();
  const { unread } = useAlerts();
  const { setOpenMobile } = useSidebar();
  const closeMenu = () => setOpenMobile(false);
  const link = (href: string) => ({
    href,
    onNavigate: closeMenu,
    "aria-current": pathname === href ? ("page" as const) : undefined,
  });
  return (
    <>
      <SidebarHeader>
        <div className="flex h-10 items-center gap-2 px-1 group-data-[collapsible=icon]:px-0">
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
          >
            {[...workspace.name][0]?.toUpperCase()}
          </span>
          <p className="truncate text-sm font-semibold group-data-[collapsible=icon]:hidden">
            {workspace.name}
          </p>
        </div>
      </SidebarHeader>
      <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col">
        {/* Many tables must stay reachable when only their icons show. */}
        <SidebarContent className="group-data-[collapsible=icon]:[scrollbar-width:none] group-data-[collapsible=icon]:overflow-y-auto">
          <SidebarGroup>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  variant="outline"
                  tooltip="Search"
                  className="mb-1 text-muted-foreground"
                  onClick={() => {
                    closeMenu();
                    onSearch();
                  }}
                >
                  <SearchIcon />
                  <span className="flex-1">Search</span>
                  <Kbd className="max-md:hidden">Ctrl K</Kbd>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  tooltip="Home"
                  isActive={pathname === "/app"}
                >
                  <Link {...link("/app")}>
                    <HomeIcon />
                    <span>Home</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  tooltip="Alerts"
                  isActive={pathname === "/app/alerts"}
                >
                  <Link {...link("/app/alerts")}>
                    <BellIcon />
                    <span className="flex-1">Alerts</span>
                    {unread > 0 && (
                      <Badge className="h-5 min-w-5 px-1.5 tabular-nums">
                        {unread > 99 ? "99+" : unread}
                        <span className="sr-only"> unread</span>
                      </Badge>
                    )}
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupLabel asChild>
              <h2>Tables</h2>
            </SidebarGroupLabel>
            <SidebarGroupAction
              aria-label="New table"
              title="New table"
              onClick={() => {
                closeMenu();
                onCreate();
              }}
            >
              <AddIcon />
            </SidebarGroupAction>
            <SidebarMenu>
              {tables.toSorted(byPosition).map((table) => {
                const href = `/app/tables/${table.id}`;
                return (
                  <SidebarMenuItem key={table.id}>
                    <SidebarMenuButton
                      asChild
                      tooltip={table.name}
                      isActive={pathname === href}
                      className={tableButton}
                    >
                      <Link {...link(href)}>
                        <BinIcon table={table} />
                        <span>{table.name}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                tooltip="Settings"
                isActive={pathname === "/app/settings"}
              >
                <Link {...link("/app/settings")}>
                  <SettingsIcon />
                  <span>Settings</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          {store.kind === "browser" && (
            <p className="px-2 pb-1 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
              Saved in this browser only. Clearing its data erases your tables.
            </p>
          )}
        </SidebarFooter>
      </nav>
    </>
  );
}

type NavigationProps = Omit<
  React.ComponentProps<typeof Navigation>,
  "pathname"
>;

/** The address is only known at request time, so it waits behind Suspense. */
function CurrentNavigation(props: NavigationProps) {
  return <Navigation {...props} pathname={usePathname()} />;
}

const sidebarKey = "storage:sidebar";

/** Remembers on this device whether the sidebar is open. */
function useSidebarOpen() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(sidebarKey) !== "closed";
    } catch {
      return true;
    }
  });
  const change = useCallback((next: boolean) => {
    setOpen(next);
    try {
      localStorage.setItem(sidebarKey, next ? "open" : "closed");
    } catch {
      // Storage can be blocked; the choice then lasts until the page closes.
    }
  }, []);
  return [open, change] as const;
}

export function AppShell({ children }: { children: ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useSidebarOpen();
  const [creating, setCreating] = useState(false);
  const [searching, setSearching] = useState(false);
  const [importing, setImporting] = useState<{
    open: boolean;
    table?: Table;
  }>({ open: false });
  const actions = useMemo<ShellActions>(
    () => ({
      newTable: () => setCreating(true),
      importFile: (table) => setImporting({ open: true, table }),
      search: () => setSearching(true),
    }),
    [],
  );
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === "k" &&
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        !event.altKey
      ) {
        event.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const navigation = { onCreate: actions.newTable, onSearch: actions.search };

  return (
    <SidebarProvider
      open={sidebarOpen}
      onOpenChange={setSidebarOpen}
      className="h-svh"
    >
      <Sidebar variant="inset" collapsible="icon">
        <Suspense fallback={<Navigation {...navigation} pathname={null} />}>
          <CurrentNavigation {...navigation} />
        </Suspense>
      </Sidebar>
      <SidebarInset className="min-h-0 min-w-0 scroll-pt-14 overflow-y-auto">
        <ShellContext value={actions}>{children}</ShellContext>
      </SidebarInset>
      <TableDialog open={creating} onOpenChange={setCreating} />
      <ImportDialog
        open={importing.open}
        table={importing.table}
        onOpenChange={(open) => setImporting((now) => ({ ...now, open }))}
      />
      <SearchDialog open={searching} onOpenChange={setSearching} />
    </SidebarProvider>
  );
}
