import { Skeleton } from "@/components/ui/skeleton";

/** The app's outline, so nothing jumps when the workspace arrives. */
export function ShellSkeleton() {
  return (
    <div role="status" className="flex min-h-svh flex-1 bg-sidebar">
      <span className="sr-only">Loading your workspace</span>
      <div className="hidden w-64 shrink-0 space-y-2 p-4 md:block">
        <Skeleton className="mb-5 h-8 w-36 bg-sidebar-accent" />
        <Skeleton className="h-8 w-full bg-sidebar-accent" />
        <Skeleton className="h-8 w-full bg-sidebar-accent" />
        <Skeleton className="h-8 w-full bg-sidebar-accent" />
      </div>
      <div className="flex-1 bg-background md:m-2 md:ml-0 md:rounded-xl md:shadow-sm">
        <div className="flex h-14 items-center border-b px-4">
          <Skeleton className="h-5 w-32" />
        </div>
        <div className="grid gap-4 p-4 sm:grid-cols-2 md:p-6 lg:grid-cols-3">
          <Skeleton className="h-36 rounded-xl" />
          <Skeleton className="h-36 rounded-xl" />
          <Skeleton className="h-36 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
