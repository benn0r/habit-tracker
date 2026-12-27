import type { Translator } from "./translator.ts";

type Schedule = { todoist_recurrence: string | null; override_type: string | null; override_count: number | null };

/** Todoist's own schedule text stays in the language it was written in. */
export function scheduleLabel({ t, plural }: Translator, habit: Schedule) {
  if (habit.override_type === "weekly") return plural("rhythm.weekly", habit.override_count ?? 1);
  if (habit.override_type === "interval") return plural("rhythm.interval", habit.override_count ?? 2);
  if (habit.override_type === "daily") return t("rhythm.daily");
  return habit.todoist_recurrence || t("habit.noRepeat");
}
