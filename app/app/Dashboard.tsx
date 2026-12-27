"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { periodTones, trackedStreak } from "@/lib/habit-status";
import { buildPeriods, rhythmFor, startOfDay, type Completion, type Period, type Rhythm } from "@/lib/habit-periods";
import { scheduleLabel } from "@/lib/i18n/habits";
import type { TextKey } from "@/lib/i18n/translator";
import { localDate, type Vacation } from "@/lib/vacations";
import { useI18n } from "@/app/I18nProvider";
import Icon, { type IconName } from "@/app/Icon";
import { rich } from "@/app/rich";
import SiteFooter from "@/app/SiteFooter";

type Habit = {
  task_id: string;
  content: string;
  todoist_recurrence: string | null;
  label_override: string | null;
  override_type: string | null;
  override_count: number | null;
  override_period: string | null;
  track_during_vacations: number;
  tracking_start_date: string | null;
  project_name: string;
  color: string;
};
type Data = {
  user: { name: string; email: string; avatar?: string; last_sync?: string };
  habits: Habit[];
  completions: Completion[];
  manual_completions?: (Completion & { id: number; entry_date: string })[];
  vacations: Vacation[];
};
type View = "heatmap" | "trend" | "history";
type Range = "30d" | "90d" | "6m" | "ytd" | "12m";
type SyncResponse = { code?: string; error?: string };
type Direction = "improving" | "declining" | "steady";
const ALL_HABITS = "all";
const LAST_APP_VISIT_KEY = "habit-tracker:last-app-visit";
const AUTO_SYNC_AFTER_MS = 4 * 60 * 60 * 1000;
const WEEKLY_OPTIONS = [1, 2, 3, 4, 5, 6];
const RANGES: Range[] = ["30d", "90d", "6m", "ytd", "12m"];
const TREND_ICONS: Record<Direction, IconName> = { improving: "up", declining: "down", steady: "steady" };
const stabilityKey = (value: number): TextKey =>
  value >= 80 ? "stability.high" : value >= 60 ? "stability.medium" : "stability.low";
const signed = (value: number) => `${value > 0 ? "+" : ""}${value}`;

const displayLabel = (habit: Habit) => habit.label_override || habit.content;

const periodClass = (period: Period, tone: string) =>
  period.state === "vacation" || period.state === "before_start" ? "untracked" : tone;

export default function Dashboard() {
  const i18n = useI18n();
  const { t, plural, date, locale } = i18n;
  const [data, setData] = useState<Data | null>(null);
  const [selected, setSelected] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [settings, setSettings] = useState(false);
  const [labelOverride, setLabelOverride] = useState("");
  const [trackingStartDate, setTrackingStartDate] = useState("");
  const [manualDate, setManualDate] = useState("");
  const [manualSaving, setManualSaving] = useState(false);
  const [manualDeleting, setManualDeleting] = useState<number | null>(null);
  const [manualError, setManualError] = useState("");
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);
  const habitContextLabel = (item: Habit) =>
    item.project_name.trim().toLowerCase() === "inbox"
      ? scheduleLabel(i18n, item)
      : `${item.project_name} · ${scheduleLabel(i18n, item)}`;
  const unitOf = ({ type, count: days }: Rhythm, count: number) =>
    plural(type === "weekly" ? "unit.week" : type === "interval" ? "unit.period" : "unit.day", count, { days });
  const [periodTooltip, setPeriodTooltip] = useState<{ title: string; detail: string; x: number; y: number } | null>(
    null,
  );
  const heatmap = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [view, setView] = useState<View>("heatmap");
  const [range, setRange] = useState<Range>("90d");
  const habit = data?.habits.find((h) => h.task_id === selected);
  const isOverview = selected === ALL_HABITS;
  const load = () =>
    fetch("/api/dashboard")
      .then((r) => r.json())
      .then((d) => {
        setData(d);
        setSelected((current) => {
          const requested = new URLSearchParams(window.location.search).get("habit");
          return (
            current ||
            (requested && (requested === ALL_HABITS || d.habits?.some((h: Habit) => h.task_id === requested))
              ? requested
              : ALL_HABITS)
          );
        });
      });
  const requestSync = async () => {
    const response = await fetch("/api/sync", { method: "POST" });
    const result = (await response.json().catch(() => ({}))) as SyncResponse;
    if (response.status === 401 && result.code === "TODOIST_REAUTH_REQUIRED") {
      window.location.assign("/api/auth/login");
      return false;
    }
    if (!response.ok) throw new Error(result.error || "Sync failed");
    return true;
  };
  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const requestedRange = searchParams.get("range");
    // The URL is external state and must be applied once after client hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (RANGES.some((option) => option === requestedRange)) setRange(requestedRange as Range);
    const now = Date.now();
    const previousVisit = Number(window.localStorage.getItem(LAST_APP_VISIT_KEY));
    window.localStorage.setItem(LAST_APP_VISIT_KEY, String(now));
    const autoSync = Number.isFinite(previousVisit) && previousVisit > 0 && now - previousVisit > AUTO_SYNC_AFTER_MS;
    load();
    if (searchParams.get("sync") !== "1" && !autoSync) return;
    setSyncing(true);
    requestSync()
      .then((synced) => {
        if (synced) return load();
      })
      .finally(() => {
        setSyncing(false);
        const url = new URL(window.location.href);
        url.searchParams.delete("sync");
        window.history.replaceState({}, "", url);
      });
  }, []);
  useEffect(() => {
    if (!selected) return;
    const url = new URL(window.location.href);
    url.searchParams.set("habit", selected);
    window.history.replaceState({}, "", url);
  }, [selected]);
  useEffect(() => {
    if (!data) return;
    const restoreSelection = () => {
      const requested = new URLSearchParams(window.location.search).get("habit");
      setSelected(
        requested && (requested === ALL_HABITS || data.habits.some((h) => h.task_id === requested))
          ? requested
          : ALL_HABITS,
      );
      setMenuOpen(false);
      setSettings(false);
      setManualDate("");
      setManualError("");
    };
    window.addEventListener("popstate", restoreSelection);
    return () => window.removeEventListener("popstate", restoreSelection);
  }, [data]);
  useEffect(() => {
    if (!isOverview) return;
    const url = new URL(window.location.href);
    url.searchParams.set("range", range);
    window.history.replaceState({}, "", url);
  }, [range, isOverview]);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timeout);
  }, [toast]);
  // Where the year does not fit, start at today.
  useEffect(() => {
    if (heatmap.current) heatmap.current.scrollLeft = heatmap.current.scrollWidth;
  }, [selected, view, data]);
  const allCompletions = useMemo(() => [...(data?.completions || []), ...(data?.manual_completions || [])], [data]);
  const manualEntries = useMemo(
    () =>
      (data?.manual_completions || [])
        .filter((entry) => entry.task_id === habit?.task_id)
        .sort((left, right) => right.entry_date.localeCompare(left.entry_date) || right.id - left.id),
    [data, habit],
  );
  const periods = useMemo(
    () => (habit && data ? buildPeriods(habit, allCompletions, data.vacations || []) : []),
    [habit, data, allCompletions],
  );
  const tones = useMemo(() => periodTones(periods.map((period) => period.state)), [periods]);
  const rhythm = habit ? rhythmFor(habit) : { type: "daily" as const, count: 1 };
  const elapsed = periods.filter((d) => d.state === "done" || d.state === "miss");
  const completed = elapsed.filter((d) => d.state === "done").length;
  const score = elapsed.length ? Math.round((completed / elapsed.length) * 100) : 0;
  const streak = trackedStreak(periods.map((period) => period.state));
  const detailAnalytics = useMemo(() => {
    if (!habit || !data)
      return {
        trend: [0],
        direction: "steady" as Direction,
        delta: 0,
        stability: 100,
        previousScore: null as number | null,
        comparison: null as number | null,
      };
    const cutoff = startOfDay(new Date());
    cutoff.setFullYear(cutoff.getFullYear() - 1);
    cutoff.setDate(cutoff.getDate() + 1);
    const previousCutoff = new Date(cutoff);
    previousCutoff.setFullYear(previousCutoff.getFullYear() - 1);
    const all = buildPeriods(habit, allCompletions, data.vacations || [], 24);
    const current = all.filter(
      (period) => period.date >= cutoff && (period.state === "done" || period.state === "miss"),
    );
    const previous = all.filter(
      (period) =>
        period.date >= previousCutoff && period.date < cutoff && (period.state === "done" || period.state === "miss"),
    );
    const bucketCount = Math.min(10, Math.max(1, current.length));
    const trend = Array.from({ length: bucketCount }, (_, index) => {
      const start = Math.floor((index * current.length) / bucketCount);
      const end = Math.floor(((index + 1) * current.length) / bucketCount);
      const bucket = current.slice(start, end);
      return bucket.length
        ? Math.round((bucket.filter((period) => period.state === "done").length / bucket.length) * 100)
        : 0;
    });
    const edgeSize = Math.min(2, Math.max(1, Math.floor(trend.length / 2)));
    const early = trend.slice(0, edgeSize).reduce((sum, value) => sum + value, 0) / edgeSize;
    const recent = trend.slice(-edgeSize).reduce((sum, value) => sum + value, 0) / edgeSize;
    const delta = Math.round(recent - early);
    const direction: Direction = delta > 5 ? "improving" : delta < -5 ? "declining" : "steady";
    const mean = trend.reduce((sum, value) => sum + value, 0) / trend.length;
    const deviation = Math.sqrt(trend.reduce((sum, value) => sum + (value - mean) ** 2, 0) / trend.length);
    const stability = Math.max(0, Math.round(100 - deviation));
    const previousHits = previous.filter((period) => period.state === "done").length;
    const previousScore = previous.length ? Math.round((previousHits / previous.length) * 100) : null;
    return {
      trend,
      direction,
      delta,
      stability,
      previousScore,
      comparison: previousScore === null ? null : score - previousScore,
    };
  }, [habit, data, score, allCompletions]);
  const monthly = useMemo(() => {
    const result: { key: string; label: string; hit: number; total: number; score: number }[] = [];
    for (const period of elapsed) {
      const key = `${period.date.getFullYear()}-${period.date.getMonth()}`;
      let month = result.find((item) => item.key === key);
      if (!month) {
        month = {
          key,
          label: period.date.toLocaleDateString(locale, { month: "short" }),
          hit: 0,
          total: 0,
          score: 0,
        };
        result.push(month);
      }
      month.total++;
      if (period.state === "done") month.hit++;
      month.score = Math.round((month.hit / month.total) * 100);
    }
    return result.slice(-12);
  }, [elapsed, locale]);
  const summaries = useMemo(
    () =>
      data?.habits.map((item) => {
        const today = startOfDay(new Date());
        const dashboardCutoff = new Date(today);
        if (range === "30d") dashboardCutoff.setDate(dashboardCutoff.getDate() - 29);
        if (range === "90d") dashboardCutoff.setDate(dashboardCutoff.getDate() - 89);
        if (range === "6m") dashboardCutoff.setMonth(dashboardCutoff.getMonth() - 6);
        if (range === "ytd") dashboardCutoff.setMonth(0, 1);
        if (range === "12m") dashboardCutoff.setFullYear(dashboardCutoff.getFullYear() - 1);
        const previousCutoff = new Date(dashboardCutoff);
        if (range === "30d") previousCutoff.setDate(previousCutoff.getDate() - 30);
        if (range === "90d") previousCutoff.setDate(previousCutoff.getDate() - 90);
        if (range === "6m") previousCutoff.setMonth(previousCutoff.getMonth() - 6);
        if (range === "ytd")
          previousCutoff.setDate(
            previousCutoff.getDate() - (Math.floor((today.getTime() - dashboardCutoff.getTime()) / 86400000) + 1),
          );
        if (range === "12m") previousCutoff.setFullYear(previousCutoff.getFullYear() - 1);
        const allPeriods = buildPeriods(item, allCompletions, data.vacations || [], 24);
        const itemPeriods = allPeriods.filter((period) => period.date >= dashboardCutoff);
        const itemElapsed = itemPeriods.filter((period) => period.state === "done" || period.state === "miss");
        const previousElapsed = allPeriods.filter(
          (period) =>
            period.date >= previousCutoff &&
            period.date < dashboardCutoff &&
            (period.state === "done" || period.state === "miss"),
        );
        const hits = itemElapsed.filter((period) => period.state === "done").length;
        const previousHits = previousElapsed.filter((period) => period.state === "done").length;
        const previousScore = previousElapsed.length ? Math.round((previousHits / previousElapsed.length) * 100) : null;
        const trackingStart = item.tracking_start_date ? new Date(`${item.tracking_start_date}T00:00:00`) : null;
        const previousBeforeStart =
          previousScore === null && trackingStart !== null && trackingStart >= dashboardCutoff;
        const itemScore = itemElapsed.length ? Math.round((hits / itemElapsed.length) * 100) : 0;
        const itemStreak = trackedStreak(itemPeriods.map((period) => period.state));
        const bucketCount = Math.min(8, Math.max(1, itemElapsed.length));
        const trend = Array.from({ length: bucketCount }, (_, index) => {
          const start = Math.floor((index * itemElapsed.length) / bucketCount);
          const end = Math.floor(((index + 1) * itemElapsed.length) / bucketCount);
          const bucket = itemElapsed.slice(start, end);
          return bucket.length
            ? Math.round((bucket.filter((period) => period.state === "done").length / bucket.length) * 100)
            : 0;
        });
        const mean = trend.reduce((sum, value) => sum + value, 0) / trend.length;
        const deviation = Math.sqrt(trend.reduce((sum, value) => sum + (value - mean) ** 2, 0) / trend.length);
        const stability = Math.max(0, Math.round(100 - deviation));
        return {
          habit: item,
          periods: itemPeriods,
          tones: periodTones(itemPeriods.map((period) => period.state)),
          hits,
          total: itemElapsed.length,
          streak: itemStreak,
          score: itemScore,
          previousScore,
          previousBeforeStart,
          comparison: previousScore === null ? null : itemScore - previousScore,
          rhythm: rhythmFor(item),
          trend,
          stability,
        };
      }) || [],
    [data, range, allCompletions],
  );
  const overviewHits = summaries.reduce((sum, item) => sum + item.hits, 0);
  const overviewTotal = summaries.reduce((sum, item) => sum + item.total, 0);
  const overviewScore = overviewTotal ? Math.round((overviewHits / overviewTotal) * 100) : 0;
  const needsAttention = summaries.filter((item) => item.total > 0 && item.score < 60).length;
  const portfolioTrend = Array.from({ length: 8 }, (_, index) => {
    if (!summaries.length) return 0;
    return Math.round(
      summaries.reduce((sum, summary) => {
        const sourceIndex = summary.trend.length === 1 ? 0 : Math.round((index * (summary.trend.length - 1)) / 7);
        return sum + summary.trend[sourceIndex];
      }, 0) / summaries.length,
    );
  });
  const portfolioDelta = portfolioTrend[portfolioTrend.length - 1] - portfolioTrend[0];
  const portfolioDirection: Direction = portfolioDelta > 5 ? "improving" : portfolioDelta < -5 ? "declining" : "steady";

  async function sync() {
    setSyncing(true);
    try {
      if (await requestSync()) await load();
    } finally {
      setSyncing(false);
    }
  }
  async function saveSchedule(type: string, count?: number) {
    if (!habit) return;
    await fetch(`/api/habits/${encodeURIComponent(habit.task_id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, count, period: type === "weekly" ? "week" : "days" }),
    });
    await load();
    setSettings(false);
    showToast(t("toast.rhythm"));
  }
  const showToast = (message: string, title = t("toast.saved")) => setToast({ title, message });
  const periodTitle = (period: Period) => {
    if (period.days === 1) return date(period.date);
    const lastDay = new Date(period.date);
    lastDay.setDate(lastDay.getDate() + period.days - 1);
    return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).formatRange(period.date, lastDay);
  };
  const periodDetail = (period: Period) =>
    period.state === "before_start"
      ? t("detail.beforeStart")
      : period.state === "vacation"
        ? t("detail.vacation")
        : t("detail.count", { done: period.completed, target: period.target });
  const periodLabel = (period: Period) => `${periodTitle(period)}: ${periodDetail(period)}`;
  const showPeriodTooltip = (period: Period, target: HTMLElement) => {
    const bounds = target.getBoundingClientRect();
    setPeriodTooltip({
      title: periodTitle(period),
      detail: periodDetail(period),
      x: Math.max(110, Math.min(window.innerWidth - 110, bounds.left + bounds.width / 2)),
      y: bounds.top,
    });
  };
  const openSettings = () => {
    if (!habit) return;
    setLabelOverride(habit.label_override || "");
    setTrackingStartDate(habit.tracking_start_date || "");
    setSettings(true);
  };
  async function saveLabel() {
    if (!habit) return;
    const response = await fetch(`/api/habits/${encodeURIComponent(habit.task_id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: labelOverride }),
    });
    if (!response.ok) throw new Error((await response.json()).error || "Could not save label");
    await load();
    setLabelOverride(labelOverride.trim());
    showToast(t("toast.label"));
  }
  async function saveVacationTracking(trackDuringVacations: boolean) {
    if (!habit) return;
    const response = await fetch(`/api/habits/${encodeURIComponent(habit.task_id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trackDuringVacations }),
    });
    if (!response.ok) throw new Error((await response.json()).error || "Could not save vacation tracking");
    await load();
    showToast(t("toast.vacations"));
  }
  async function saveTrackingStartDate() {
    if (!habit) return;
    const response = await fetch(`/api/habits/${encodeURIComponent(habit.task_id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trackingStartDate }),
    });
    if (!response.ok) throw new Error((await response.json()).error || "Could not save tracking start date");
    await load();
    showToast(t("toast.start"));
  }
  async function addManualCompletion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!habit) return;
    if (!manualDate) {
      setManualError(t("manual.dateMissing"));
      return;
    }
    setManualSaving(true);
    setManualError("");
    try {
      const response = await fetch(`/api/habits/${encodeURIComponent(habit.task_id)}/manual-completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: manualDate }),
      });
      if (!response.ok) throw new Error("Could not add the manual entry");
      await load();
      setManualDate("");
      showToast(t("toast.manualAdded"));
    } catch {
      setManualError(t("manual.addFailed"));
    } finally {
      setManualSaving(false);
    }
  }
  async function deleteManualCompletion(entryId: number) {
    if (!habit) return;
    setManualDeleting(entryId);
    setManualError("");
    try {
      const response = await fetch(`/api/habits/${encodeURIComponent(habit.task_id)}/manual-completions/${entryId}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Could not delete the manual entry");
      await load();
      showToast(t("toast.manualDeleted"), t("toast.removed"));
    } catch {
      setManualError(t("manual.deleteFailed"));
    } finally {
      setManualDeleting(null);
    }
  }
  const manualEntryLabel = (entry: (typeof manualEntries)[number]) =>
    date(localDate(entry.entry_date), { dateStyle: "long" });
  const scheduleIs = (type: string, count?: number) =>
    type === "todoist"
      ? !habit?.override_type
      : habit?.override_type === type && (count === undefined || habit.override_count === count);
  const selectHabit = (taskId: string) => {
    setMenuOpen(false);
    if (taskId === selected) return;
    const url = new URL(window.location.href);
    url.searchParams.set("habit", taskId);
    window.history.pushState({}, "", url);
    setManualDate("");
    setManualError("");
    setSelected(taskId);
  };

  const trendLabel = (direction: Direction) => (
    <strong className="trend-direction">
      <Icon name={TREND_ICONS[direction]} /> {t(`trend.${direction}`)}
    </strong>
  );
  const syncLabel = syncing ? t("sync.busy") : t("sync.button");
  const lastSync = data?.user.last_sync
    ? t("sync.last", { time: date(data.user.last_sync, { dateStyle: "medium", timeStyle: "short" }) })
    : t("sync.never");

  if (!data)
    return (
      <div className="loading">
        <img className="brand-logo" src="/icons/favicon-rounded-192.png" alt="" width="34" height="34" />
        <p>{t("loading")}</p>
      </div>
    );
  const initials = data.user.name
    .split(" ")
    .map((x) => x[0])
    .join("")
    .slice(0, 2);
  return (
    <main className="shell">
      <aside className={menuOpen ? "menu-open" : ""}>
        <div className="side-head">
          <Link className="brand" href="/">
            <img className="brand-logo" src="/icons/favicon-rounded-192.png" alt="" width="34" height="34" /> Habit
            Tracker
          </Link>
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
            <button className={`overview-link ${isOverview ? "active" : ""}`} onClick={() => selectHabit(ALL_HABITS)}>
              <span className="habit-icon overview-icon">
                <Icon name="grid" />
              </span>
              <span>
                <strong>{t("nav.allHabits")}</strong>
                <small>{t("nav.overview")}</small>
              </span>
            </button>
            {data.habits.map((h) => (
              <button
                key={h.task_id}
                className={selected === h.task_id ? "active" : ""}
                onClick={() => selectHabit(h.task_id)}
              >
                <span className="habit-icon habit-dot" aria-hidden="true" />
                <span>
                  <strong>{displayLabel(h)}</strong>
                  <small>{scheduleLabel(i18n, h)}</small>
                </span>
              </button>
            ))}
          </div>
          <a className="vacations-link" href="/app/vacations">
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
            <Icon name="sync" className={syncing ? "spin" : ""} /> {syncLabel}
          </button>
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
        </div>
      </aside>
      <section className="dashboard">
        {isOverview ? (
          <>
            <header>
              <div>
                <h1>{t("overview.title")}</h1>
                <p>{t("overview.intro")}</p>
              </div>
              <div className="range-picker" role="group" aria-label={t("range.label")}>
                {RANGES.map((option) => (
                  <button key={option} className={range === option ? "active" : ""} onClick={() => setRange(option)}>
                    {t(`range.${option}`)}
                  </button>
                ))}
              </div>
            </header>
            <div className="stats overview-stats">
              <article>
                <span>{t("overview.consistency")}</span>
                <strong>
                  {overviewScore}
                  <em>%</em>
                </strong>
                <small>{t("overview.consistencyNote")}</small>
              </article>
              <article>
                <span>{t("overview.active")}</span>
                <strong>{summaries.length}</strong>
                <small>{t("overview.activeNote")}</small>
              </article>
              <article>
                <span>{t("overview.met")}</span>
                <strong>{overviewHits}</strong>
                <small>{t("overview.metNote")}</small>
              </article>
              <article>
                <span>{t("overview.attention")}</span>
                <strong className={needsAttention ? "red" : ""}>{needsAttention}</strong>
                <small>{t("overview.attentionNote")}</small>
              </article>
            </div>
            <article className={`portfolio-card ${portfolioDirection}`}>
              <div>
                <span>{t("overview.trend")}</span>
                <h2>{t("overview.trendTitle")}</h2>
                <p>{t("overview.trendText")}</p>
              </div>
              <div className="portfolio-status">
                {trendLabel(portfolioDirection)}
                <small>{plural("points", portfolioDelta, { count: signed(portfolioDelta) })}</small>
              </div>
              <svg
                viewBox="0 0 100 38"
                preserveAspectRatio="none"
                role="img"
                aria-label={t("trend.aria", { direction: t(`trend.${portfolioDirection}`) })}
              >
                <path d="M0 19H100" />
                <polyline
                  points={portfolioTrend.map((value, index) => `${(index * 100) / 7},${35 - value * 0.32}`).join(" ")}
                />
              </svg>
            </article>
            <div className="habit-summary-grid">
              {summaries.map((summary) => (
                <button key={summary.habit.task_id} onClick={() => selectHabit(summary.habit.task_id)}>
                  <div className="summary-head">
                    <span className="habit-icon habit-dot" aria-hidden="true" />
                    <span>
                      <strong>{displayLabel(summary.habit)}</strong>
                      <small>{habitContextLabel(summary.habit)}</small>
                    </span>
                    <b>{summary.score}%</b>
                  </div>
                  <div className="summary-recent">
                    {summary.periods.map((period, index) => (
                      <i
                        key={period.key}
                        className={periodClass(period, summary.tones[index])}
                        data-period-state={period.state}
                        data-period-tone={summary.tones[index]}
                        aria-label={periodLabel(period)}
                        onMouseEnter={(event) => showPeriodTooltip(period, event.currentTarget)}
                        onMouseLeave={() => setPeriodTooltip(null)}
                      />
                    ))}
                  </div>
                  <div className="summary-metrics">
                    <div>
                      <span>{t("summary.previous")}</span>
                      <strong
                        className={
                          summary.comparison === null
                            ? ""
                            : summary.comparison > 0
                              ? "positive"
                              : summary.comparison < 0
                                ? "negative"
                                : ""
                        }
                      >
                        {summary.previousBeforeStart
                          ? t("summary.notTracked")
                          : summary.comparison === null
                            ? t("summary.noData")
                            : plural("points", summary.comparison, { count: signed(summary.comparison) })}
                      </strong>
                      <small>
                        {summary.previousBeforeStart
                          ? t("detail.beforeStart")
                          : summary.previousScore === null
                            ? t("summary.syncing")
                            : t("summary.previousScore", { score: summary.previousScore })}
                      </small>
                    </div>
                    <div>
                      <span>{t("stability.title")}</span>
                      <strong>{summary.stability}/100</strong>
                      <small>{t(stabilityKey(summary.stability))}</small>
                    </div>
                  </div>
                  <div className="summary-foot">
                    <span>{plural("summary.targets", summary.hits)}</span>
                    <span>
                      {t("summary.streak", { count: summary.streak, unit: unitOf(summary.rhythm, summary.streak) })}
                    </span>
                    <strong>{t("summary.view")}</strong>
                  </div>
                </button>
              ))}
            </div>
            <p className="last-sync">{lastSync}</p>
          </>
        ) : habit ? (
          <>
            <header>
              <div>
                <h1>{displayLabel(habit)}</h1>
                <p>{habitContextLabel(habit)}</p>
              </div>
              <button className="button ghost compact adjust-rhythm" onClick={openSettings}>
                <Icon name="settings" />
                {t("settings.open")}
              </button>
            </header>
            <div className="stats">
              <article>
                <span>{t("habit.consistency")}</span>
                <strong>
                  {score}
                  <em>%</em>
                </strong>
                <small>{t("habit.consistencyNote")}</small>
              </article>
              <article>
                <span>{t("habit.successful")}</span>
                <strong>{completed}</strong>
                <small>{t("habit.successfulNote")}</small>
              </article>
              <article>
                <span>{t("habit.streak")}</span>
                <strong>
                  {streak}
                  <em> {unitOf(rhythm, streak)}</em>
                </strong>
                <small>{streak ? t("habit.streakGoing") : t("habit.streakFresh")}</small>
              </article>
              <article>
                <span>{t("habit.missed")}</span>
                <strong className={elapsed.length > completed ? "red" : ""}>{elapsed.length - completed}</strong>
                <small>{t("habit.missedNote")}</small>
              </article>
            </div>
            <article className={`detail-analytics ${detailAnalytics.direction}`}>
              <div className="detail-analytic-copy">
                <span>{t("habit.trend")}</span>
                {trendLabel(detailAnalytics.direction)}
                <small>
                  {plural("points", detailAnalytics.delta, { count: signed(detailAnalytics.delta) })}{" "}
                  {t("habit.trendNote")}
                </small>
              </div>
              <svg
                viewBox="0 0 100 34"
                preserveAspectRatio="none"
                role="img"
                aria-label={t("trend.aria", { direction: t(`trend.${detailAnalytics.direction}`) })}
              >
                <path d="M0 17H100" />
                <polyline
                  points={detailAnalytics.trend
                    .map(
                      (value, index) =>
                        `${detailAnalytics.trend.length === 1 ? 50 : (index * 100) / (detailAnalytics.trend.length - 1)},${31 - value * 0.28}`,
                    )
                    .join(" ")}
                />
              </svg>
              <div className="detail-analytic-stat">
                <span>{t("stability.title")}</span>
                <strong>
                  {detailAnalytics.stability}
                  <em>/100</em>
                </strong>
                <small>{t(stabilityKey(detailAnalytics.stability))}</small>
              </div>
              <div className="detail-analytic-stat">
                <span>{t("habit.vsYear")}</span>
                <strong
                  className={
                    detailAnalytics.comparison === null
                      ? ""
                      : detailAnalytics.comparison > 0
                        ? "positive"
                        : detailAnalytics.comparison < 0
                          ? "negative"
                          : ""
                  }
                >
                  {detailAnalytics.comparison === null ? "—" : signed(detailAnalytics.comparison)}
                  <em>
                    {detailAnalytics.comparison === null
                      ? ""
                      : ` ${plural("points", detailAnalytics.comparison, { count: "" }).trim()}`}
                  </em>
                </strong>
                <small>
                  {detailAnalytics.previousScore === null
                    ? t("habit.noPrevious")
                    : t("habit.previousScore", { score: detailAnalytics.previousScore })}
                </small>
              </div>
            </article>
            <article className="manual-entry-card" aria-labelledby="manual-entry-title">
              <div className="manual-entry-copy">
                <h2 id="manual-entry-title">{t("manual.title")}</h2>
                <p>{t("manual.text")}</p>
              </div>
              <form className="manual-entry-form" onSubmit={addManualCompletion}>
                <label htmlFor="manual-completion-date">{t("manual.date")}</label>
                <div>
                  <input
                    id="manual-completion-date"
                    type="date"
                    value={manualDate}
                    onChange={(event) => {
                      setManualDate(event.target.value);
                      setManualError("");
                    }}
                    disabled={manualSaving}
                  />
                  <button className="button primary compact" type="submit" disabled={manualSaving}>
                    {manualSaving ? t("manual.adding") : t("manual.add")}
                  </button>
                </div>
              </form>
              <div className="manual-entry-list" aria-label={t("manual.history")}>
                {manualEntries.length ? (
                  manualEntries.map((entry) => {
                    const label = manualEntryLabel(entry);
                    return (
                      <div key={entry.id}>
                        <span className="manual-entry-icon" aria-hidden="true">
                          <Icon name="check" />
                        </span>
                        <span>
                          <strong>{label}</strong>
                          <small>{t("manual.note")}</small>
                        </span>
                        <button
                          type="button"
                          aria-label={t("manual.delete", { date: label })}
                          onClick={() => deleteManualCompletion(entry.id)}
                          disabled={manualDeleting === entry.id}
                        >
                          {manualDeleting === entry.id ? "…" : <Icon name="close" />}
                        </button>
                      </div>
                    );
                  })
                ) : (
                  <p>{t("manual.empty")}</p>
                )}
              </div>
              {manualError && (
                <p className="form-error" role="alert">
                  {manualError}
                </p>
              )}
            </article>
            <article className="chart-card">
              <div className="chart-title">
                <div>
                  <span>{t("range.12m")}</span>
                  <h2>
                    {view === "heatmap" ? t("chart.year") : view === "trend" ? t("chart.monthly") : t("chart.recent")}
                  </h2>
                </div>
                {view === "heatmap" && (
                  <div className="chart-legend">
                    {(
                      [
                        ["done", "legend.met"],
                        ["warning", "legend.firstMiss"],
                        ["miss", "legend.repeatedMiss"],
                        ["untracked", "legend.untracked"],
                        ["none", "legend.current"],
                      ] as const
                    ).map(([tone, key]) => (
                      <span key={tone}>
                        <i className={tone} /> {t(key)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="view-tabs" role="tablist" aria-label={t("chart.tabs")}>
                <button className={view === "heatmap" ? "active" : ""} onClick={() => setView("heatmap")}>
                  {t("chart.heatmap")}
                </button>
                <button className={view === "trend" ? "active" : ""} onClick={() => setView("trend")}>
                  {t("chart.trend")}
                </button>
                <button className={view === "history" ? "active" : ""} onClick={() => setView("history")}>
                  {t("chart.history")}
                </button>
              </div>
              {view === "heatmap" && (
                <div className="heatmap-layout">
                  {rhythm.type === "daily" && (
                    <div className="calendar-labels">
                      {[0, 1, 2, 3, 4, 5, 6].map((day) => (
                        // 2024-01-01 was a Monday.
                        <span key={day}>
                          {[0, 2, 4].includes(day) ? date(new Date(2024, 0, 1 + day), { weekday: "short" }) : ""}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className={`heatmap-scroll ${rhythm.type}`} ref={heatmap}>
                    <div className={`year-grid ${rhythm.type}`}>
                      {periods.map((period, index) => (
                        <i
                          key={period.key}
                          className={periodClass(period, tones[index])}
                          data-period-state={period.state}
                          data-period-tone={tones[index]}
                          aria-label={periodLabel(period)}
                          onMouseEnter={(event) => showPeriodTooltip(period, event.currentTarget)}
                          onMouseLeave={() => setPeriodTooltip(null)}
                        >
                          {rhythm.type === "weekly" ? period.completed : null}
                        </i>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              {view === "trend" && (
                <div className="trend-chart">
                  {monthly.map((month) => (
                    <div
                      className="trend-month"
                      key={month.key}
                      title={t("detail.count", { done: month.hit, target: month.total })}
                    >
                      <strong>{month.score}%</strong>
                      <div>
                        <i style={{ height: `${Math.max(month.score, 3)}%` }} />
                      </div>
                      <span>{month.label}</span>
                    </div>
                  ))}
                </div>
              )}
              {view === "history" && (
                <div className="period-history">
                  {periods
                    .slice(-18)
                    .map((period, index) => ({
                      period,
                      tone: tones[periods.length - Math.min(18, periods.length) + index],
                    }))
                    .reverse()
                    .map(({ period, tone }) => (
                      <div key={period.key}>
                        <i className={periodClass(period, tone)} />
                        <span>
                          <strong>{periodTitle(period)}</strong>
                          <small>{period.state === "future" ? t("detail.open") : periodDetail(period)}</small>
                        </span>
                        <b>
                          {period.state === "done"
                            ? t("state.met")
                            : period.state === "miss"
                              ? tone === "warning"
                                ? t("state.warning")
                                : t("state.missed")
                              : period.state === "vacation"
                                ? t("state.vacation")
                                : period.state === "before_start"
                                  ? t("state.beforeStart")
                                  : t("state.open")}
                        </b>
                      </div>
                    ))}
                </div>
              )}
              <div className="insight">
                <p>
                  <strong>
                    {t(score >= 80 ? "insight.strong" : score >= 55 ? "insight.forming" : "insight.reset")}
                  </strong>{" "}
                  {plural("insight.body", completed)}
                </p>
              </div>
            </article>
            <p className="last-sync">{lastSync}</p>
          </>
        ) : (
          <div className="empty">
            <span>
              <Icon name="check" />
            </span>
            <h1>{t("empty.title")}</h1>
            <p>{rich(t("empty.text"))}</p>
            <button className="button primary" onClick={sync}>
              {t("sync.button")}
            </button>
          </div>
        )}
        <SiteFooter />
      </section>
      {periodTooltip && (
        <div className="period-tooltip" role="tooltip" style={{ left: periodTooltip.x, top: periodTooltip.y }}>
          <strong>{periodTooltip.title}</strong>
          <small>{periodTooltip.detail}</small>
        </div>
      )}
      {toast && (
        <div className="save-toast" role="status" aria-live="polite">
          <span>
            <Icon name="check" />
          </span>
          <div>
            <strong>{toast.title}</strong>
            <small>{toast.message}</small>
          </div>
        </div>
      )}
      {settings && habit && (
        <div className="modal-bg" onMouseDown={() => setSettings(false)}>
          <div className="modal settings-modal" onMouseDown={(e) => e.stopPropagation()}>
            <button className="close" aria-label={t("settings.close")} onClick={() => setSettings(false)}>
              <Icon name="close" />
            </button>
            <h2>{t("settings.title")}</h2>
            <p>{t("settings.intro")}</p>
            <section className="settings-section label-setting">
              <div className="settings-heading">
                <strong>{t("settings.label")}</strong>
                <small>{t("settings.todoistName", { name: habit.content })}</small>
              </div>
              <div className="label-control">
                <input
                  aria-label={t("settings.labelInput")}
                  maxLength={80}
                  value={labelOverride}
                  placeholder={habit.content}
                  onChange={(event) => setLabelOverride(event.target.value)}
                />
                <button className="button primary compact" onClick={saveLabel}>
                  {t("settings.saveLabel")}
                </button>
              </div>
              <small>{t(labelOverride ? "settings.labelUsed" : "settings.labelEmpty")}</small>
            </section>
            <section className="settings-section vacation-setting">
              <div>
                <strong>{t("settings.vacations")}</strong>
                <small>{t("settings.vacationsNote")}</small>
              </div>
              <label className="toggle">
                <input
                  type="checkbox"
                  aria-label={t("settings.vacations")}
                  checked={Boolean(habit.track_during_vacations)}
                  onChange={(event) => saveVacationTracking(event.target.checked)}
                />
                <span />
              </label>
            </section>
            <section className="settings-section start-date-setting">
              <div className="settings-heading">
                <strong>{t("settings.start")}</strong>
                <small>{t("settings.startNote")}</small>
              </div>
              <div className="label-control">
                <input
                  aria-label={t("settings.start")}
                  type="date"
                  value={trackingStartDate}
                  onChange={(event) => setTrackingStartDate(event.target.value)}
                />
                <button className="button primary compact" onClick={saveTrackingStartDate}>
                  {t("settings.saveDate")}
                </button>
              </div>
              <small>{t(trackingStartDate ? "settings.startSet" : "settings.startUnset")}</small>
            </section>
            <section className="settings-section rhythm-setting">
              <div className="settings-heading">
                <strong>{t("settings.rhythm")}</strong>
                <small>{t("settings.rhythmNote")}</small>
              </div>
              <div className="choices primary-choices">
                <button className={scheduleIs("todoist") ? "selected" : ""} onClick={() => saveSchedule("todoist")}>
                  <i>
                    <Icon name="sync" />
                  </i>
                  <span>
                    <strong>{t("rhythm.todoist")}</strong>
                    <small>{habit.todoist_recurrence || t("rhythm.todoistNone")}</small>
                  </span>
                  <b>
                    <Icon name="check" />
                  </b>
                </button>
                <button className={scheduleIs("daily") ? "selected" : ""} onClick={() => saveSchedule("daily")}>
                  <i>1</i>
                  <span>
                    <strong>{t("rhythm.daily")}</strong>
                    <small>{t("rhythm.dailyNote")}</small>
                  </span>
                  <b>
                    <Icon name="check" />
                  </b>
                </button>
                <button
                  className={scheduleIs("interval", 2) ? "selected" : ""}
                  onClick={() => saveSchedule("interval", 2)}
                >
                  <i>2</i>
                  <span>
                    <strong>{plural("rhythm.interval", 2)}</strong>
                    <small>{t("rhythm.intervalNote")}</small>
                  </span>
                  <b>
                    <Icon name="check" />
                  </b>
                </button>
                {WEEKLY_OPTIONS.map((count) => {
                  return (
                    <button
                      className={scheduleIs("weekly", count) ? "selected" : ""}
                      key={count}
                      onClick={() => saveSchedule("weekly", count)}
                    >
                      <i>{count}×</i>
                      <span>
                        <strong>{plural("rhythm.weekly", count)}</strong>
                        <small>{t("rhythm.weeklyNote")}</small>
                      </span>
                      <b>
                        <Icon name="check" />
                      </b>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
