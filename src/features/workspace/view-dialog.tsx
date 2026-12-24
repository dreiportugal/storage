"use client";

import { useId, useState } from "react";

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
  limits,
  viewTypes,
  type Column,
  type View,
  type ViewConfig,
  type ViewType,
} from "@/core/types";

import { columnTypeInfo } from "./column-types";
import { viewTypeInfo } from "./view-types";
import { useWorkspace } from "./workspace-provider";

/** Creates a view that starts from `config`, or renames the one given. */
export function ViewDialog({
  open,
  onOpenChange,
  onCreated,
  ...form
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tableId: string;
  columns: Column[];
  config: ViewConfig;
  view?: View;
  onCreated: (view: View) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{form.view ? "Rename view" : "New view"}</DialogTitle>
          <DialogDescription>
            {form.view
              ? "The rows in this table stay as they are."
              : "Another way to look at the same rows, with its own filters and order."}
          </DialogDescription>
        </DialogHeader>
        <ViewForm
          {...form}
          onDone={(created) => {
            onOpenChange(false);
            if (created) onCreated(created);
          }}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function ViewForm({
  tableId,
  columns,
  config,
  view,
  onDone,
  onCancel,
}: {
  tableId: string;
  columns: Column[];
  config: ViewConfig;
  view?: View;
  onDone: (created?: View) => void;
  onCancel: () => void;
}) {
  const { createView, updateView } = useWorkspace();
  const id = useId();
  const [name, setName] = useState(view?.name ?? "");
  const [type, setType] = useState<ViewType>("grid");
  const [busy, setBusy] = useState(false);
  const firstOf = (needed: string | undefined) =>
    columns.find((column) => column.type === needed)?.id;

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    if (view) {
      if (await updateView(view, { name: trimmed })) onDone();
    } else {
      const created = await createView(tableId, {
        name: trimmed,
        type,
        config: {
          ...config,
          ...(type === "board" && { groupBy: firstOf("select") }),
          ...(type === "calendar" && { dateBy: firstOf("date") }),
        },
      });
      if (created) onDone(created);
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
      {!view && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Layout</legend>
          <div className="grid gap-2 min-[25rem]:grid-cols-2">
            {viewTypes.map((option) => {
              const { label, hint, Icon, needs } = viewTypeInfo[option];
              const missing = needs !== undefined && !firstOf(needs);
              return (
                <label
                  key={option}
                  className="relative cursor-pointer has-disabled:cursor-not-allowed has-disabled:opacity-60"
                >
                  <input
                    type="radio"
                    name={`${id}-type`}
                    value={option}
                    checked={type === option}
                    disabled={missing}
                    onChange={() => setType(option)}
                    className="peer sr-only"
                  />
                  <span className="flex h-full items-center gap-3 rounded-md border px-3 py-2 peer-checked:border-primary peer-checked:ring-1 peer-checked:ring-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-enabled:hover:bg-accent peer-checked:[&_svg]:text-primary">
                    <Icon className="size-5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {missing
                          ? `Needs a ${columnTypeInfo[needs].label.toLowerCase()} column`
                          : hint}
                      </span>
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !name.trim()}>
          {view ? "Save changes" : "Create view"}
        </Button>
      </DialogFooter>
    </form>
  );
}
