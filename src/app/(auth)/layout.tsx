import type { ReactNode } from "react";

import { siteConfig } from "@/lib/site";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col justify-center bg-muted px-4 py-12">
      <div className="mx-auto w-full max-w-sm">
        <p className="mb-6 text-lg font-semibold tracking-tight text-primary">
          {siteConfig.name}
        </p>
        <div className="rounded-lg border bg-card p-6">{children}</div>
      </div>
    </main>
  );
}
