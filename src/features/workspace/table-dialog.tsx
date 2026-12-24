"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { tableIcons } from "@/components/table-icons";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  binColors,
  limits,
  tableIconNames,
  type BinColor,
  type Table,
  type TableIcon,
} from "@/core/types";

import { ColorPicker } from "./color-picker";
import { useWorkspace } from "./workspace-provider";

/** Creates a table, or edits the one given. */
export function TableDialog({
  open,
  onOpenChange,
  table,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  table?: Table;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{table ? "Edit table" : "New table"}</DialogTitle>
          <DialogDescription>
            {table
              ? "Change how this table is labelled."
              : "Give it a label. It starts empty, and you add the columns you need."}
          </DialogDescription>
        </DialogHeader>
        <TableForm table={table} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function TableForm({ table, onDone }: { table?: Table; onDone: () => void }) {
  const { tables, createTable, updateTable } = useWorkspace();
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState(table?.name ?? "");
  const [icon, setIcon] = useState<TableIcon>(table?.icon ?? "box");
  // Each new table starts on a different colour, so labels stay easy to tell apart.
  const [color, setColor] = useState<BinColor>(
    table?.color ?? binColors[tables.length % binColors.length]!,
  );
  const [busy, setBusy] = useState(false);

  async function save() {
    const label = { name: name.trim(), icon, color };
    if (!label.name) return;
    setBusy(true);
    if (table) {
      if (await updateTable(table.id, label)) onDone();
    } else {
      const created = await createTable(label);
      if (created) {
        onDone();
        router.push(`/app/tables/${created.id}`);
      }
    }
    setBusy(false);
  }

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor={id}>Name</Label>
        <Input
          id={id}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={limits.name}
          autoComplete="off"
          required
        />
      </div>
      <ColorPicker name={`${id}-color`} value={color} onChange={setColor} />
      <fieldset data-bin={color}>
        <legend className="mb-2 text-sm font-medium">Icon</legend>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-1">
          {tableIconNames.map((option) => {
            const Icon = tableIcons[option];
            return (
              <label key={option} className="relative cursor-pointer">
                <input
                  type="radio"
                  name={`${id}-icon`}
                  value={option}
                  checked={icon === option}
                  onChange={() => setIcon(option)}
                  className="peer sr-only"
                />
                <span className="grid h-10 place-items-center rounded-md text-muted-foreground peer-checked:bg-bin-soft peer-checked:text-bin peer-checked:ring-1 peer-checked:ring-bin peer-focus-visible:ring-2 peer-focus-visible:ring-ring hover:text-foreground">
                  <Icon className="size-5" />
                </span>
                <span className="sr-only">{option}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !name.trim()}>
          {table ? "Save changes" : "Create table"}
        </Button>
      </DialogFooter>
    </form>
  );
}
