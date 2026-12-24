import { cn } from "@/lib/utils";

/**
 * shadcn's underlined tabs, for links and buttons that change the address.
 * Those are navigation, so they use aria-current instead of the tab roles.
 */
export const navTabList = "flex items-center gap-1 overflow-x-auto border-b";

export const navTab = (current: boolean) =>
  cn(
    "flex h-10 shrink-0 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
    current && "border-foreground text-foreground",
  );
