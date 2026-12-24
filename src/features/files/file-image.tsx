"use client";

import { useEffect, useState } from "react";

import type { FileRef } from "@/core/types";
import { useWorkspace } from "@/features/workspace/workspace-provider";

const previewTypes = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
]);
const previewBytes = 10 * 1024 * 1024;

export const canPreview = (file: FileRef) =>
  previewTypes.has(file.type) && file.size <= previewBytes;

/** A preview of an image file; renders nothing for other files. */
export function FileImage({
  file,
  className,
}: {
  file: FileRef;
  className?: string;
}) {
  return canPreview(file) ? (
    <Preview key={file.id} file={file} className={className} />
  ) : null;
}

function Preview({ file, className }: { file: FileRef; className?: string }) {
  const { store, workspace } = useWorkspace();
  const [url, setUrl] = useState<string | null>(null);
  const { id, name, size, type } = file;
  const workspaceId = workspace.id;

  useEffect(() => {
    let stale = false;
    let created: string | null = null;
    store.readFile({ id, name, size, type }, workspaceId).then(
      (contents) => {
        if (stale) return;
        created = URL.createObjectURL(contents);
        setUrl(created);
      },
      // The file's name is still shown, so a missing preview needs no message.
      () => {},
    );
    return () => {
      stale = true;
      if (created) URL.revokeObjectURL(created);
      setUrl(null);
    };
  }, [store, workspaceId, id, name, size, type]);

  if (!url) return null;
  return (
    // next/image can't optimise a file that only exists in this browser tab.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={name}
      className={className}
      onError={() => setUrl(null)}
    />
  );
}
