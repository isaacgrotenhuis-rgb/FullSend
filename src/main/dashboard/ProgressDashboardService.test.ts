import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applySchema } from "@main/database/schema";
import { Repositories } from "@main/database/repositories";
import { createPlanAdaptationService } from "@main/plans/PlanAdaptationService";
import { EventPlanService } from "@main/plans/EventPlanService";
import { WorkoutBankService } from "@main/workout/WorkoutBankService";
import { ProgressDashboardService } from "@main/dashboard/ProgressDashboardService";
import type { GenerateEventPlanRequest } from "@shared/ipc/contracts";

const isoInDays = (days: number): string => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
};

const request = (overrides: Partial<GenerateEventPlanRequest>): GenerateEventPlanRequest => ({
  eventType: "road-race",
  eventDate: isoInDays(7),
  planLengthWeeks: 8,
  currentFtp: 250,
  weeklyAvailability: Array.from({ length: 7 }, (_, dayIndex) => ({
    dayIndex,
    canTrain: dayIndex !== 1,
    maxDurationMin: 120
  })),
  reason: "test",
  source: "user",
  ...overrides
});

describe("ProgressDashboardService — planned load across archived plans", () => {
  let db: Database.Database;
  let repos: Repositories;
  let plans: EventPlanService;
  let dashboard: ProgressDashboardService;

  beforeEach(() => {
    db = new Database(":memory:");
    db.pragma("foreign_keys = ON");
    applySchema(db);
    repos = new Repositories(db);
    plans = new EventPlanService(repos, createPlanAdaptationService(), new WorkoutBankService(repos));
    dashboard = new ProgressDashboardService(repos);
  });

  afterEach(() => {
    db.close();
  });

  it("does not double-count weeks where the next plan overlaps the archived one", () => {
    const first = plans.generatePlan(request({ name: "First" }));
    // Plans created in the same second would tie on created_at.
    db.prepare("UPDATE training_plans SET created_at = datetime('now', '-30 days') WHERE id = ?").run(first.planId);
    const before = dashboard.getMetrics(12).weeklyLoad;
    expect(before.some((week) => week.plannedLoad > 0)).toBe(true);

    // The next plan's first weeks reach back into weeks the first plan covered.
    const second = plans.generatePlan(request({ name: "Second", eventDate: isoInDays(56), planLengthWeeks: 12 }));
    expect(second.weeks[0].startDate < isoInDays(-7)).toBe(true);

    expect(dashboard.getMetrics(12).weeklyLoad).toEqual(before);
  });
});

// A Wednesday; its week starts Sunday 2026-06-14.
const NOW = new Date("2026-06-17T12:00:00.000Z");

describe("ProgressDashboardService — plan compliance", () => {
  let db: Database.Database;
  let repos: Repositories;
  let dashboard: ProgressDashboardService;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    db = new Database(":memory:");
    db.pragma("foreign_keys = ON");
    applySchema(db);
    repos = new Repositories(db);
    dashboard = new ProgressDashboardService(repos);
  });

  afterEach(() => {
    db.close();
    vi.useRealTimers();
  });

  const addPlan = (id: string, createdAt: string): void => {
    repos.trainingPlans.create({ id, name: id, source: "test", notes: null });
    db.prepare("UPDATE training_plans SET created_at = ?, updated_at = ? WHERE id = ?").run(createdAt, createdAt, id);
  };

  const archivePlan = (id: string, archivedAt: string): void => {
    repos.trainingPlans.archive(id);
    db.prepare("UPDATE training_plans SET archived_at = ? WHERE id = ?").run(archivedAt, id);
  };

  /** Adds a week with a one-hour workout per day index; returns the workout ids. */
  const addWeek = (planId: string, startDate: string, dayIndexes: number[]): string[] => {
    const weekId = `${planId}-${startDate}`;
    repos.planWeeks.create({ id: weekId, planId, weekIndex: 0, startDate, notes: null });
    return dayIndexes.map((dayIndex) => {
      const workoutId = `${weekId}-${dayIndex}`;
      repos.workouts.create({
        id: workoutId,
        name: workoutId,
        source: "test",
        intensityFactor: 0.7,
        durationSeconds: 3600,
        metadataJson: "{}"
      });
      repos.planWeekWorkouts.assignWorkout({ id: workoutId, planWeekId: weekId, dayIndex, workoutId });
      return workoutId;
    });
  };

  const completeRide = (id: string, workoutId: string, startedAt: string): void => {
    db.prepare(
      "INSERT INTO workout_sessions (id, workout_id, started_at, status) VALUES (?, ?, ?, 'completed')"
    ).run(id, workoutId, startedAt);
  };

  it("resets when a new plan starts, and keeps the old plan's load history", () => {
    addPlan("old", "2026-06-01 12:00:00");
    const [oldRide] = addWeek("old", "2026-06-07", [1, 3]);
    completeRide("s1", oldRide, "2026-06-08T12:00:00.000Z");
    expect(dashboard.getMetrics(12).planCompliancePercent).toBe(50);

    // The old plan also covers the new plan's first week.
    addWeek("old", "2026-06-14", [1]);
    archivePlan("old", "2026-06-17 12:00:00");
    addPlan("new", "2026-06-17 12:00:00");
    const [newRide] = addWeek("new", "2026-06-14", [4, 6]);
    const metrics = dashboard.getMetrics(12);
    expect(metrics.planCompliancePercent).toBe(0);
    expect(metrics.completedWorkoutsCount).toBe(1);
    expect(metrics.weeklyLoad.find((week) => week.weekStart === "2026-06-07")?.plannedLoad).toBeGreaterThan(0);

    completeRide("s2", newRide, "2026-06-18T12:00:00.000Z");
    expect(dashboard.getMetrics(12).planCompliancePercent).toBe(50);
  });

  it("ignores workouts dated before the plan was created", () => {
    addPlan("plan", "2026-06-17 12:00:00");
    addWeek("plan", "2026-06-07", [1, 3]);
    const [, today] = addWeek("plan", "2026-06-14", [1, 3]);
    completeRide("s1", today, "2026-06-17T12:00:00.000Z");
    expect(dashboard.getMetrics(12).planCompliancePercent).toBe(100);
  });

  it("is unavailable until the new plan's first week arrives", () => {
    addPlan("old", "2026-06-01 12:00:00");
    addWeek("old", "2026-06-07", [1]);
    archivePlan("old", "2026-06-17 12:00:00");
    addPlan("new", "2026-06-17 12:00:00");
    addWeek("new", "2026-06-21", [1]);
    expect(dashboard.getMetrics(12).planCompliancePercent).toBeNull();
  });

  it("is unavailable when the plan is archived and no other is started", () => {
    addPlan("plan", "2026-06-01 12:00:00");
    const [ride] = addWeek("plan", "2026-06-07", [1]);
    completeRide("s1", ride, "2026-06-08T12:00:00.000Z");
    expect(dashboard.getMetrics(12).planCompliancePercent).toBe(100);

    archivePlan("plan", "2026-06-17 12:00:00");
    expect(dashboard.getMetrics(12).planCompliancePercent).toBeNull();
  });

  it("counts a planned workout once however often it is ridden", () => {
    addPlan("plan", "2026-06-14 12:00:00");
    const [ride] = addWeek("plan", "2026-06-14", [1]);
    completeRide("s1", ride, "2026-06-15T12:00:00.000Z");
    completeRide("s2", ride, "2026-06-16T12:00:00.000Z");
    expect(dashboard.getMetrics(12).planCompliancePercent).toBe(100);
  });
});
