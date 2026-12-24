import { ruleQuery } from "@/core/alerts";
import { localToday, nextDue } from "@/core/dates";
import type { Column, Notice, Reminder, Rule, Table } from "@/core/types";
import type { DataStore } from "@/data/store";

export type EngineState = {
  rules: Rule[];
  reminders: Reminder[];
  tables: Pick<Table, "id">[];
  columns: Column[];
};

type EngineOptions = {
  store: Pick<DataStore, "checkRule" | "fireReminder">;
  /** Read each time, so the engine never works from old definitions. */
  getState: () => EngineState;
  onNotice: (notice: Notice) => void;
  onReminderFired: (id: string, next: string | null) => void;
};

/** Edits often come in bursts, so a table is checked this long after one. */
export const settleTime = 1_000;
/** Timers stop while a device sleeps; this is how soon it catches up. */
export const tickTime = 60_000;

/**
 * Checks rules and fires reminders while the app is open. Failures are silent,
 * because the person didn't start any of this, and are retried on a later tick.
 */
export function createAlertEngine({
  store,
  getState,
  onNotice,
  onReminderFired,
}: EngineOptions) {
  const queue = new Set<string>();
  const failed = new Set<string>();
  const firing = new Set<string>();
  const changedTables = new Set<string>();
  let running = false;
  let stopped = false;
  let checkedOn = "";
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let tickTimer: ReturnType<typeof setTimeout> | undefined;

  async function check(id: string) {
    const { rules, tables, columns } = getState();
    const rule = rules.find((item) => item.id === id);
    if (!rule?.enabled) return;
    if (!tables.some((table) => table.id === rule.tableId)) return;
    const query = ruleQuery(rule, columns);
    if (!query) return;
    try {
      const notice = await store.checkRule(id, query);
      if (notice && !stopped) onNotice(notice);
    } catch {
      failed.add(id);
    }
  }

  /** One at a time; a rule added while it is being checked is checked again. */
  async function run() {
    if (running) return;
    running = true;
    while (!stopped) {
      const [id] = queue;
      if (id === undefined) break;
      queue.delete(id);
      failed.delete(id);
      await check(id);
    }
    running = false;
  }

  function enqueue(ids: Iterable<string>) {
    for (const id of ids) queue.add(id);
    void run();
  }

  function checkAll() {
    checkedOn = localToday();
    enqueue(getState().rules.map((rule) => rule.id));
  }

  async function fire(reminder: Reminder, due: string) {
    if (firing.has(reminder.id)) return;
    firing.add(reminder.id);
    const next = nextDue(reminder);
    try {
      const notice = await store.fireReminder(reminder.id, due, next);
      if (stopped) return;
      // Without a notice, another tab got there first and moved it on.
      onReminderFired(reminder.id, next);
      if (notice) onNotice(notice);
    } catch {
      // Still due, so the next tick tries again.
    } finally {
      firing.delete(reminder.id);
    }
  }

  /** Does whatever is due now, then waits for whatever is next. */
  function tick() {
    if (stopped) return;
    clearTimeout(tickTimer);
    if (checkedOn !== localToday()) checkAll();
    else if (failed.size > 0) enqueue([...failed]);

    const now = Date.now();
    let wait = tickTime;
    for (const reminder of getState().reminders) {
      if (!reminder.dueAt) continue;
      const due = Date.parse(reminder.dueAt);
      if (due > now) wait = Math.min(wait, due - now);
      else void fire(reminder, reminder.dueAt);
    }
    tickTimer = setTimeout(tick, wait);
  }

  return {
    tick,
    checkAll,
    checkRule: (id: string) => enqueue([id]),
    tableChanged(tableId: string) {
      changedTables.add(tableId);
      settleTimer ??= setTimeout(() => {
        settleTimer = undefined;
        const { rules } = getState();
        enqueue(
          rules
            .filter((rule) => changedTables.has(rule.tableId))
            .map((rule) => rule.id),
        );
        changedTables.clear();
      }, settleTime);
    },
    stop() {
      stopped = true;
      clearTimeout(settleTimer);
      clearTimeout(tickTimer);
    },
  };
}

export type AlertEngine = ReturnType<typeof createAlertEngine>;
