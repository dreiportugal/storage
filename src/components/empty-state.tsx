import type { ReactNode } from "react";

import type { AddIcon } from "@/components/icons";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

/** What a screen shows before it has anything in it, and what to do next. */
export function EmptyState({
  Icon,
  title,
  children,
  action,
}: {
  Icon: typeof AddIcon;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Empty className="flex-none border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>
          <h2>{title}</h2>
        </EmptyTitle>
        <EmptyDescription>{children}</EmptyDescription>
      </EmptyHeader>
      {action && (
        <EmptyContent className="flex-row flex-wrap justify-center gap-2">
          {action}
        </EmptyContent>
      )}
    </Empty>
  );
}
