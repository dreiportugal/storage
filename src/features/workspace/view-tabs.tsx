"use client";

import { useEffect, useRef } from "react";

import {
  AddIcon,
  ChevronDownIcon,
  DeleteIcon,
  EditIcon,
} from "@/components/icons";
import { navTab, navTabList } from "@/components/nav-tabs";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { View } from "@/core/types";
import { cn } from "@/lib/utils";

import { viewTypeInfo } from "./view-types";

/** "All rows" is always there and can't be renamed or deleted. */
export function ViewTabs({
  views,
  current,
  onSelect,
  onCreate,
  onRename,
  onDelete,
}: {
  views: View[];
  current: View | undefined;
  onSelect: (id: string | null) => void;
  onCreate: () => void;
  onRename: (view: View) => void;
  onDelete: (view: View) => void;
}) {
  const { Icon: AllIcon } = viewTypeInfo.grid;
  const nav = useRef<HTMLElement>(null);
  // On a narrow screen the open view's tab may be outside the scrolled strip.
  useEffect(() => {
    nav.current
      ?.querySelector('[aria-current="page"]')
      ?.parentElement?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current?.id]);
  return (
    <nav
      ref={nav}
      aria-label="Views"
      className={cn(navTabList, "shrink-0 px-2 md:px-4")}
    >
      <button
        type="button"
        aria-current={current ? undefined : "page"}
        onClick={() => onSelect(null)}
        className={navTab(!current)}
      >
        <AllIcon className="size-4" />
        All rows
      </button>
      {views.map((view) => {
        const { Icon } = viewTypeInfo[view.type];
        const isCurrent = view.id === current?.id;
        return (
          <div key={view.id} className="flex shrink-0 items-center">
            <button
              type="button"
              aria-current={isCurrent ? "page" : undefined}
              onClick={() => onSelect(view.id)}
              className={navTab(isCurrent)}
            >
              <Icon className="size-4" />
              <span className="max-w-40 truncate">{view.name}</span>
            </button>
            {isCurrent && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Options for view ${view.name}`}
                  >
                    <ChevronDownIcon />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem onSelect={() => onRename(view)}>
                    <EditIcon />
                    Rename view
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => onDelete(view)}
                  >
                    <DeleteIcon />
                    Delete view
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        );
      })}
      <Button
        variant="ghost"
        size="sm"
        className="shrink-0 text-muted-foreground"
        onClick={onCreate}
      >
        <AddIcon />
        New view
      </Button>
    </nav>
  );
}
