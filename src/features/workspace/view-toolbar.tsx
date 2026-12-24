"use client";

import { useId, type ReactNode } from "react";

import {
  ColumnsIcon,
  FilterIcon,
  SearchIcon,
  SortIcon,
} from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { activeFilters, canSort } from "@/core/query";
import type { Column, ColumnType, ViewConfig, ViewType } from "@/core/types";
import { isNumeric } from "@/core/values";
import { cn } from "@/lib/utils";

import { DraftInput } from "./draft-input";
import { ColumnOptions, FilterEditor } from "./filter-editor";
import { viewTypeInfo } from "./view-types";

type Props = {
  type: ViewType;
  columns: Column[];
  config: ViewConfig;
  onChange: (patch: Partial<ViewConfig>) => void;
  search: string;
  onSearch: (search: string) => void;
  /** How many rows are showing. */
  status: string;
  /** Offered when "All rows" has settings that would otherwise be lost. */
  onSaveAsView?: () => void;
};

export function ViewToolbar({
  type,
  columns,
  config,
  onChange,
  search,
  onSearch,
  status,
  onSaveAsView,
}: Props) {
  const filterCount = activeFilters(config, columns).length;
  const sorted = columns.find((column) => column.id === config.sort?.columnId);
  const hiddenCount = columns.filter((column) =>
    config.hidden.includes(column.id),
  ).length;
  const placedBy = viewTypeInfo[type].needs;

  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-3 md:px-6">
      <div className="relative w-full sm:w-64">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <DraftInput
          type="search"
          aria-label="Search this table"
          placeholder="Search this table"
          value={search}
          onCommit={onSearch}
          className="h-8 pl-8"
        />
      </div>
      {placedBy && (
        <PlacedBy
          type={type}
          columns={columns.filter((column) => column.type === placedBy)}
          config={config}
          onChange={onChange}
        />
      )}
      <Panel
        Icon={FilterIcon}
        label="Filter"
        status={filterCount > 0 ? String(filterCount) : undefined}
      >
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">
            {config.filters.length === 0
              ? "Show only the rows you need."
              : "Showing rows that match every filter."}
          </p>
          <FilterEditor
            columns={columns}
            filters={config.filters}
            onChange={(filters) => onChange({ filters })}
          />
        </div>
      </Panel>
      {type !== "calendar" && (
        <Panel Icon={SortIcon} label="Sort" status={sorted?.name}>
          <Sorting columns={columns} config={config} onChange={onChange} />
        </Panel>
      )}
      {type !== "calendar" && (
        <Panel
          Icon={ColumnsIcon}
          label="Columns"
          status={hiddenCount > 0 ? `${hiddenCount} hidden` : undefined}
        >
          <Visibility columns={columns} config={config} onChange={onChange} />
        </Panel>
      )}
      {onSaveAsView && (
        <Button variant="ghost" size="sm" onClick={onSaveAsView}>
          Save as view
        </Button>
      )}
      <p
        role="status"
        className="ml-auto text-sm text-muted-foreground tabular-nums"
      >
        {status}
      </p>
    </div>
  );
}

function Panel({
  Icon,
  label,
  status,
  children,
}: {
  Icon: typeof FilterIcon;
  label: string;
  status?: string;
  children: ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn(!status && "border-dashed")}
        >
          <Icon />
          {label}
          {status && (
            <Badge
              variant="secondary"
              className="block max-w-32 truncate rounded-sm px-1.5 font-normal"
            >
              {status}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={label}
        className="max-h-(--radix-popover-content-available-height) w-[min(30rem,calc(100vw-2rem))] overflow-y-auto"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}

type PanelProps = Pick<Props, "columns" | "config" | "onChange">;

function PlacedBy({
  type,
  columns,
  config,
  onChange,
}: PanelProps & Pick<Props, "type">) {
  const id = useId();
  const key = type === "board" ? "groupBy" : "dateBy";
  if (columns.length === 0) return null;
  return (
    <div className="flex items-center gap-2 text-sm">
      <label htmlFor={id}>{type === "board" ? "Group by" : "Date"}</label>
      <NativeSelect
        id={id}
        className="h-8 w-auto max-w-40"
        value={config[key] ?? ""}
        onChange={(event) => onChange({ [key]: event.target.value })}
      >
        {!columns.some((column) => column.id === config[key]) && (
          <option value="" disabled>
            Choose a column
          </option>
        )}
        <ColumnOptions columns={columns} />
      </NativeSelect>
    </div>
  );
}

function Sorting({ columns, config, onChange }: PanelProps) {
  const id = useId();
  const sortable = columns.filter(canSort);
  const column = sortable.find((item) => item.id === config.sort?.columnId);
  return (
    <div className="grid gap-3">
      <div className="grid gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          Sort by
        </label>
        <NativeSelect
          id={id}
          value={column?.id ?? ""}
          onChange={(event) =>
            onChange({
              sort: event.target.value
                ? {
                    columnId: event.target.value,
                    desc: config.sort?.desc ?? false,
                  }
                : null,
            })
          }
        >
          <option value="">Order added</option>
          <ColumnOptions columns={sortable} />
        </NativeSelect>
      </div>
      {column && (
        <NativeSelect
          aria-label="Direction"
          value={config.sort?.desc ? "desc" : "asc"}
          onChange={(event) =>
            onChange({
              sort: {
                columnId: column.id,
                desc: event.target.value === "desc",
              },
            })
          }
        >
          <option value="asc">{directions(column.type)[0]}</option>
          <option value="desc">{directions(column.type)[1]}</option>
        </NativeSelect>
      )}
    </div>
  );
}

function directions(type: ColumnType): [string, string] {
  if (isNumeric(type)) return ["Smallest first", "Largest first"];
  if (type === "date") return ["Earliest first", "Latest first"];
  if (type === "checkbox") return ["Not checked first", "Checked first"];
  if (type === "select") return ["In order of choices", "In reverse order"];
  return ["A to Z", "Z to A"];
}

function Visibility({ columns, config, onChange }: PanelProps) {
  const id = useId();
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-3 text-sm text-muted-foreground">
        Choose what this view shows. Hidden columns keep their data.
      </legend>
      {columns.map((column) => (
        <div key={column.id} className="flex items-center gap-2 text-sm">
          <Checkbox
            id={`${id}-${column.id}`}
            checked={!config.hidden.includes(column.id)}
            onCheckedChange={(checked) =>
              onChange({
                hidden:
                  checked === true
                    ? config.hidden.filter((item) => item !== column.id)
                    : [...config.hidden, column.id],
              })
            }
          />
          <label htmlFor={`${id}-${column.id}`} className="truncate">
            {column.name}
          </label>
        </div>
      ))}
    </fieldset>
  );
}
