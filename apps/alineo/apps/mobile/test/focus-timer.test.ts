import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceExpiredPomodoro,
  completePomodoroPhase,
  createFocusTimerState,
  FOCUS_BACKGROUND_IDS,
  finishStopwatch,
  formatSessionDuration,
  formatTimerValue,
  getPomodoroRemainingMs,
  getStopwatchElapsedMs,
  getTodayFocusStats,
  normalizeFocusTimerState,
  pauseFocusTimer,
  phaseDurationMs,
  prepareFocusSession,
  recordStopwatchLap,
  resetFocusTimer,
  setFocusBackground,
  setPomodoroPreset,
  startFocusTimer,
  switchFocusMode,
} from "../src/focus-timer.ts";

test("the default focus setup uses the first of three responsive generated themes", () => {
  const state = createFocusTimerState();
  assert.equal(state.focusMinutes, 25);
  assert.equal(state.shortBreakMinutes, 5);
  assert.equal(state.phase, "focus");
  assert.equal(state.remainingMs, 25 * 60_000);
  assert.equal(state.backgroundId, "canopy");
});

test("all generated Focus themes remain valid in timer and session history", () => {
  assert.equal(FOCUS_BACKGROUND_IDS.length, 3);
  assert.equal(new Set(FOCUS_BACKGROUND_IDS).size, FOCUS_BACKGROUND_IDS.length);

  for (const backgroundId of FOCUS_BACKGROUND_IDS) {
    const state = normalizeFocusTimerState({
      ...createFocusTimerState(),
      backgroundId,
      history: [
        {
          id: `session-${backgroundId}`,
          mode: "pomodoro",
          label: "Lecture",
          startedAt: "2026-11-23T10:00:00.000Z",
          durationSeconds: 1_500,
          backgroundId,
        },
      ],
    });
    assert.equal(state.backgroundId, backgroundId);
    assert.equal(state.history[0]?.backgroundId, backgroundId);
  }
});

test("saved selections from the retired image themes migrate to the new default", () => {
  const state = normalizeFocusTimerState({
    ...createFocusTimerState(),
    backgroundId: "joy-bubbles",
    history: [
      {
        id: "legacy-session",
        mode: "pomodoro",
        label: "Lecture",
        startedAt: "2026-11-23T10:00:00.000Z",
        durationSeconds: 1_500,
        backgroundId: "forest",
      },
    ],
  });

  assert.equal(state.backgroundId, "canopy");
  assert.equal(state.history[0]?.backgroundId, "canopy");
});

test("selecting a generated theme updates the background without resetting the timer", () => {
  const initial = {
    ...createFocusTimerState(),
    taskName: "Lecture",
    remainingMs: 12 * 60_000,
  };
  const selected = setFocusBackground(initial, "tide");

  assert.equal(selected.backgroundId, "tide");
  assert.equal(selected.taskName, "Lecture");
  assert.equal(selected.remainingMs, initial.remainingMs);
  assert.equal(initial.backgroundId, "canopy");
});

test("Pomodoro countdown is based on a deadline and survives pause and resume", () => {
  const started = startFocusTimer(createFocusTimerState(), 10_000);
  assert.equal(getPomodoroRemainingMs(started, 10_000), 25 * 60_000);
  assert.equal(getPomodoroRemainingMs(started, 40_000), 25 * 60_000 - 30_000);

  const paused = pauseFocusTimer(started, 40_000);
  assert.equal(paused.isRunning, false);
  assert.equal(paused.deadlineAt, null);
  assert.equal(paused.remainingMs, 25 * 60_000 - 30_000);

  const resumed = startFocusTimer(paused, 50_000);
  assert.equal(resumed.deadlineAt, 50_000 + paused.remainingMs);
  assert.equal(resumed.phaseStartedAt, 10_000);
});

test("an expired focus phase is recorded and advances to a paused short break", () => {
  const initial = setPomodoroPreset(createFocusTimerState(), 1, 1);
  const running = startFocusTimer(initial, 1_000);
  const next = advanceExpiredPomodoro(running, 61_000);

  assert.equal(next.phase, "short-break");
  assert.equal(next.completedPomodoros, 1);
  assert.equal(next.isRunning, false);
  assert.equal(next.remainingMs, 60_000);
  assert.equal(next.history.length, 1);
  assert.equal(next.history[0]?.durationSeconds, 60);
  assert.equal(next.history[0]?.startedAt, new Date(1_000).toISOString());
});

test("switching away at the exact deadline still records the completed Pomodoro", () => {
  const initial = setPomodoroPreset(createFocusTimerState(), 1, 1);
  const running = startFocusTimer(initial, 1_000);
  const switched = switchFocusMode(running, "stopwatch", 61_000);
  assert.equal(switched.mode, "stopwatch");
  assert.equal(switched.phase, "short-break");
  assert.equal(switched.completedPomodoros, 1);
  assert.equal(switched.history[0]?.durationSeconds, 60);
});

test("a completed break returns to focus without being counted as a focus session", () => {
  let state = setPomodoroPreset(createFocusTimerState(), 1, 1);
  state = advanceExpiredPomodoro(startFocusTimer(state, 1_000), 61_000);
  state = advanceExpiredPomodoro(startFocusTimer(state, 70_000), 130_000);
  assert.equal(state.phase, "focus");
  assert.equal(state.completedPomodoros, 1);
  assert.equal(state.history.length, 1);
  assert.equal(state.remainingMs, 60_000);
});

test("manually finishing a Pomodoro records only the elapsed focus time", () => {
  const state = setPomodoroPreset(createFocusTimerState(), 25, 5);
  const running = startFocusTimer(state, 100_000);
  const next = completePomodoroPhase(running, 220_000);
  assert.equal(next.phase, "short-break");
  assert.equal(next.history[0]?.durationSeconds, 120);
  assert.equal(next.history[0]?.label, "Session de concentration");
});

test("Pomodoro presets update the paused timer but cannot change an active cycle", () => {
  const original = createFocusTimerState();
  const preset = setPomodoroPreset(original, 45, 10);
  assert.equal(preset.focusMinutes, 45);
  assert.equal(preset.shortBreakMinutes, 10);
  assert.equal(preset.longBreakMinutes, 15);
  assert.equal(preset.remainingMs, 45 * 60_000);
  assert.equal(setPomodoroPreset(preset, 241, 10), preset);
  assert.equal(setPomodoroPreset(original, 120, 20).longBreakMinutes, 20);

  const running = startFocusTimer(preset, 1_000);
  assert.equal(setPomodoroPreset(running, 25, 5), running);
});

test("Vision prepares one-hour and two-hour Focus blocks without erasing history", () => {
  const seeded = {
    ...createFocusTimerState(),
    history: [
      {
        id: "earlier",
        mode: "pomodoro" as const,
        label: "Lecture",
        startedAt: "2026-11-22T10:00:00.000Z",
        durationSeconds: 2_700,
        backgroundId: "canopy" as const,
      },
    ],
  };
  const prepared = prepareFocusSession(seeded, 120, 20, "Silence et présence de Dieu");
  assert.equal(prepared.mode, "pomodoro");
  assert.equal(prepared.phase, "focus");
  assert.equal(prepared.focusMinutes, 120);
  assert.equal(prepared.shortBreakMinutes, 20);
  assert.equal(prepared.longBreakMinutes, 20);
  assert.equal(prepared.remainingMs, 120 * 60_000);
  assert.equal(prepared.taskName, "Silence et présence de Dieu");
  assert.deepEqual(prepared.history, seeded.history);
  assert.equal(prepareFocusSession(prepared, 45, 10, "Lecture").focusMinutes, 45);
  assert.equal(
    prepareFocusSession(startFocusTimer(prepared, 10_000), 60, 10, "Lecture").isRunning,
    true,
  );
});

test("stopwatch pauses, resumes, records laps and saves a completed session", () => {
  let state = switchFocusMode(createFocusTimerState(), "stopwatch", 1_000);
  state = startFocusTimer(state, 1_000);
  assert.equal(getStopwatchElapsedMs(state, 11_000), 10_000);
  state = recordStopwatchLap(state, 11_000);
  assert.deepEqual(state.laps, [{ id: "lap-11000-0", elapsedMs: 10_000 }]);
  state = pauseFocusTimer(state, 21_000);
  assert.equal(state.stopwatchElapsedMs, 20_000);
  state = startFocusTimer(state, 31_000);
  assert.equal(getStopwatchElapsedMs(state, 41_000), 30_000);
  state = finishStopwatch(state, 41_000);
  assert.equal(state.stopwatchElapsedMs, 0);
  assert.equal(state.laps.length, 0);
  assert.equal(state.history.length, 1);
  assert.equal(state.history[0]?.durationSeconds, 30);
  assert.equal(state.history[0]?.startedAt, new Date(1_000).toISOString());
});

test("switching modes pauses the active clock without losing its elapsed time", () => {
  let state = startFocusTimer(createFocusTimerState(), 1_000);
  state = switchFocusMode(state, "stopwatch", 11_000);
  assert.equal(state.isRunning, false);
  assert.equal(state.remainingMs, 25 * 60_000 - 10_000);
  state = startFocusTimer(state, 20_000);
  state = switchFocusMode(state, "pomodoro", 25_000);
  assert.equal(state.stopwatchElapsedMs, 5_000);
  assert.equal(state.isRunning, false);
});

test("reset clears the active clock without deleting the session history", () => {
  let state = createFocusTimerState();
  state = setPomodoroPreset(state, 1, 1);
  state = advanceExpiredPomodoro(startFocusTimer(state, 1_000), 61_000);
  state = resetFocusTimer(state);
  assert.equal(state.phase, "short-break");
  assert.equal(state.remainingMs, phaseDurationMs(state));
  assert.equal(state.history.length, 1);
});

test("stored focus state is bounded and malformed history entries are discarded", () => {
  const state = normalizeFocusTimerState({
    mode: "pomodoro",
    phase: "unknown",
    focusMinutes: 200,
    backgroundId: "remote-url",
    isRunning: true,
    deadlineAt: null,
    remainingMs: -500,
    history: [
      { mode: "stopwatch", startedAt: "not-a-date", durationSeconds: 90 },
      { mode: "stopwatch", startedAt: "2026-01-01T00:00:00Z", durationSeconds: 120 },
    ],
  });
  assert.equal(state.phase, "focus");
  assert.equal(state.focusMinutes, 200);
  assert.equal(state.backgroundId, "canopy");
  assert.equal(state.isRunning, false);
  assert.equal(state.remainingMs, 0);
  assert.equal(state.history.length, 1);
});

test("timer formatting and today's session totals are stable", () => {
  assert.equal(formatTimerValue(0), "00:00");
  assert.equal(formatTimerValue(61_000), "01:01");
  assert.equal(formatTimerValue(3_661_000), "01:01:01");
  assert.equal(formatSessionDuration(45), "45 s");
  assert.equal(formatSessionDuration(3_660), "1 h 1 min");

  const now = Date.now();
  const today = new Date(now).toISOString();
  const yesterday = new Date(new Date(now).setDate(new Date(now).getDate() - 1)).toISOString();
  const stats = getTodayFocusStats(
    [
      {
        id: "today",
        mode: "pomodoro",
        label: "Lecture",
        startedAt: today,
        durationSeconds: 1_500,
        backgroundId: "canopy",
      },
      {
        id: "yesterday",
        mode: "stopwatch",
        label: "Lecture",
        startedAt: yesterday,
        durationSeconds: 900,
        backgroundId: "tide",
      },
    ],
    now,
  );
  assert.deepEqual(stats, { sessions: 1, seconds: 1_500 });
});
