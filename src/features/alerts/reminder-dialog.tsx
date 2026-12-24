"use client";

import { useId, useState } from "react";

import { CloseIcon } from "@/components/icons";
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
import { NativeSelect } from "@/components/ui/native-select";
import {
  limits,
  repeats,
  type Reminder,
  type Repeat,
  type Row,
} from "@/core/types";
import { useWorkspace } from "@/features/workspace/workspace-provider";

import { repeatLabels, schedule, toFields, tomorrowMorning } from "./describe";
import { useRowNames } from "./use-row-names";

type SaveReminder = (
  reminder: Reminder | null,
  input: Omit<Reminder, "id">,
) => Promise<boolean>;

export function ReminderDialog({
  open,
  onOpenChange,
  ...form
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The row a new reminder is about. */
  row?: Row;
  reminder?: Reminder;
  onSave: SaveReminder;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {form.reminder ? "Edit reminder" : "New reminder"}
          </DialogTitle>
          <DialogDescription>
            It shows up in your alerts at the time you pick. If the app is
            closed then, you see it the next time you open it.
          </DialogDescription>
        </DialogHeader>
        <ReminderForm {...form} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ReminderForm({
  row,
  reminder,
  onSave,
  onDone,
}: {
  row?: Row;
  reminder?: Reminder;
  onSave: SaveReminder;
  onDone: () => void;
}) {
  const id = useId();
  const { tables } = useWorkspace();
  const [title, setTitle] = useState(reminder?.title ?? "");
  const [fields, setFields] = useState(() =>
    toFields(
      reminder
        ? new Date(reminder.dueAt ?? reminder.startAt)
        : tomorrowMorning(),
    ),
  );
  const [repeat, setRepeat] = useState<Repeat>(reminder?.repeat ?? "none");
  const [about, setAbout] = useState(() => {
    const tableId = reminder ? reminder.tableId : row?.tableId;
    const rowId = reminder ? reminder.rowId : row?.id;
    return tableId && rowId ? { tableId, rowId } : null;
  });
  const { names, loaded } = useRowNames(about ? [about] : []);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!title.trim()) return;
    const times = schedule({ ...fields, repeat }, reminder);
    if ("problem" in times) return setProblem(times.problem);
    setProblem(null);
    setBusy(true);
    const saved = await onSave(reminder ?? null, {
      ...times,
      title: title.trim(),
      repeat,
      tableId: about?.tableId ?? null,
      rowId: about?.rowId ?? null,
    });
    setBusy(false);
    if (saved) onDone();
  }

  return (
    <form
      className="grid grid-cols-[minmax(0,1fr)] gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor={`${id}-title`}>Remind me to</Label>
        <Input
          id={`${id}-title`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={limits.name}
          autoComplete="off"
          required
        />
      </div>
      {about && (
        <div className="flex items-center gap-2 rounded-md border py-1 pr-1 pl-3 text-sm">
          <p className="min-w-0 flex-1 truncate">
            About{" "}
            <span className="font-medium">
              {names.get(about.rowId) ?? (loaded ? "a deleted row" : "…")}
            </span>{" "}
            in{" "}
            {tables.find((table) => table.id === about.tableId)?.name ??
              "a deleted table"}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Remove the row from this reminder"
            onClick={() => setAbout(null)}
          >
            <CloseIcon />
          </Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor={`${id}-date`}>Date</Label>
          <Input
            id={`${id}-date`}
            type="date"
            value={fields.date}
            onChange={(event) =>
              setFields((now) => ({ ...now, date: event.target.value }))
            }
            required
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-time`}>Time</Label>
          <Input
            id={`${id}-time`}
            type="time"
            value={fields.time}
            onChange={(event) =>
              setFields((now) => ({ ...now, time: event.target.value }))
            }
            required
          />
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-repeat`}>Repeat</Label>
        <NativeSelect
          id={`${id}-repeat`}
          value={repeat}
          onChange={(event) => setRepeat(event.target.value as Repeat)}
        >
          {repeats.map((option) => (
            <option key={option} value={option}>
              {repeatLabels[option]}
            </option>
          ))}
        </NativeSelect>
      </div>
      <p role="alert" className="text-sm text-destructive empty:hidden">
        {problem}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !title.trim()}>
          {reminder ? "Save changes" : "Add reminder"}
        </Button>
      </DialogFooter>
    </form>
  );
}
