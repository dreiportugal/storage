"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import {
  AddIcon,
  AlarmIcon,
  BellIcon,
  DeleteIcon,
  EditIcon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ruleQuery } from "@/core/alerts";
import type { Notice, Reminder, Rule } from "@/core/types";
import type { AlertData } from "@/data/store";
import { useWorkspace } from "@/features/workspace/workspace-provider";
import { cn } from "@/lib/utils";

import { useAlerts } from "./alerts-provider";
import {
  countRows,
  describeFilters,
  formatMoment,
  listNames,
  repeatLabels,
  timeAgo,
} from "./describe";
import { useRowNames } from "./use-row-names";

const tabs = [
  { id: "inbox", label: "Inbox", href: "/app/alerts" },
  { id: "rules", label: "Rules", href: "/app/alerts?tab=rules" },
  { id: "reminders", label: "Reminders", href: "/app/alerts?tab=reminders" },
] as const;

export function AlertsView() {
  const { data, problem, retry, unread, editRule, remind } = useAlerts();
  const asked = useSearchParams().get("tab");
  const current = tabs.find((tab) => tab.id === asked)?.id ?? "inbox";

  return (
    <div className="w-full max-w-4xl p-6 md:p-10">
      <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Alerts</h1>
        {/* An empty list offers the same button itself. */}
        {current === "rules" && data && data.rules.length > 0 && (
          <Button onClick={() => editRule()}>
            <AddIcon />
            New rule
          </Button>
        )}
        {current === "reminders" && data && data.reminders.length > 0 && (
          <Button onClick={() => remind()}>
            <AddIcon />
            New reminder
          </Button>
        )}
      </div>
      <nav aria-label="Alerts" className="-ml-3 flex gap-1 pb-4">
        {tabs.map((tab) => (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={tab.id === current ? "page" : undefined}
            className={cn(
              "flex h-9 items-center gap-2 rounded-md px-3 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
              tab.id === current && "bg-accent font-medium",
            )}
          >
            {tab.label}
            {tab.id === "inbox" && unread > 0 && (
              <span className="text-primary tabular-nums">
                {unread.toLocaleString()}
                <span className="sr-only"> unread</span>
              </span>
            )}
          </Link>
        ))}
      </nav>
      {data ? (
        current === "inbox" ? (
          <Inbox data={data} />
        ) : current === "rules" ? (
          <Rules rules={data.rules} />
        ) : (
          <Reminders reminders={data.reminders} />
        )
      ) : problem ? (
        <div className="grid justify-items-start gap-3">
          <p role="alert">Your alerts couldn&apos;t be loaded. {problem}</p>
          <Button variant="outline" onClick={retry}>
            Try again
          </Button>
        </div>
      ) : (
        <div role="status" className="space-y-2">
          <span className="sr-only">Loading alerts</span>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      )}
    </div>
  );
}

function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border-2 border-dashed p-8">
      <h2 className="font-semibold">{title}</h2>
      <p className="max-w-prose text-sm text-muted-foreground">{children}</p>
      {action}
    </div>
  );
}

/** The current time, kept fresh enough for "5 minutes ago". */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** The rows a notice mentions by name; the rest are counted. */
const newestRows = (notice: Notice) => notice.rowIds.slice(-3).reverse();

function Inbox({ data: { notices, rules } }: { data: AlertData }) {
  const { tables } = useWorkspace();
  const { unread, markRead, openNotice, editRule } = useAlerts();
  const now = useNow();
  const tableNames = new Map(tables.map((table) => [table.id, table.name]));
  const { names, loaded } = useRowNames(
    notices.flatMap((notice) => {
      const { tableId } = notice;
      return tableId && tableNames.has(tableId)
        ? newestRows(notice).map((rowId) => ({ tableId, rowId }))
        : [];
    }),
  );

  function about(notice: Notice) {
    if (!notice.tableId) return "Reminder";
    const table = tableNames.get(notice.tableId);
    if (!table) return "Its table was deleted";
    const count = notice.rowIds.length;
    if (count === 0) return table;
    const shown = newestRows(notice);
    const found = shown.flatMap((id) => names.get(id) ?? []);
    if (found.length > 0) {
      return `${listNames(found, count - shown.length)} in ${table}`;
    }
    if (!loaded || count > shown.length) {
      return `${countRows(count)} in ${table}`;
    }
    return `${count === 1 ? "A deleted row" : "Deleted rows"} in ${table}`;
  }

  if (notices.length === 0) {
    return rules.length === 0 ? (
      <Empty
        title="Nothing needs your attention"
        action={
          <Button onClick={() => editRule()}>
            <AddIcon />
            New rule
          </Button>
        }
      >
        Create a rule to get an alert when a row needs a look, such as a number
        running low or a date coming up.
      </Empty>
    ) : (
      <Empty title="Nothing needs your attention">
        When a row matches one of your rules, or a reminder is due, it shows up
        here.
      </Empty>
    );
  }
  return (
    <>
      {unread > 0 && (
        <Button
          variant="outline"
          size="sm"
          className="mb-3"
          onClick={() => markRead(notices.map((notice) => notice.id))}
        >
          Mark all as read
        </Button>
      )}
      <ul className="divide-y border-y">
        {notices.map((notice) => {
          const Icon = notice.reminderId ? AlarmIcon : BellIcon;
          const isNew = !notice.readAt;
          return (
            <li
              key={notice.id}
              className="flex flex-wrap items-center gap-x-2 sm:flex-nowrap"
            >
              <button
                type="button"
                onClick={() => openNotice(notice)}
                className="flex min-w-0 flex-1 basis-60 items-start gap-3 rounded-md px-2 py-3 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon
                  className={cn(
                    "mt-0.5 size-5 shrink-0",
                    isNew ? "text-primary" : "text-muted-foreground",
                  )}
                />
                <span className="min-w-0 flex-1 text-sm">
                  <span
                    className={cn(
                      "block wrap-anywhere",
                      isNew ? "font-semibold" : "text-muted-foreground",
                    )}
                  >
                    {isNew && <span className="sr-only">Unread: </span>}
                    {notice.title}
                  </span>
                  <span className="block wrap-anywhere text-muted-foreground">
                    {about(notice)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {timeAgo(notice.createdAt, now)}
                  </span>
                </span>
              </button>
              {isNew && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0 max-sm:mb-2 max-sm:ml-7"
                  aria-label={`Mark ${notice.title} as read`}
                  onClick={() => markRead([notice.id])}
                >
                  Mark as read
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** One rule or reminder, with its buttons at the end. */
function Item({
  name,
  leading,
  children,
  onEdit,
  onDelete,
}: {
  name: string;
  leading?: ReactNode;
  children: ReactNode;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="flex items-start gap-3 py-3">
      {leading}
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium wrap-anywhere">{name}</p>
        {children}
      </div>
      <div className="flex shrink-0">
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Edit ${name}`}
          onClick={onEdit}
        >
          <EditIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Delete ${name}`}
          onClick={onDelete}
        >
          <DeleteIcon />
        </Button>
      </div>
    </li>
  );
}

function Rules({ rules }: { rules: Rule[] }) {
  const { tables, columns } = useWorkspace();
  const { editRule, setRuleEnabled, deleteRule } = useAlerts();

  if (rules.length === 0) {
    return (
      <Empty
        title="No rules yet"
        action={
          <Button onClick={() => editRule()}>
            <AddIcon />
            New rule
          </Button>
        }
      >
        A rule watches one table and alerts you when a row starts to match your
        conditions, such as a number at or below a limit you choose, or a date
        that is near.
      </Empty>
    );
  }
  return (
    <ul className="divide-y border-y">
      {rules.map((rule) => {
        const table = tables.find((item) => item.id === rule.tableId);
        // A deleted table can be restored, so its rules wait out of sight.
        if (!table) return null;
        return (
          <Item
            key={rule.id}
            name={rule.name}
            leading={
              <Switch
                className="mt-0.5"
                aria-label={`Turn on ${rule.name}`}
                checked={rule.enabled}
                onCheckedChange={(enabled) => setRuleEnabled(rule, enabled)}
              />
            }
            onEdit={() => editRule(undefined, rule)}
            onDelete={() => deleteRule(rule)}
          >
            <p className="wrap-anywhere text-muted-foreground">
              {table.name}: {describeFilters(rule.filters, columns)}
            </p>
            {!ruleQuery(rule, columns) && (
              <p className="text-destructive">
                Needs fixing. A condition uses something that was deleted, so
                this rule isn&apos;t checked.
              </p>
            )}
          </Item>
        );
      })}
    </ul>
  );
}

const byTime = (a: Reminder, b: Reminder) =>
  Date.parse(a.dueAt ?? a.startAt) - Date.parse(b.dueAt ?? b.startAt);

function Reminders({ reminders }: { reminders: Reminder[] }) {
  const { tables } = useWorkspace();
  const { remind, editReminder, deleteReminder } = useAlerts();
  const { names, loaded } = useRowNames(
    reminders.flatMap(({ tableId, rowId }) =>
      tableId && rowId && tables.some((table) => table.id === tableId)
        ? [{ tableId, rowId }]
        : [],
    ),
  );

  if (reminders.length === 0) {
    return (
      <Empty
        title="No reminders yet"
        action={
          <Button onClick={() => remind()}>
            <AddIcon />
            New reminder
          </Button>
        }
      >
        Set a reminder for anything, once or on repeat. To tie one to a row,
        open that row&apos;s options in its table.
      </Empty>
    );
  }

  function about({ tableId, rowId }: Reminder) {
    if (!rowId) return null;
    const table = tables.find((item) => item.id === tableId);
    const name = names.get(rowId);
    if (table && name) {
      return (
        <Link
          href={`/app/tables/${table.id}?row=${rowId}`}
          className="rounded-sm wrap-anywhere text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {name} in {table.name}
        </Link>
      );
    }
    if (table && !loaded) return null;
    return (
      <p className="text-muted-foreground">
        The row it&apos;s about was deleted
      </p>
    );
  }

  const section = (title: string, items: Reminder[]) =>
    items.length > 0 && (
      <section>
        <h2 className="mb-2 font-medium">{title}</h2>
        <ul className="divide-y border-y">
          {items.map((item) => (
            <Item
              key={item.id}
              name={item.title}
              onEdit={() => editReminder(item)}
              onDelete={() => deleteReminder(item)}
            >
              <p className="text-muted-foreground">
                {formatMoment(item.dueAt ?? item.startAt)}
                {item.repeat !== "none" &&
                  `, ${repeatLabels[item.repeat].toLowerCase()}`}
              </p>
              {about(item)}
            </Item>
          ))}
        </ul>
      </section>
    );
  return (
    <div className="grid gap-8">
      {section("Upcoming", reminders.filter((item) => item.dueAt).sort(byTime))}
      {section(
        "Done",
        reminders.filter((item) => !item.dueAt).sort((a, b) => byTime(b, a)),
      )}
    </div>
  );
}
