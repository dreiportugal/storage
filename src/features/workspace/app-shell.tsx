"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  Suspense,
  use,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  AddIcon,
  BellIcon,
  HomeIcon,
  MenuIcon,
  SearchIcon,
  SettingsIcon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { byPosition } from "@/core/position";
import type { Table } from "@/core/types";
import { useAlerts } from "@/features/alerts/alerts-provider";
import { ImportDialog } from "@/features/import/import-dialog";
import { SearchDialog } from "@/features/search/search-dialog";
import { cn } from "@/lib/utils";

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

function NavLink({
  href,
  current,
  onNavigate,
  children,
}: {
  href: string;
  current: boolean;
  onNavigate?: () => void;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      onNavigate={onNavigate}
      aria-current={current ? "page" : undefined}
      className={cn(
        "flex h-9 items-center gap-2.5 rounded-md px-2 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
        current && "bg-accent font-medium",
      )}
    >
      {children}
    </Link>
  );
}

function Navigation({
  pathname,
  onNavigate,
  onCreate,
  onSearch,
}: {
  pathname: string | null;
  onNavigate?: () => void;
  onCreate: () => void;
  onSearch: () => void;
}) {
  const { workspace, tables, store } = useWorkspace();
  const { unread } = useAlerts();
  const link = (href: string) => ({
    href,
    current: pathname === href,
    onNavigate,
  });
  return (
    <div className="flex h-full min-h-0 flex-col">
      <p className="truncate px-5 pt-5 pb-3 font-semibold tracking-tight">
        {workspace.name}
      </p>
      <nav
        aria-label="Main"
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3"
      >
        <NavLink {...link("/app")}>
          <HomeIcon className="mx-0.5 size-5 text-muted-foreground" />
          Home
        </NavLink>
        <NavLink {...link("/app/alerts")}>
          <BellIcon className="mx-0.5 size-5 text-muted-foreground" />
          Alerts
          {unread > 0 && (
            <span className="ml-auto rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground tabular-nums">
              {unread > 99 ? "99+" : unread}
              <span className="sr-only"> unread</span>
            </span>
          )}
        </NavLink>
        <button
          type="button"
          onClick={onSearch}
          className="flex h-9 items-center gap-2.5 rounded-md px-2 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          <SearchIcon className="mx-0.5 size-5 text-muted-foreground" />
          Search
          <kbd className="ml-auto font-sans text-xs text-muted-foreground max-md:hidden">
            Ctrl K
          </kbd>
        </button>
        <div className="mt-5 mb-1 flex items-center justify-between pl-2">
          <h2 className="text-xs font-medium text-muted-foreground">Tables</h2>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="New table"
            onClick={onCreate}
          >
            <AddIcon />
          </Button>
        </div>
        <ul className="space-y-0.5 pb-4">
          {tables.toSorted(byPosition).map((table) => (
            <li key={table.id}>
              <NavLink {...link(`/app/tables/${table.id}`)}>
                <BinIcon table={table} />
                <span className="truncate">{table.name}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="border-t p-3">
        <NavLink {...link("/app/settings")}>
          <SettingsIcon className="mx-0.5 size-5 text-muted-foreground" />
          Settings
        </NavLink>
        {store.kind === "browser" && (
          <p className="px-2 pt-2 text-xs text-muted-foreground">
            Saved in this browser only. Clearing its data erases your tables.
          </p>
        )}
      </div>
    </div>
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

export function AppShell({ children }: { children: ReactNode }) {
  const { workspace } = useWorkspace();
  const { unread } = useAlerts();
  const [menuOpen, setMenuOpen] = useState(false);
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
  const navigation = (props: NavigationProps) => (
    <Suspense fallback={<Navigation {...props} pathname={null} />}>
      <CurrentNavigation {...props} />
    </Suspense>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col md:h-dvh md:flex-row">
      <aside className="hidden w-60 shrink-0 border-r bg-sidebar md:block">
        {navigation({ onCreate: actions.newTable, onSearch: actions.search })}
      </aside>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-sidebar px-3 md:hidden">
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon-lg" aria-label="Open menu">
              <MenuIcon className="size-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="gap-0 bg-sidebar">
            <SheetHeader className="sr-only">
              <SheetTitle>Menu</SheetTitle>
              <SheetDescription>Your tables and settings</SheetDescription>
            </SheetHeader>
            {navigation({
              onNavigate: () => setMenuOpen(false),
              onCreate: () => {
                setMenuOpen(false);
                setCreating(true);
              },
              onSearch: () => {
                setMenuOpen(false);
                setSearching(true);
              },
            })}
          </SheetContent>
        </Sheet>
        <span className="truncate font-semibold tracking-tight">
          {workspace.name}
        </span>
        <Button asChild variant="ghost" size="icon-lg" className="ml-auto">
          <Link
            href="/app/alerts"
            aria-label={unread > 0 ? `Alerts, ${unread} unread` : "Alerts"}
            className="relative"
          >
            <BellIcon className="size-5" />
            {unread > 0 && (
              <span className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-primary ring-2 ring-sidebar" />
            )}
          </Link>
        </Button>
      </header>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col md:overflow-y-auto">
        <ShellContext value={actions}>{children}</ShellContext>
      </main>
      <TableDialog open={creating} onOpenChange={setCreating} />
      <ImportDialog
        open={importing.open}
        table={importing.table}
        onOpenChange={(open) => setImporting((now) => ({ ...now, open }))}
      />
      <SearchDialog open={searching} onOpenChange={setSearching} />
    </div>
  );
}
