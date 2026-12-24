import { Skeleton } from "@/components/ui/skeleton";

export function ShellSkeleton() {
  return (
    <div role="status" className="flex flex-1">
      <span className="sr-only">Loading your workspace</span>
      <div className="hidden w-60 shrink-0 space-y-3 border-r bg-sidebar p-4 md:block">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </div>
      <div className="flex-1 space-y-4 p-6 md:p-10">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full max-w-3xl" />
      </div>
    </div>
  );
}
