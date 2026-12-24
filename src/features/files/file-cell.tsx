"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
  DeleteIcon,
  DownloadIcon,
  FileIcon,
  UploadIcon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { limits, type CellValue, type FileRef } from "@/core/types";
import { formatBytes, toFiles } from "@/core/values";
import { errorMessage } from "@/data/store";
import { attempt, useWorkspace } from "@/features/workspace/workspace-provider";

import { canPreview, FileImage } from "./file-image";

/**
 * Saves a file to the person's device. It is never opened in the app: an
 * uploaded web page or drawing could run scripts with the app's access.
 */
function saveToDevice(contents: Blob, name: string) {
  const url = URL.createObjectURL(contents);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Some browsers start the download only after this event has finished.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Shows, uploads, downloads and removes a cell's files. */
export function FileCell({
  value,
  label,
  onCommit,
}: {
  value: CellValue | undefined;
  label: string;
  onCommit: (value: CellValue) => void;
}) {
  const { store, workspace } = useWorkspace();
  const files = toFiles(value);
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);

  // An upload or an undo can finish long after it began, so both build on
  // whatever the cell holds by then.
  const latest = useRef({ files, onCommit });
  useEffect(() => {
    latest.current = { files: toFiles(value), onCommit };
  }, [value, onCommit]);

  function commit(next: FileRef[]) {
    latest.current.files = next;
    latest.current.onCommit(next.length > 0 ? next : null);
  }

  async function upload(chosen: File[]) {
    const saved: FileRef[] = [];
    for (const file of chosen) {
      if (file.size > limits.fileBytes) {
        toast.error(
          `${file.name} is too large. Files can be up to ${formatBytes(limits.fileBytes)}.`,
        );
        continue;
      }
      if (latest.current.files.length + saved.length >= limits.filesPerCell) {
        toast.error(
          `${file.name} wasn't uploaded. A cell holds up to ${limits.filesPerCell} files.`,
        );
        break;
      }
      setUploading(file.name);
      const ref: FileRef = {
        id: crypto.randomUUID(),
        name: file.name.slice(0, 255),
        size: file.size,
        type: file.type,
      };
      try {
        await store.saveFile(ref, file, workspace.id);
        saved.push(ref);
      } catch (error) {
        toast.error(`${file.name}: ${errorMessage(error)}`);
      }
    }
    setUploading(null);
    if (saved.length > 0) commit([...latest.current.files, ...saved]);
  }

  /** The contents stay in storage, because a duplicated row may share them. */
  function remove(file: FileRef) {
    const index = latest.current.files.findIndex((item) => item.id === file.id);
    if (index < 0) return;
    commit(latest.current.files.toSpliced(index, 1));
    toast(`Removed ${file.name}`, {
      duration: 10_000,
      action: {
        label: "Undo",
        onClick: () => {
          const now = latest.current.files;
          if (now.some((item) => item.id === file.id)) return;
          commit(now.toSpliced(index, 0, file));
        },
      },
    });
  }

  const count =
    files.length === 0
      ? "empty"
      : `${files.length} ${files.length === 1 ? "file" : "files"}`;

  return (
    <Popover>
      <PopoverTrigger
        data-cell
        aria-label={`${label}: ${count}`}
        className="flex min-h-10 w-full min-w-0 items-center gap-2 px-3 py-1.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        {files.length > 0 && (
          <>
            <FileIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">
              {files.map((file) => file.name).join(", ")}
            </span>
          </>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={label}
        className="grid w-80 max-w-[calc(100vw-2rem)] gap-3 p-3"
      >
        {files.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No files yet. Each can be up to {formatBytes(limits.fileBytes)}.
          </p>
        ) : (
          <ul className="grid max-h-72 gap-1 overflow-y-auto">
            {files.map((file) => (
              <li key={file.id} className="flex items-center gap-2">
                <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-sm bg-muted text-muted-foreground">
                  {canPreview(file) ? (
                    <FileImage file={file} className="size-full object-cover" />
                  ) : (
                    <FileIcon className="size-5" />
                  )}
                </span>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block truncate" title={file.name}>
                    {file.name}
                  </span>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {formatBytes(file.size)}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Download ${file.name}`}
                  onClick={() =>
                    void attempt(async () =>
                      saveToDevice(
                        await store.readFile(file, workspace.id),
                        file.name,
                      ),
                    )
                  }
                >
                  <DownloadIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => remove(file)}
                >
                  <DeleteIcon />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <input
          ref={input}
          type="file"
          multiple
          hidden
          aria-label={`Upload files to ${label}`}
          onChange={(event) => {
            const chosen = [...(event.target.files ?? [])];
            // Lets the same file be picked again.
            event.target.value = "";
            void upload(chosen);
          }}
        />
        <Button
          variant="outline"
          size="sm"
          disabled={uploading !== null}
          onClick={() => input.current?.click()}
        >
          <UploadIcon />
          <span className="truncate" aria-live="polite">
            {uploading ? `Uploading ${uploading}` : "Upload files"}
          </span>
        </Button>
      </PopoverContent>
    </Popover>
  );
}
