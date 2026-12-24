import type { ReactNode } from "react";

import { GridViewIcon } from "@/components/icons";
import { Card, CardContent } from "@/components/ui/card";
import { siteConfig } from "@/lib/site";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-svh flex-1 flex-col items-center justify-center gap-6 bg-muted p-4 md:p-10">
      <p className="flex items-center gap-2 font-semibold">
        <span className="grid size-7 place-items-center rounded-md bg-primary text-primary-foreground">
          <GridViewIcon className="size-4" />
        </span>
        {siteConfig.name}
      </p>
      <Card className="w-full max-w-sm">
        <CardContent>{children}</CardContent>
      </Card>
    </main>
  );
}
