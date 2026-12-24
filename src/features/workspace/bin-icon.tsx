import { tableIcons } from "@/components/table-icons";
import type { Table } from "@/core/types";
import { cn } from "@/lib/utils";

/** A table's icon on its own colour: the label that follows it everywhere. */
export function BinIcon({
  table,
  className,
}: {
  table: Pick<Table, "icon" | "color">;
  className?: string;
}) {
  const Icon = tableIcons[table.icon] ?? tableIcons.box;
  return (
    <span
      data-bin={table.color}
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-sm bg-bin-soft text-bin",
        className,
      )}
    >
      <Icon className="size-[62%]" />
    </span>
  );
}
