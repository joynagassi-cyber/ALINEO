import assert from "node:assert/strict";
import test from "node:test";
import type { VisionRoutine } from "../../../packages/domain/src";
import {
  buildVisionReminderPlan,
  maxScheduledVisionReminders,
  reconcileVisionReminders,
  visionReminderIdentifierPrefix,
} from "../src/vision-reminders.ts";

const routine = (patch: Partial<VisionRoutine> = {}): VisionRoutine => ({
  id: "morning-prayer",
  title: "Temps de prière",
  kind: "prayer",
  durationMinutes: 25,
  daysOfWeek: [1, 3, 5],
  reminderTime: "06:30",
  active: true,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  ...patch,
});

test("only active routines with a chosen time and days create local reminders", () => {
  const now = new Date(2026, 10, 23, 5, 0);
  const plan = buildVisionReminderPlan(
    [
      routine(),
      routine({ id: "on-demand", daysOfWeek: [] }),
      routine({ id: "paused", active: false }),
      routine({ id: "no-time", reminderTime: undefined }),
    ],
    now,
  );
  assert.equal(plan.total, 3);
  assert.equal(plan.deferred, 0);
  assert.deepEqual(
    plan.reminders.map(({ dayOfWeek, weekday, hour, minute }) => ({
      dayOfWeek,
      weekday,
      hour,
      minute,
    })),
    [
      { dayOfWeek: 1, weekday: 2, hour: 6, minute: 30 },
      { dayOfWeek: 3, weekday: 4, hour: 6, minute: 30 },
      { dayOfWeek: 5, weekday: 6, hour: 6, minute: 30 },
    ],
  );
  const firstReminder = plan.reminders[0];
  assert.ok(firstReminder);
  assert.ok(firstReminder.nextAt > now.getTime());
});

test("weekly reminders use Expo weekday numbering and roll past today's time", () => {
  const mondayMorning = new Date(2026, 10, 23, 7, 0);
  const plan = buildVisionReminderPlan(
    [routine({ daysOfWeek: [0, 1], reminderTime: "06:30" })],
    mondayMorning,
  );
  const sundayReminder = plan.reminders.find((item) => item.dayOfWeek === 0);
  const mondayReminder = plan.reminders.find((item) => item.dayOfWeek === 1);
  assert.ok(sundayReminder);
  assert.ok(mondayReminder);
  assert.equal(sundayReminder.weekday, 1);
  assert.equal(mondayReminder.weekday, 2);
  assert.ok(plan.reminders.every((item) => item.nextAt > mondayMorning.getTime()));
  assert.equal(new Date(mondayReminder.nextAt).getDay(), 1);
});

test("reminder planning is bounded and keeps the soonest occurrences", () => {
  const now = new Date(2026, 10, 23, 5, 0);
  const plan = buildVisionReminderPlan([routine({ daysOfWeek: [0, 1, 2, 3, 4, 5, 6] })], now, 2);
  assert.equal(plan.total, 7);
  assert.equal(plan.reminders.length, 2);
  assert.equal(plan.deferred, 5);
  const [first, second] = plan.reminders;
  assert.ok(first);
  assert.ok(second);
  assert.ok(first.nextAt <= second.nextAt);
  assert.equal(maxScheduledVisionReminders, 60);
});

test("reminder reconciliation preserves other app notifications and refreshes changed routines", () => {
  const desired = buildVisionReminderPlan([routine()], new Date(2026, 10, 23, 5, 0)).reminders;
  const [first, second, third] = desired;
  assert.ok(first);
  assert.ok(second);
  assert.ok(third);
  const result = reconcileVisionReminders(
    [
      { identifier: first.identifier, fingerprint: first.fingerprint },
      { identifier: second.identifier, fingerprint: "outdated" },
      { identifier: `${visionReminderIdentifierPrefix}removed-5`, fingerprint: "old" },
      { identifier: "alineo-other-feature", fingerprint: "keep" },
    ],
    desired,
  );
  assert.deepEqual(result.cancel, [
    second.identifier,
    `${visionReminderIdentifierPrefix}removed-5`,
  ]);
  assert.deepEqual(
    result.schedule.map(({ identifier }) => identifier),
    [second.identifier, third.identifier],
  );
});
