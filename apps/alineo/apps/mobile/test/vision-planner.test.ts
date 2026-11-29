import assert from "node:assert/strict";
import test from "node:test";
import type { VisionRoutine, VisionWorkspace } from "../../../packages/domain/src/vision.ts";
import {
  completionForDay,
  daySummary,
  localDayStamp,
  routinesScheduledForDay,
  toggleVisionCompletion,
  weekSummary,
} from "../src/vision-planner.ts";

const now = new Date("2026-11-23T10:00:00.000Z");
const routine: VisionRoutine = {
  id: "silence-1",
  title: "Silence dans la présence de Dieu",
  kind: "silence",
  durationMinutes: 60,
  daysOfWeek: [1, 3, 5],
  reminderTime: "06:30",
  active: true,
  createdAt: now.toISOString(),
  updatedAt: now.toISOString(),
};
const workspace: VisionWorkspace = {
  id: "default",
  routines: [routine],
  completions: [],
  updatedAt: now.toISOString(),
};

test("empty schedules stay empty until a person chooses days for a routine", () => {
  assert.deepEqual(routinesScheduledForDay([], 1), []);
  assert.equal(daySummary({ ...workspace, routines: [] }, now).progress, null);
  assert.equal(daySummary(workspace, now).routines.length, 1);
  assert.equal(daySummary(workspace, now).progress, 0);
});

test("daily and weekly views count only scheduled routines and recorded completions", () => {
  const completed = toggleVisionCompletion(workspace, routine, now);
  assert.deepEqual(
    daySummary(completed, now).completed.map((item) => item.id),
    [routine.id],
  );
  assert.equal(daySummary(completed, now).progress, 100);
  const week = weekSummary(completed, now);
  assert.deepEqual(
    week.map((day) => [day.label, day.scheduled, day.completed]),
    [
      ["Lundi", 1, 1],
      ["Mardi", 0, 0],
      ["Mercredi", 1, 0],
      ["Jeudi", 0, 0],
      ["Vendredi", 1, 0],
      ["Samedi", 0, 0],
      ["Dimanche", 0, 0],
    ],
  );
});

test("an on-demand routine can be checked in the routine list without becoming a scheduled task", () => {
  const onDemand = { ...routine, id: "personal-reading", daysOfWeek: [] };
  const completed = toggleVisionCompletion(workspace, onDemand, now);
  assert.equal(
    completionForDay(completed.completions, onDemand.id, localDayStamp(now))?.routineId,
    onDemand.id,
  );
  assert.equal(
    daySummary(completed, now).routines.some((item) => item.id === onDemand.id),
    false,
  );
  assert.equal(toggleVisionCompletion(completed, onDemand, now).completions.length, 0);
});

test("completion can be explicitly undone and preserves other dates", () => {
  const completed = toggleVisionCompletion(workspace, routine, now);
  const undone = toggleVisionCompletion(completed, routine, now);
  assert.deepEqual(undone.completions, []);
  const nextDay = new Date("2026-11-24T10:00:00.000Z");
  assert.equal(daySummary(toggleVisionCompletion(workspace, routine, nextDay), now).progress, 0);
});
