import type { Database } from "better-sqlite3";
import { buildPeriods, rhythmFor, type HabitPeriodSource, type Period } from "./habit-periods.ts";
import { trackedStreak } from "./habit-status.ts";
import { parseManualCompletionInput } from "./manual-completions.ts";
import { localDate, parseVacationInput, type Vacation } from "./vacations.ts";

/** Sync imports two years of Todoist history, so older periods would wrongly look missed. */
const HISTORY_MONTHS = 24;

type HabitRow = HabitPeriodSource & {
  content: string;
  label_override: string | null;
  project_name: string | null;
};
type CompletionRow = { task_id: string; completed_at: string; manual_id: number | null };
type LocalCompletion = { habitId: string; date: string; manualId: number | null };
export type DateRange = { from?: string; to?: string };

/** An expected problem whose message may be shown to the client. */
export class HabitDataError extends Error {}

const dateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function shiftDays(date: string, days: number) {
  const result = localDate(date);
  result.setDate(result.getDate() + days);
  return dateKey(result);
}

function parseInput<T>(parse: () => T) {
  try {
    return parse();
  } catch (error) {
    throw new HabitDataError(error instanceof Error ? error.message : "Invalid input");
  }
}

/** One user's habit data, with days in the given time zone rather than the server's. */
export function createHabitData(db: Database, userId: string, timezone: string, now = () => new Date()) {
  const dayFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const today = () => dayFormat.format(now());
  // buildPeriods works in server-local time: noon keeps the intended calendar date.
  const atNoon = (date: string) => new Date(`${date}T12:00:00`);
  const earliest = () => {
    const date = localDate(today());
    date.setMonth(date.getMonth() - HISTORY_MONTHS);
    return dateKey(date);
  };

  function resolveRange({ from, to }: DateRange) {
    const end = to && to < today() ? to : today();
    const requested = from ?? shiftDays(end, -89);
    const start = requested < earliest() ? earliest() : requested;
    if (start > end) throw new HabitDataError("The range must start on or before its end and today");
    return { from: start, to: end };
  }

  const habitRows = () =>
    db.prepare("SELECT * FROM habits WHERE user_id=? AND active=1 ORDER BY content").all(userId) as HabitRow[];

  function selectHabits(habitId?: string) {
    const habits = habitRows();
    if (habitId === undefined) return habits;
    const habit = habits.find((item) => item.task_id === habitId);
    if (!habit) throw new HabitDataError("Habit not found");
    return [habit];
  }

  function allCompletions(): LocalCompletion[] {
    const rows = db
      .prepare(
        `SELECT task_id,completed_at,NULL AS manual_id FROM completions WHERE user_id=?
         UNION ALL SELECT task_id,completed_at,id FROM manual_completions WHERE user_id=?`,
      )
      .all(userId, userId) as CompletionRow[];
    return rows.map((row) => ({
      habitId: row.task_id,
      // Manual entries are stored as a local date without a time zone.
      date: row.manual_id === null ? dayFormat.format(new Date(row.completed_at)) : row.completed_at.slice(0, 10),
      manualId: row.manual_id,
    }));
  }

  const listVacations = () =>
    db
      .prepare("SELECT id,title,start_date,end_date FROM vacations WHERE user_id=? ORDER BY start_date DESC")
      .all(userId) as Vacation[];

  function periodsOf(habit: HabitRow, completions: LocalCompletion[], vacations: Vacation[]) {
    const rhythm = rhythmFor(habit);
    const days = rhythm.type === "weekly" ? 7 : rhythm.type === "interval" ? rhythm.count : 1;
    return buildPeriods(
      habit,
      completions
        .filter((item) => item.habitId === habit.task_id)
        .map((item) => ({ task_id: item.habitId, completed_at: `${item.date}T12:00:00` })),
      vacations,
      HISTORY_MONTHS,
      atNoon(today()),
    ).map((period) => describePeriod(period, days));
  }

  function describePeriod(period: Period, days: number) {
    const start = dateKey(period.date);
    return {
      start,
      end: shiftDays(start, days - 1),
      // "future" also covers the running period, which can still be completed.
      state: period.state === "future" ? ("open" as const) : period.state,
      completed: period.completed,
      target: period.target,
    };
  }

  const inRange = (range: { from: string; to: string }) => (period: { start: string }) =>
    period.start >= range.from && period.start <= range.to;

  const nameOf = (habit: HabitRow) => habit.label_override || habit.content;

  function describeHabit(habit: HabitRow) {
    const rhythm = rhythmFor(habit);
    return {
      id: habit.task_id,
      name: nameOf(habit),
      project: habit.project_name,
      rhythm:
        rhythm.type === "weekly"
          ? `${rhythm.count}x per week`
          : rhythm.type === "interval"
            ? `every ${rhythm.count} days`
            : "daily",
      todoist_recurrence: habit.todoist_recurrence,
      tracked_during_vacations: Boolean(habit.track_during_vacations),
      tracking_start_date: habit.tracking_start_date,
    };
  }

  function summarize(all: ReturnType<typeof periodsOf>, range: { from: string; to: string }) {
    const periods = all.filter(inRange(range));
    const done = periods.filter((period) => period.state === "done").length;
    const missed = periods.filter((period) => period.state === "miss").length;
    return {
      done_periods: done,
      missed_periods: missed,
      consistency_percent: done + missed ? Math.round((done / (done + missed)) * 100) : null,
      current_streak: trackedStreak(all.map((period) => (period.state === "open" ? "future" : period.state))),
      current_period: all.at(-1) ?? null,
    };
  }

  function listHabits(input: DateRange) {
    const range = resolveRange(input);
    const completions = allCompletions();
    const vacations = listVacations();
    const user = db.prepare("SELECT last_sync FROM users WHERE id=?").get(userId) as
      { last_sync: string | null } | undefined;
    return {
      today: today(),
      timezone,
      last_todoist_sync: user?.last_sync ?? null,
      ...range,
      habits: habitRows().map((habit) => ({
        ...describeHabit(habit),
        ...summarize(periodsOf(habit, completions, vacations), range),
      })),
    };
  }

  function habitHistory(habitId: string, input: DateRange) {
    const range = resolveRange(input);
    const [habit] = selectHabits(habitId);
    const periods = periodsOf(habit, allCompletions(), listVacations());
    return {
      ...describeHabit(habit),
      ...range,
      ...summarize(periods, range),
      periods: periods.filter(inRange(range)),
    };
  }

  function listMissed(input: DateRange & { habitId?: string }) {
    const range = resolveRange(input);
    const completions = allCompletions();
    const vacations = listVacations();
    const missed = selectHabits(input.habitId).flatMap((habit) =>
      periodsOf(habit, completions, vacations)
        .filter(inRange(range))
        .filter((period) => period.state === "miss")
        .map(({ start, end, completed, target }) => ({
          habit_id: habit.task_id,
          habit: nameOf(habit),
          start,
          end,
          completed,
          target,
        })),
    );
    return { ...range, missed: missed.sort((left, right) => right.start.localeCompare(left.start)) };
  }

  function listCompletions(input: DateRange & { habitId?: string; manualOnly?: boolean }) {
    const range = resolveRange(input);
    const names = new Map(selectHabits(input.habitId).map((habit) => [habit.task_id, nameOf(habit)]));
    return {
      ...range,
      completions: allCompletions()
        .filter((item) => names.has(item.habitId) && item.date >= range.from && item.date <= range.to)
        .filter((item) => !input.manualOnly || item.manualId !== null)
        .sort((left, right) => right.date.localeCompare(left.date))
        .map((item) => ({
          habit_id: item.habitId,
          habit: names.get(item.habitId),
          date: item.date,
          source: item.manualId === null ? "todoist" : "manual",
          ...(item.manualId === null ? {} : { entry_id: item.manualId }),
        })),
    };
  }

  function addCheckin(habitId: string, date: string) {
    const entry = parseInput(() => parseManualCompletionInput({ date }));
    if (entry.date > today()) throw new HabitDataError("The date is in the future");
    const [habit] = selectHabits(habitId);
    const result = db
      .prepare("INSERT INTO manual_completions(user_id,task_id,completed_at) VALUES(?,?,?)")
      .run(userId, habitId, entry.completedAt);
    const period = periodsOf(habit, allCompletions(), listVacations()).find(
      (item) => item.start <= entry.date && item.end >= entry.date,
    );
    return {
      entry_id: Number(result.lastInsertRowid),
      habit: nameOf(habit),
      date: entry.date,
      period: period ?? null,
    };
  }

  function deleteCheckin(entryId: number) {
    const result = db.prepare("DELETE FROM manual_completions WHERE id=? AND user_id=?").run(entryId, userId);
    if (!result.changes) throw new HabitDataError("Manual entry not found");
    return { deleted: entryId };
  }

  function addVacation(input: { title: string; startDate: string; endDate: string }) {
    const vacation = parseInput(() => parseVacationInput(input));
    const result = db
      .prepare("INSERT INTO vacations(user_id,title,start_date,end_date) VALUES(?,?,?,?)")
      .run(userId, vacation.title, vacation.startDate, vacation.endDate);
    return getVacation(Number(result.lastInsertRowid));
  }

  function getVacation(id: number) {
    const vacation = listVacations().find((item) => item.id === id);
    if (!vacation) throw new HabitDataError("Vacation not found");
    return vacation;
  }

  function updateVacation(id: number, changes: { title?: string; startDate?: string; endDate?: string }) {
    const current = getVacation(id);
    const vacation = parseInput(() =>
      parseVacationInput({
        title: changes.title ?? current.title,
        startDate: changes.startDate ?? current.start_date,
        endDate: changes.endDate ?? current.end_date,
      }),
    );
    db.prepare("UPDATE vacations SET title=?,start_date=?,end_date=? WHERE id=? AND user_id=?").run(
      vacation.title,
      vacation.startDate,
      vacation.endDate,
      id,
      userId,
    );
    return getVacation(id);
  }

  function deleteVacation(id: number) {
    const vacation = getVacation(id);
    db.prepare("DELETE FROM vacations WHERE id=? AND user_id=?").run(id, userId);
    return { deleted: vacation };
  }

  return {
    listHabits,
    habitHistory,
    listMissed,
    listCompletions,
    listVacations,
    addCheckin,
    deleteCheckin,
    addVacation,
    updateVacation,
    deleteVacation,
  };
}
