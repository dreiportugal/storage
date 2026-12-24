"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";

import { Input } from "@/components/ui/input";

/** A text field that reports what was typed after a short pause. */
export function DraftInput({
  value,
  onCommit,
  ...input
}: Omit<ComponentProps<typeof Input>, "value" | "onChange" | "onBlur"> & {
  value: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = useRef(onCommit);
  useEffect(() => {
    commit.current = onCommit;
  });
  useEffect(() => {
    if (draft === null) return;
    const timer = setTimeout(() => commit.current(draft), 300);
    return () => clearTimeout(timer);
  }, [draft]);

  return (
    <Input
      autoComplete="off"
      {...input}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft !== null) onCommit(draft);
        setDraft(null);
      }}
    />
  );
}
