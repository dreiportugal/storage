"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";

import type { Notice, Reminder, Row, Rule, Table } from "@/core/types";
import { errorMessage, type AlertData, type RulePatch } from "@/data/store";
import { attempt, useWorkspace } from "@/features/workspace/workspace-provider";

import { countRows } from "./describe";
import { showOnDevice } from "./device-alerts";
import { createAlertEngine, type AlertEngine } from "./engine";
import { ReminderDialog } from "./reminder-dialog";
import { RuleDialog } from "./rule-dialog";

export type AlertActions = {
  /** Null until loaded, or when loading failed. */
  data: AlertData | null;
  problem: string | null;
  retry: () => void;
  /** Empty until loaded. */
  rules: Rule[];
  unread: number;
  /** Opens the dialog for a new rule on this table, or for the given rule. */
  editRule: (table?: Table, rule?: Rule) => void;
  /** Opens the dialog for a new reminder, about this row if given. */
  remind: (row?: Row) => void;
  editReminder: (reminder: Reminder) => void;
  setRuleEnabled: (rule: Rule, enabled: boolean) => void;
  deleteRule: (rule: Rule) => void;
  deleteReminder: (reminder: Reminder) => void;
  markRead: (noticeIds: string[]) => void;
  /** Marks a notice as read and goes to the rows it is about. */
  openNotice: (notice: Notice) => void;
};

const Context = createContext<AlertActions | null>(null);

export function useAlerts(): AlertActions {
  const value = use(Context);
  if (!value) throw new Error("useAlerts needs an AlertsProvider");
  return value;
}

/** Coming back to the tab after this long loads everything again. */
const awayTime = 5 * 60_000;

const noRules: Rule[] = [];
const without = <T extends { id: string }>(items: T[], id: string) =>
  items.filter((item) => item.id !== id);
const patched = <T extends { id: string }>(
  items: T[],
  id: string,
  patch: NoInfer<Partial<T>>,
): T[] => items.map((item) => (item.id === id ? { ...item, ...patch } : item));

export function AlertsProvider({ children }: { children: ReactNode }) {
  const { store, workspace, tables, columns, onRowsChanged } = useWorkspace();
  const workspaceId = workspace.id;
  const router = useRouter();
  const [data, setData] = useState<AlertData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [ruleDialog, setRuleDialog] = useState<{
    open: boolean;
    table?: Table;
    rule?: Rule;
  }>({ open: false });
  const [reminderDialog, setReminderDialog] = useState<{
    open: boolean;
    row?: Row;
    reminder?: Reminder;
  }>({ open: false });

  // The engine runs outside rendering, so it reads the newest state from refs.
  const engine = useRef<AlertEngine | null>(null);
  const alerts = useRef<AlertData | null>(null);
  const definitions = useRef({ tables, columns });
  useEffect(() => {
    definitions.current = { tables, columns };
  }, [tables, columns]);

  const change = useCallback((update: (now: AlertData) => AlertData) => {
    if (!alerts.current) return;
    alerts.current = update(alerts.current);
    setData(alerts.current);
  }, []);

  const load = useCallback(
    () =>
      store.loadAlerts(workspaceId).then(
        (loaded) => {
          alerts.current = loaded;
          setData(loaded);
          setProblem(null);
          engine.current?.checkAll();
          engine.current?.tick();
        },
        (error: unknown) => setProblem(errorMessage(error)),
      ),
    [store, workspaceId],
  );

  const markRead = useCallback(
    (ids: string[]) => {
      const unread = (alerts.current?.notices ?? [])
        .filter((notice) => ids.includes(notice.id) && !notice.readAt)
        .map((notice) => notice.id);
      if (unread.length === 0) return;
      const show = (readAt: string | null) =>
        change((now) => ({
          ...now,
          notices: now.notices.map((notice) =>
            unread.includes(notice.id) ? { ...notice, readAt } : notice,
          ),
        }));
      show(new Date().toISOString());
      void attempt(() => store.markRead(unread)).then((saved) => {
        if (!saved) show(null);
      });
    },
    [change, store],
  );

  const openNotice = useCallback(
    (notice: Notice) => {
      markRead([notice.id]);
      const { tableId, rowIds, ruleId } = notice;
      if (!definitions.current.tables.some((table) => table.id === tableId)) {
        return router.push("/app/alerts");
      }
      const query =
        rowIds.length === 1
          ? `?row=${rowIds[0]}`
          : ruleId
            ? `?rule=${ruleId}`
            : "";
      router.push(`/app/tables/${tableId}${query}`);
    },
    [markRead, router],
  );

  useEffect(() => {
    const current = createAlertEngine({
      store,
      getState: () => ({
        ...definitions.current,
        rules: alerts.current?.rules ?? [],
        reminders: alerts.current?.reminders ?? [],
      }),
      onReminderFired: (id, dueAt) =>
        change((now) => ({
          ...now,
          reminders: patched(now.reminders, id, { dueAt }),
        })),
      onNotice(notice) {
        change((now) => ({
          ...now,
          notices: [notice, ...without(now.notices, notice.id)],
        }));
        const table = definitions.current.tables.find(
          (item) => item.id === notice.tableId,
        );
        const body = table
          ? `${countRows(notice.rowIds.length)} in ${table.name}`
          : "Reminder";
        toast(notice.title, {
          // An update to the same notice replaces its message.
          id: notice.id,
          description: body,
          duration: 10_000,
          action: { label: "Open", onClick: () => openNotice(notice) },
        });
        showOnDevice(notice.title, {
          id: notice.id,
          body,
          onOpen: () => openNotice(notice),
        });
      },
    });
    engine.current = current;
    void load();
    const stopListening = onRowsChanged(({ tableId }) =>
      current.tableChanged(tableId),
    );
    let hiddenAt = Date.now();
    const onVisibility = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (Date.now() - hiddenAt > awayTime) void load();
      else current.tick();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stopListening();
      current.stop();
      engine.current = null;
    };
  }, [store, change, load, onRowsChanged, openNotice]);

  const saveRule = useCallback(
    async (rule: Rule | null, input: Omit<Rule, "id" | "enabled">) => {
      const id = rule?.id ?? crypto.randomUUID();
      const patch: RulePatch = { name: input.name, filters: input.filters };
      const created: Rule = { ...input, id, enabled: true };
      const saved = await attempt(() =>
        rule
          ? store.updateRule(id, patch)
          : store.addRule(created, workspaceId),
      );
      if (!saved) return false;
      change((now) => ({
        ...now,
        rules: rule ? patched(now.rules, id, patch) : [...now.rules, created],
      }));
      engine.current?.checkRule(id);
      return true;
    },
    [change, store, workspaceId],
  );

  const saveReminder = useCallback(
    async (reminder: Reminder | null, input: Omit<Reminder, "id">) => {
      const next: Reminder = {
        ...input,
        id: reminder?.id ?? crypto.randomUUID(),
      };
      const saved = await attempt(() =>
        reminder
          ? store.updateReminder(reminder.id, input)
          : store.addReminder(next, workspaceId),
      );
      if (!saved) return false;
      change((now) => ({
        ...now,
        reminders: [...without(now.reminders, next.id), next],
      }));
      engine.current?.tick();
      return true;
    },
    [change, store, workspaceId],
  );

  const value = useMemo<AlertActions>(
    () => ({
      data,
      problem,
      retry: () => void load(),
      rules: data?.rules ?? noRules,
      unread: data?.notices.filter((notice) => !notice.readAt).length ?? 0,
      editRule: (table, rule) => setRuleDialog({ open: true, table, rule }),
      remind: (row) => setReminderDialog({ open: true, row }),
      editReminder: (reminder) => setReminderDialog({ open: true, reminder }),
      async setRuleEnabled(rule, enabled) {
        const show = (next: boolean) =>
          change((now) => ({
            ...now,
            rules: patched(now.rules, rule.id, { enabled: next }),
          }));
        show(enabled);
        if (!(await attempt(() => store.updateRule(rule.id, { enabled })))) {
          show(rule.enabled);
        } else if (enabled) engine.current?.checkRule(rule.id);
      },
      async deleteRule(rule) {
        const { id, name } = rule;
        if (!(await attempt(() => store.setRuleDeleted(id, true)))) return;
        change((now) => ({ ...now, rules: without(now.rules, id) }));
        toast(`Deleted ${name}`, {
          duration: 10_000,
          action: {
            label: "Undo",
            onClick: async () => {
              if (!(await attempt(() => store.setRuleDeleted(id, false)))) {
                return;
              }
              change((now) => ({
                ...now,
                rules: [...without(now.rules, id), rule],
              }));
              engine.current?.checkRule(id);
            },
          },
        });
      },
      async deleteReminder(reminder) {
        const { id, title } = reminder;
        if (!(await attempt(() => store.setReminderDeleted(id, true)))) return;
        change((now) => ({ ...now, reminders: without(now.reminders, id) }));
        toast(`Deleted ${title}`, {
          duration: 10_000,
          action: {
            label: "Undo",
            onClick: async () => {
              if (!(await attempt(() => store.setReminderDeleted(id, false)))) {
                return;
              }
              change((now) => ({
                ...now,
                reminders: [...without(now.reminders, id), reminder],
              }));
              engine.current?.tick();
            },
          },
        });
      },
      markRead,
      openNotice,
    }),
    [change, data, load, markRead, openNotice, problem, store],
  );

  return (
    <Context value={value}>
      {children}
      <RuleDialog
        {...ruleDialog}
        onOpenChange={(open) => setRuleDialog((now) => ({ ...now, open }))}
        onSave={saveRule}
      />
      <ReminderDialog
        {...reminderDialog}
        onOpenChange={(open) => setReminderDialog((now) => ({ ...now, open }))}
        onSave={saveReminder}
      />
    </Context>
  );
}
