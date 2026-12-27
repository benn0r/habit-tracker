"use client";

import { FormEvent, useEffect, useState } from "react";
import { scheduleLabel } from "@/lib/i18n/habits";
import { localDate, type Vacation } from "@/lib/vacations";
import Icon from "@/app/Icon";
import { useI18n } from "@/app/I18nProvider";
import SiteFooter from "@/app/SiteFooter";

type Habit = {
  task_id: string;
  content: string;
  label_override: string | null;
  todoist_recurrence: string | null;
  override_type: string | null;
  override_count: number | null;
  track_during_vacations: number;
};
type VacationData = { vacations: Vacation[]; habits: Habit[]; user: { name: string; email: string; avatar?: string } };

const displayLabel = (habit: Habit) => habit.label_override || habit.content;

export default function Vacations() {
  const i18n = useI18n();
  const { t, date } = i18n;
  const [data, setData] = useState<VacationData | null>(null);
  const [title, setTitle] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const load = () =>
    fetch("/api/vacations")
      .then((response) => response.json())
      .then(setData);
  useEffect(() => {
    load();
  }, []);

  async function addVacation(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const response = await fetch("/api/vacations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, startDate, endDate }),
    });
    if (!response.ok) {
      setError(t("vacations.invalid"));
      setSaving(false);
      return;
    }
    setTitle("");
    setStartDate("");
    setEndDate("");
    await load();
    setSaving(false);
  }

  async function removeVacation(id: number) {
    await fetch(`/api/vacations/${id}`, { method: "DELETE" });
    await load();
  }

  async function setHabitTracking(habit: Habit, checked: boolean) {
    await fetch(`/api/habits/${encodeURIComponent(habit.task_id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trackDuringVacations: checked }),
    });
    setData(
      (current) =>
        current && {
          ...current,
          habits: current.habits.map((item) =>
            item.task_id === habit.task_id ? { ...item, track_during_vacations: checked ? 1 : 0 } : item,
          ),
        },
    );
  }

  async function sync() {
    setSyncing(true);
    try {
      await fetch("/api/sync", { method: "POST" });
      await load();
    } finally {
      setSyncing(false);
    }
  }

  const initials =
    data?.user?.name
      .split(" ")
      .map((part) => part[0])
      .join("")
      .slice(0, 2) || "";
  return (
    <main className="shell vacation-shell">
      <aside className={menuOpen ? "menu-open" : ""}>
        <div className="side-head">
          <a className="brand" href="/app">
            <img className="brand-logo" src="/icons/favicon-rounded-192.png" alt="" width="34" height="34" /> Habit
            Tracker
          </a>
          <button
            className="menu-toggle"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-label={t("nav.toggle")}
          >
            <span />
            <span />
            <span />
          </button>
        </div>
        <div className="side-content">
          <div className="side-label">{t("nav.yourHabits")}</div>
          <div className="habit-nav">
            <a className="side-habit-link" href="/app">
              <span className="habit-icon overview-icon">
                <Icon name="grid" />
              </span>
              <span>
                <strong>{t("nav.allHabits")}</strong>
                <small>{t("nav.overview")}</small>
              </span>
            </a>
            {data?.habits.map((habit) => (
              <a
                className="side-habit-link"
                key={habit.task_id}
                href={`/app?habit=${encodeURIComponent(habit.task_id)}`}
              >
                <span className="habit-icon habit-dot" aria-hidden="true" />
                <span>
                  <strong>{displayLabel(habit)}</strong>
                  <small>{scheduleLabel(i18n, habit)}</small>
                </span>
              </a>
            ))}
          </div>
          <a className="vacations-link active" href="/app/vacations">
            <span>
              <Icon name="sun" />
            </span>
            <span>
              <strong>{t("nav.vacations")}</strong>
              <small>{t("nav.vacationsNote")}</small>
            </span>
          </a>
          <a className="vacations-link" href="/app/connections">
            <span>
              <Icon name="plug" />
            </span>
            <span>
              <strong>{t("nav.apps")}</strong>
              <small>{t("nav.appsNote")}</small>
            </span>
          </a>
          <button className="sync" onClick={sync} disabled={syncing}>
            <Icon name="sync" className={syncing ? "spin" : ""} /> {syncing ? t("sync.busy") : t("sync.button")}
          </button>
          {data?.user && (
            <div className="profile">
              <div className="avatar">{data.user.avatar ? <img src={data.user.avatar} alt="" /> : initials}</div>
              <span>
                <strong>{data.user.name}</strong>
                <small>{data.user.email}</small>
              </span>
              <form action="/api/auth/logout" method="post">
                <button title={t("nav.logout")} aria-label={t("nav.logout")}>
                  <Icon name="logout" />
                </button>
              </form>
            </div>
          )}
        </div>
      </aside>
      <section className="vacation-content">
        <header>
          <h1>{t("nav.vacations")}</h1>
          <p>{t("vacations.intro")}</p>
        </header>
        <div className="vacation-layout">
          <form className="vacation-form" onSubmit={addVacation}>
            <h2>{t("vacations.plan")}</h2>
            <label>
              {t("vacations.name")}
              <input
                aria-label={t("vacations.nameInput")}
                maxLength={80}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={t("vacations.placeholder")}
                required
              />
            </label>
            <div>
              <label>
                {t("vacations.from")}
                <input
                  aria-label={t("vacations.fromInput")}
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                  required
                />
              </label>
              <label>
                {t("vacations.to")}
                <input
                  aria-label={t("vacations.toInput")}
                  type="date"
                  min={startDate}
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                  required
                />
              </label>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button primary" disabled={saving}>
              {saving ? t("vacations.saving") : t("vacations.add")}
            </button>
          </form>
          <section className="vacation-list">
            <div className="section-heading">
              <h2>{t("vacations.list")}</h2>
              <small>{t("vacations.inclusive")}</small>
            </div>
            {!data ? (
              <p className="muted">{t("vacations.loading")}</p>
            ) : data.vacations.length ? (
              data.vacations.map((vacation) => (
                <article key={vacation.id}>
                  <div className="vacation-icon">
                    <Icon name="sun" />
                  </div>
                  <div>
                    <strong>{vacation.title}</strong>
                    <small>
                      {date(localDate(vacation.start_date))} – {date(localDate(vacation.end_date))}
                    </small>
                  </div>
                  <button
                    onClick={() => removeVacation(vacation.id)}
                    aria-label={t("vacations.delete", { title: vacation.title })}
                  >
                    <Icon name="close" />
                  </button>
                </article>
              ))
            ) : (
              <div className="vacation-empty">
                <strong>{t("vacations.empty")}</strong>
                <small>{t("vacations.emptyNote")}</small>
              </div>
            )}
          </section>
        </div>
        <section className="vacation-habits">
          <div className="section-heading">
            <h2>{t("vacations.habitsTitle")}</h2>
            <p>{t("vacations.habitsText")}</p>
          </div>
          <div className="vacation-habit-list">
            {data?.habits.map((habit) => (
              <label key={habit.task_id}>
                <span className="habit-icon habit-dot" aria-hidden="true" />
                <span>
                  <strong>{displayLabel(habit)}</strong>
                  <small>{t(habit.track_during_vacations ? "vacations.tracked" : "vacations.paused")}</small>
                </span>
                <span className="toggle">
                  <input
                    type="checkbox"
                    aria-label={t("vacations.toggle", { habit: displayLabel(habit) })}
                    checked={Boolean(habit.track_during_vacations)}
                    onChange={(event) => setHabitTracking(habit, event.target.checked)}
                  />
                  <span />
                </span>
              </label>
            ))}
          </div>
        </section>
        <SiteFooter />
      </section>
    </main>
  );
}
