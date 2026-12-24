"use client";

import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { parseNumber } from "@/core/values";
import type { CellProps } from "@/features/workspace/cell";
import { useWorkspace } from "@/features/workspace/workspace-provider";

/** Runs the column's action on its row, asking for a number first if set. */
export function ButtonCell({ row, column, label }: CellProps) {
  const { runButton } = useWorkspace();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Two quick presses can both arrive before the button is drawn disabled.
  const running = useRef(false);
  const question = column.options.action?.ask ?? null;

  async function run(asked: number | null) {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    const done = await runButton(row, column, asked);
    running.current = false;
    setBusy(false);
    return done;
  }

  async function submit() {
    const asked = parseNumber(text);
    if (asked === null || asked <= 0) {
      return setProblem("Enter a number above zero, such as 5.");
    }
    setProblem(null);
    if (await run(asked)) {
      setOpen(false);
      setText("");
    }
  }

  const button = (
    <Button
      type="button"
      data-cell
      variant="outline"
      size="sm"
      aria-label={label}
      // Staying focusable keeps the keyboard's place in the grid.
      aria-disabled={busy}
      className="max-w-full aria-disabled:opacity-50"
      onClick={question === null ? () => void run(null) : undefined}
    >
      <span className="truncate">{column.name}</span>
    </Button>
  );

  return (
    <div className="flex min-h-10 items-center px-2">
      {question === null ? (
        button
      ) : (
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            setProblem(null);
          }}
        >
          <PopoverTrigger asChild>{button}</PopoverTrigger>
          <PopoverContent align="start" aria-label={label} className="w-64">
            <form
              className="grid gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <label htmlFor={id} className="text-sm font-medium">
                {question}
              </label>
              <Input
                id={id}
                autoFocus
                inputMode="decimal"
                autoComplete="off"
                value={text}
                aria-invalid={problem !== null}
                aria-describedby={problem ? `${id}-problem` : undefined}
                onChange={(event) => setText(event.target.value)}
              />
              {problem && (
                <p
                  id={`${id}-problem`}
                  role="alert"
                  className="text-xs text-destructive"
                >
                  {problem}
                </p>
              )}
              <Button type="submit" size="sm" disabled={busy}>
                <span className="truncate">{column.name}</span>
              </Button>
            </form>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
