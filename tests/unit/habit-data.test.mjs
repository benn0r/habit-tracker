import assert from "node:assert/strict";
import test from "node:test";

process.env.SQLITE_PATH = ":memory:";
const { getDb } = await import("../../lib/db.ts");
const { createHabitData } = await import("../../lib/habit-data.ts");

const db = getDb();
db.prepare("INSERT INTO users(id,name,access_token) VALUES('u1','One','x'),('u2','Two','y')").run();
const addHabit = db.prepare(
  "INSERT INTO habits(user_id,task_id,content,todoist_recurrence,tracking_start_date,project_name) VALUES(?,?,?,?,?,?)",
);
addHabit.run("u1", "read", "Read", "every day", "2026-07-20", "Home");
addHabit.run("u1", "sport", "Sport", "every week", "2026-07-06", "Home");
addHabit.run("u2", "other", "Other", "every day", null, "Home");
const complete = db.prepare("INSERT INTO completions(user_id,task_id,completed_at,completion_id) VALUES(?,?,?,?)");
// 23:30 UTC on the 21st is already the 22nd in Zurich.
complete.run("u1", "read", "2026-07-21T23:30:00Z", "c1");
complete.run("u1", "sport", "2026-07-08T10:00:00Z", "c2");

const now = () => new Date("2026-07-24T10:00:00Z");
const data = createHabitData(db, "u1", "Europe/Zurich", now);
const starts = (habitId) => data.listMissed({ habitId }).missed.map((item) => item.start);

test("judges days in the user's time zone", () => {
  assert.deepEqual(starts("read"), ["2026-07-23", "2026-07-21", "2026-07-20"]);
  assert.deepEqual(
    createHabitData(db, "u1", "UTC", now)
      .listMissed({ habitId: "read" })
      .missed.map((m) => m.start),
    ["2026-07-23", "2026-07-22", "2026-07-20"],
  );
});

test("summarizes habits and leaves the running period open", () => {
  const { habits, today } = data.listHabits({});
  assert.equal(today, "2026-07-24");
  assert.deepEqual(
    habits.map((habit) => habit.id),
    ["read", "sport"],
  );
  assert.equal(habits[0].consistency_percent, 25);
  assert.equal(habits[0].current_period.state, "open");
  assert.deepEqual([habits[1].done_periods, habits[1].missed_periods], [1, 1]);
  assert.deepEqual(data.listMissed({ habitId: "sport" }).missed[0], {
    habit_id: "sport",
    habit: "Sport",
    start: "2026-07-13",
    end: "2026-07-19",
    completed: 0,
    target: 1,
  });
});

test("adds and deletes a missed check-in", () => {
  const entry = data.addCheckin("sport", "2026-07-15");
  assert.equal(entry.period.state, "done");
  assert.deepEqual(starts("sport"), []);
  assert.deepEqual(
    data.listCompletions({ manualOnly: true }).completions.map((item) => item.entry_id),
    [entry.entry_id],
  );
  assert.throws(() => createHabitData(db, "u2", "UTC", now).deleteCheckin(entry.entry_id), /not found/);
  data.deleteCheckin(entry.entry_id);
  assert.deepEqual(starts("sport"), ["2026-07-13"]);
  assert.throws(() => data.addCheckin("sport", "2026-07-25"), /future/);
  assert.throws(() => data.addCheckin("other", "2026-07-20"), /Habit not found/);
});

test("adds, changes and deletes vacations", () => {
  const vacation = data.addVacation({ title: "Sea", startDate: "2026-07-20", endDate: "2026-07-21" });
  assert.deepEqual(starts("read"), ["2026-07-23"]);
  assert.equal(data.updateVacation(vacation.id, { endDate: "2026-07-23" }).title, "Sea");
  assert.deepEqual(starts("read"), []);
  assert.throws(() => data.updateVacation(vacation.id, { endDate: "2026-07-01" }), /on or after/);
  const other = createHabitData(db, "u2", "UTC", now);
  assert.throws(() => other.updateVacation(vacation.id, { title: "Mine" }), /not found/);
  assert.throws(() => other.deleteVacation(vacation.id), /not found/);
  data.deleteVacation(vacation.id);
  assert.deepEqual(data.listVacations(), []);
});

test("rejects reversed ranges and limits history", () => {
  assert.throws(() => data.listHabits({ from: "2026-07-10", to: "2026-07-01" }), /range/);
  assert.equal(data.listHabits({ from: "2010-01-01" }).from, "2024-07-24");
});
