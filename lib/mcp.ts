import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Database } from "better-sqlite3";
import { z } from "zod";
import { createHabitData, HabitDataError } from "./habit-data.ts";
import { WRITE_SCOPE, type Grant } from "./oauth.ts";
import { localDate } from "./vacations.ts";

const INSTRUCTIONS =
  "The user's habits, imported from recurring Todoist tasks, and how consistently they keep them. Each habit is " +
  "judged per period (a day, a Monday-to-Sunday week or an interval of days): done, miss, open (still running), " +
  "vacation (not counted) or before_start. Dates are YYYY-MM-DD in the user's time zone; ranges default to the " +
  "last 90 days and reach back at most two years. Call list_habits first to learn habit IDs. If the user did a " +
  "habit but forgot to tick it off, add_missed_checkin records it here, not in Todoist. Vacations pause habits " +
  "that are not tracked during vacations. Ask before deleting.";

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine((value) => {
    const parsed = localDate(value);
    return parsed.getMonth() + 1 === Number(value.slice(5, 7)) && parsed.getDate() === Number(value.slice(8));
  }, "Not a valid calendar date");
const id = z.number().int().positive();
const range = {
  from: date.optional().describe("First day, default 89 days before the end"),
  to: date.optional().describe("Last day, default today"),
};
const habitId = z.string().describe("Habit ID from list_habits");

/** A server for one request, limited to the tools its connection was granted. */
export function createMcpServer(db: Database, grant: Grant, onCall?: (tool: string, ok: boolean) => void) {
  const server = new McpServer({ name: "habit-tracker", version: "1.0.0" }, { instructions: INSTRUCTIONS });
  const data = createHabitData(db, grant.user_id, grant.timezone);

  function tool<Shape extends z.ZodRawShape>(
    name: string,
    description: string,
    shape: Shape,
    annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean },
    run: (args: z.infer<z.ZodObject<Shape>>) => unknown,
  ) {
    const inputSchema: z.ZodObject<z.ZodRawShape> = z.object(shape);
    server.registerTool(
      name,
      { description, inputSchema, annotations: { openWorldHint: false, ...annotations } },
      async (args) => {
        try {
          // The SDK has already validated the arguments against inputSchema.
          const result = run(args as z.infer<z.ZodObject<Shape>>);
          onCall?.(name, true);
          return { content: [{ type: "text", text: JSON.stringify(result) }] };
        } catch (error) {
          if (!(error instanceof HabitDataError)) console.error(`MCP tool ${name} failed`, error);
          onCall?.(name, false);
          const text = error instanceof HabitDataError ? error.message : "Internal error";
          return { content: [{ type: "text", text }], isError: true };
        }
      },
    );
  }

  const read = { readOnlyHint: true };
  tool(
    "list_habits",
    "All active habits with rhythm, settings, consistency, missed periods and current streak.",
    range,
    read,
    (args) => data.listHabits(args),
  );
  tool(
    "get_habit_history",
    "One habit with the state of every period in the range.",
    { habit_id: habitId, ...range },
    read,
    (args) => data.habitHistory(args.habit_id, args),
  );
  tool(
    "list_missed_periods",
    "Missed periods of all habits or one habit, newest first.",
    { habit_id: habitId.optional(), ...range },
    read,
    (args) => data.listMissed({ ...args, habitId: args.habit_id }),
  );
  tool(
    "list_completions",
    "Completions of active habits, newest first. Manual check-ins have an entry_id.",
    { habit_id: habitId.optional(), manual_only: z.boolean().optional(), ...range },
    read,
    (args) => data.listCompletions({ ...args, habitId: args.habit_id, manualOnly: args.manual_only }),
  );
  tool("list_vacations", "All vacations, newest first. Dates are inclusive.", {}, read, () => ({
    vacations: data.listVacations(),
  }));

  if (!grant.scope.split(" ").includes(WRITE_SCOPE)) return server;

  const add = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
  const remove = { readOnlyHint: false, destructiveHint: true, idempotentHint: true };
  tool(
    "add_missed_checkin",
    "Record that a habit was done on a day although it was not ticked off. Every call adds one completion, so do " +
      "not repeat it for the same day. Returns the resulting state of the period.",
    { habit_id: habitId, date: date.describe("Day the habit was done, not in the future") },
    add,
    (args) => data.addCheckin(args.habit_id, args.date),
  );
  tool(
    "delete_missed_checkin",
    "Delete a manual check-in by its entry_id. Completions from Todoist cannot be deleted.",
    { entry_id: id },
    remove,
    (args) => data.deleteCheckin(args.entry_id),
  );
  tool(
    "add_vacation",
    "Add a vacation. Dates are inclusive.",
    { title: z.string(), start_date: date, end_date: date },
    add,
    (args) => data.addVacation({ title: args.title, startDate: args.start_date, endDate: args.end_date }),
  );
  tool(
    "update_vacation",
    "Change a vacation's title or dates; omitted fields stay as they are.",
    { vacation_id: id, title: z.string().optional(), start_date: date.optional(), end_date: date.optional() },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    (args) =>
      data.updateVacation(args.vacation_id, {
        title: args.title,
        startDate: args.start_date,
        endDate: args.end_date,
      }),
  );
  tool("delete_vacation", "Delete a vacation.", { vacation_id: id }, remove, (args) =>
    data.deleteVacation(args.vacation_id),
  );
  return server;
}
