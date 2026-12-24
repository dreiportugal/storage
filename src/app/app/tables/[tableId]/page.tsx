import type { Metadata } from "next";
import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { TablePage } from "@/features/workspace/table-view";

// Shown once the workspace has loaded in the browser, so there is nothing to
// render ahead of time.
export const instant = false;

export const metadata: Metadata = { title: "Table" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-8 w-48 md:m-10" />}>
      <TablePage />
    </Suspense>
  );
}
