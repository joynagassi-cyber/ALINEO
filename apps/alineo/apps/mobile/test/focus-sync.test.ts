import assert from "node:assert/strict";
import { test } from "node:test";
import { createDefaultFocusWorkspace } from "../../../packages/domain/src/focus.ts";
import {
  focusStorageScope,
  focusSyncFingerprint,
  mergeRemoteFocusWorkspace,
  mergeStoredFocusState,
  sessionFallbackScope,
  toFocusWorkspacePayload,
} from "../src/focus-sync.ts";
import {
  createFocusTimerState,
  normalizeFocusTimerState,
  pauseFocusTimer,
  startFocusTimer,
} from "../src/focus-timer.ts";

test("focusStorageScope isolates accounts on shared devices", () => {
  const alice = focusStorageScope("live", "Alice@Example.com");
  const bob = focusStorageScope("live", "bob@example.com");
  const sample = focusStorageScope("sample", "Alice@Example.com");
  assert.notEqual(alice, bob);
  assert.notEqual(alice, sample);
  assert.equal(alice, focusStorageScope("live", "alice@example.com"));
});

test("toFocusWorkspacePayload deduplicates sessions in chronological order and bounds labels", () => {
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

test("merging 50 sessions and normalizing preserves the newest session (P0-3)", () => {
  const local = createFocusTimerState();
  const remote = {
    ...createDefaultFocusWorkspace(),
    history: Array.from({ length: 50 }, (_, index) => ({
      id: `s${index}`,
      mode: "pomodoro" as const,
      label: `Session ${index}`,
      startedAt: new Date(Date.parse("2026-12-01T00:00:00Z") + index * 60_000).toISOString(),
      durationSeconds: 1500,
      backgroundId: "canopy" as const,
    })),
  };

  const merged = mergeRemoteFocusWorkspace(local, remote);
  const normalized = normalizeFocusTimerState(merged);
  assert.equal(normalized.history.length, 40);
  assert.equal(normalized.history.at(-1)?.id, "s49");
  assert.equal(normalized.history[0]?.id, "s10");
});

test("mergeRemoteFocusWorkspace preserves active/paused timers and in-flight local edits (P1-3)", () => {
  const start = Date.parse("2026-12-01T10:00:00Z");
  const paused = pauseFocusTimer(startFocusTimer(createFocusTimerState(), start), start + 60_000);
  const remote = {
    ...createDefaultFocusWorkspace(),
    focusMinutes: 45,
    backgroundId: "dusk" as const,
    updatedAt: "2026-12-01T09:30:00Z",
  };

  const mergedPaused = mergeRemoteFocusWorkspace(paused, remote);
  assert.equal(mergedPaused.focusMinutes, 25);
  assert.equal(mergedPaused.remainingMs, paused.remainingMs);

  const edited = { ...createFocusTimerState(), focusMinutes: 50, remainingMs: 50 * 60_000 };
  const mergedEdited = mergeRemoteFocusWorkspace(edited, remote, { hasLocalEdits: true });
  assert.equal(mergedEdited.focusMinutes, 50);
});

test("two concurrent Pomodoro completions merge to completedPomodoros=2 and trigger sync (P1-1 & P1-4)", () => {
  const local = {
    ...createFocusTimerState(),
    completedPomodoros: 1,
    history: [
      {
        id: "device-a-1",
        mode: "pomodoro" as const,
        label: "Device A",
        startedAt: "2026-12-01T09:00:00Z",
        durationSeconds: 1500,
        backgroundId: "canopy" as const,
      },
    ],
  };
  const remote = {
    ...createDefaultFocusWorkspace(),
    completedPomodoros: 1,
    updatedAt: "2026-12-01T09:30:00Z",
    history: [
      {
        id: "device-b-1",
        mode: "pomodoro" as const,
        label: "Device B",
        startedAt: "2026-12-01T09:30:00Z",
        durationSeconds: 1500,
        backgroundId: "tide" as const,
      },
    ],
  };

  const merged = mergeRemoteFocusWorkspace(local, remote);
  assert.equal(merged.completedPomodoros, 2);
  assert.deepEqual(
    merged.history.map((s) => s.id),
    ["device-a-1", "device-b-1"],
  );
  // Merged state differs from remote so client knows it must PUT device-a-1 to server.
  assert.notEqual(
    focusSyncFingerprint(toFocusWorkspacePayload(merged)),
    focusSyncFingerprint(remote),
  );
});

test("mergeStoredFocusState preserves stored offline history during early edits (P1-2)", () => {
  const edited = { ...createFocusTimerState(), taskName: "Early edit" };
  const stored = {
    ...createFocusTimerState(),
    completedPomodoros: 3,
    history: [
      {
        id: "offline-1",
        mode: "pomodoro" as const,
        label: "Offline",
        startedAt: "2026-12-01T08:00:00Z",
        durationSeconds: 1500,
        backgroundId: "canopy" as const,
      },
    ],
  };
  const merged = mergeStoredFocusState(edited, stored);
  assert.equal(merged.taskName, "Early edit");
  assert.equal(merged.completedPomodoros, 3);
  assert.deepEqual(
    merged.history.map((s) => s.id),
    ["offline-1"],
  );
  assert.notEqual(sessionFallbackScope("token-a"), sessionFallbackScope("token-b"));
});
