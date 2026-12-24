import type { ComponentProps } from "react";

import { ChevronDownIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * The platform's own select: best for long lists and on phones.
 * `className` sizes the control as a whole.
 */
export function NativeSelect({
  className,
  ...props
}: ComponentProps<"select">) {
  return (
    <div
      data-slot="native-select-wrapper"
      className={cn(
        "relative h-9 w-full min-w-0 has-[select:disabled]:opacity-50",
        className,
      )}
    >
      <select
        data-slot="native-select"
        className="size-full min-w-0 appearance-none truncate rounded-md border border-input bg-background pr-8 pl-3 text-base shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed md:text-sm dark:bg-popover"
        {...props}
      />
      <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  );
}
