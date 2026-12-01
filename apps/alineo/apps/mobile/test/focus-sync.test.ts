import assert from "node:assert/strict";
import { test } from "node:test";
import { createDefaultFocusWorkspace } from "../../../packages/domain/src/focus.ts";
import { mergeRemoteFocusWorkspace, toFocusWorkspacePayload } from "../src/focus-sync.ts";
import { createFocusTimerState, startFocusTimer } from "../src/focus-timer.ts";

test("toFocusWorkspacePayload deduplicates sessions and bounds labels", () => {
  const state = createFocusTimerState();
  state.taskName = "  Deep work  ";
  state.history = [
    {
      id: "s1",
      mode: "pomodoro",
      label: "First",
      startedAt: "2026-12-01T08:00:00Z",
      durationSeconds: 1500,
      backgroundId: "canopy",
    },
    {
      id: "s1",
      mode: "pomodoro",
      label: "Duplicate",
      startedAt: "2026-12-01T08:00:00Z",
      durationSeconds: 1500,
      backgroundId: "canopy",
    },
  ];
  const payload = toFocusWorkspacePayload(state);
  assert.equal(payload.taskName, "Deep work");
  assert.equal(payload.history.length, 1);
  assert.equal(payload.history[0]?.label, "First");
});

test("mergeRemoteFocusWorkspace preserves an active timer while merging offline and remote history", () => {
  const now = Date.parse("2026-12-01T10:00:00Z");
  const running = startFocusTimer(createFocusTimerState(), now);
  running.history = [
    {
      id: "local-1",
      mode: "pomodoro",
      label: "Local offline",
      startedAt: "2026-12-01T09:00:00Z",
      durationSeconds: 1500,
      backgroundId: "canopy",
    },
  ];
  const remote = {
    ...createDefaultFocusWorkspace(),
    focusMinutes: 45,
    completedPomodoros: 3,
    backgroundId: "dusk" as const,
    updatedAt: "2026-12-01T09:30:00Z",
    history: [
      {
        id: "remote-1",
        mode: "stopwatch" as const,
        label: "Remote session",
        startedAt: "2026-12-01T09:30:00Z",
        durationSeconds: 900,
        backgroundId: "dusk" as const,
      },
    ],
  };

  const merged = mergeRemoteFocusWorkspace(running, remote);
  assert.equal(merged.isRunning, true);
  assert.equal(merged.deadlineAt, running.deadlineAt);
  assert.equal(merged.focusMinutes, 25);
  assert.equal(merged.completedPomodoros, 3);
  assert.deepEqual(
    merged.history.map((s) => s.id),
    ["remote-1", "local-1"],
  );
});

test("mergeRemoteFocusWorkspace adopts remote presets on a fresh idle device", () => {
  const fresh = createFocusTimerState();
  const remote = {
    ...createDefaultFocusWorkspace(),
    focusMinutes: 50,
    shortBreakMinutes: 10,
    backgroundId: "tide" as const,
    taskName: "Sprint",
    completedPomodoros: 4,
    updatedAt: "2026-12-01T09:00:00Z",
  };

  const merged = mergeRemoteFocusWorkspace(fresh, remote);
  assert.equal(merged.focusMinutes, 50);
  assert.equal(merged.shortBreakMinutes, 10);
  assert.equal(merged.remainingMs, 50 * 60_000);
  assert.equal(merged.backgroundId, "tide");
  assert.equal(merged.taskName, "Sprint");
  assert.equal(merged.completedPomodoros, 4);
});
