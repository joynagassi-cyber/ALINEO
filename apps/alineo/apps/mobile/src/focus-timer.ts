export type FocusMode = "pomodoro" | "stopwatch";
export type FocusPhase = "focus" | "short-break" | "long-break";
export const FOCUS_BACKGROUND_IDS = [
  "forest",
  "ocean",
  "mountain",
  "joy-bubbles",
  "feathered-birds",
  "growing-seeds",
  "butterfly-water",
  "mountain-road",
  "silver-leaves",
  "seedling-book",
  "clover-garden",
  "curious-kittens",
  "rainforest-road",
  "night-bamboo",
  "piano",
  "violet-stones",
  "dew-flower",
  "bamboo-fountain",
  "rainy-leaves",
  "moonlit-forest",
  "green-dew",
] as const;
export type FocusBackgroundId = (typeof FOCUS_BACKGROUND_IDS)[number];

export interface FocusSession {
  id: string;
  mode: FocusMode;
  label: string;
  startedAt: string;
  durationSeconds: number;
  backgroundId: FocusBackgroundId;
}

export interface FocusLap {
  id: string;
  elapsedMs: number;
}

export interface FocusTimerState {
  mode: FocusMode;
  phase: FocusPhase;
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  completedPomodoros: number;
  isRunning: boolean;
  remainingMs: number;
  deadlineAt: number | null;
  phaseStartedAt: number | null;
  stopwatchElapsedMs: number;
  stopwatchStartedAt: number | null;
  stopwatchSessionStartedAt: number | null;
  laps: FocusLap[];
  taskName: string;
  backgroundId: FocusBackgroundId;
  history: FocusSession[];
}

const minute = 60_000;
const backgroundIds: readonly FocusBackgroundId[] = FOCUS_BACKGROUND_IDS;
const timerModes: FocusMode[] = ["pomodoro", "stopwatch"];
const timerPhases: FocusPhase[] = ["focus", "short-break", "long-break"];

export function createFocusTimerState(): FocusTimerState {
  return {
    mode: "pomodoro",
    phase: "focus",
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    completedPomodoros: 0,
    isRunning: false,
    remainingMs: 25 * minute,
    deadlineAt: null,
    phaseStartedAt: null,
    stopwatchElapsedMs: 0,
    stopwatchStartedAt: null,
    stopwatchSessionStartedAt: null,
    laps: [],
    taskName: "",
    backgroundId: "forest",
    history: [],
  };
}

export function normalizeFocusTimerState(value: unknown): FocusTimerState {
  const defaults = createFocusTimerState();
  if (!value || typeof value !== "object" || Array.isArray(value)) return defaults;
  const record = value as Record<string, unknown>;
  const mode = timerModes.includes(record.mode as FocusMode)
    ? (record.mode as FocusMode)
    : defaults.mode;
  const phase = timerPhases.includes(record.phase as FocusPhase)
    ? (record.phase as FocusPhase)
    : defaults.phase;
  const focusMinutes = finiteInteger(record.focusMinutes, 25, 1, 240);
  const shortBreakMinutes = finiteInteger(record.shortBreakMinutes, 5, 1, 30);
  const longBreakMinutes = finiteInteger(record.longBreakMinutes, 15, 1, 60);
  const backgroundId = backgroundIds.includes(record.backgroundId as FocusBackgroundId)
    ? (record.backgroundId as FocusBackgroundId)
    : defaults.backgroundId;
  const history = Array.isArray(record.history)
    ? record.history
        .map(normalizeSession)
        .filter((session): session is FocusSession => session !== undefined)
        .slice(-40)
    : [];
  const state: FocusTimerState = {
    ...defaults,
    mode,
    phase,
    focusMinutes,
    shortBreakMinutes,
    longBreakMinutes,
    completedPomodoros: finiteInteger(record.completedPomodoros, 0, 0, 100_000),
    isRunning: record.isRunning === true,
    remainingMs: finiteNumber(record.remainingMs, defaults.remainingMs, 0, 240 * minute),
    deadlineAt: nullableTimestamp(record.deadlineAt),
    phaseStartedAt: nullableTimestamp(record.phaseStartedAt),
    stopwatchElapsedMs: finiteNumber(record.stopwatchElapsedMs, 0, 0, Number.MAX_SAFE_INTEGER),
    stopwatchStartedAt: nullableTimestamp(record.stopwatchStartedAt),
    stopwatchSessionStartedAt: nullableTimestamp(record.stopwatchSessionStartedAt),
    laps: Array.isArray(record.laps)
      ? record.laps
          .map((lap, index) => normalizeLap(lap, index))
          .filter((lap): lap is FocusLap => lap !== undefined)
          .slice(-20)
      : [],
    taskName: typeof record.taskName === "string" ? record.taskName.slice(0, 160) : "",
    backgroundId,
    history,
  };
  if (state.mode === "pomodoro" && state.isRunning && state.deadlineAt === null) {
    state.isRunning = false;
  }
  if (state.mode === "stopwatch" && state.isRunning && state.stopwatchStartedAt === null) {
    state.isRunning = false;
  }
  return state;
}

function normalizeSession(value: unknown): FocusSession | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const startedAt = typeof record.startedAt === "string" ? record.startedAt : "";
  if (!Number.isFinite(Date.parse(startedAt))) return undefined;
  if (!timerModes.includes(record.mode as FocusMode)) return undefined;
  if (typeof record.durationSeconds !== "number" || !Number.isFinite(record.durationSeconds))
    return undefined;
  if (record.durationSeconds <= 0 || record.durationSeconds > 24 * 60 * 60) return undefined;
  return {
    id:
      typeof record.id === "string" ? record.id.slice(0, 100) : `session-${Date.parse(startedAt)}`,
    mode: record.mode as FocusMode,
    label:
      typeof record.label === "string" ? record.label.slice(0, 160) : "Session de concentration",
    startedAt: new Date(Date.parse(startedAt)).toISOString(),
    durationSeconds: Math.round(record.durationSeconds),
    backgroundId: backgroundIds.includes(record.backgroundId as FocusBackgroundId)
      ? (record.backgroundId as FocusBackgroundId)
      : "forest",
  };
}

function normalizeLap(value: unknown, index: number): FocusLap | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return { id: `lap-${index}-${Math.round(value)}`, elapsedMs: value };
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const lap = value as Record<string, unknown>;
  if (typeof lap.elapsedMs !== "number" || !Number.isFinite(lap.elapsedMs) || lap.elapsedMs < 0)
    return undefined;
  return {
    id: typeof lap.id === "string" ? lap.id.slice(0, 100) : `lap-${index}`,
    elapsedMs: lap.elapsedMs,
  };
}

function finiteNumber(value: unknown, fallback: number, minimum: number, maximum: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(maximum, Math.max(minimum, value))
    : fallback;
}

function finiteInteger(value: unknown, fallback: number, minimum: number, maximum: number) {
  return Math.round(finiteNumber(value, fallback, minimum, maximum));
}

function nullableTimestamp(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function phaseDurationMs(state: FocusTimerState, phase = state.phase) {
  if (phase === "short-break") return state.shortBreakMinutes * minute;
  if (phase === "long-break") return state.longBreakMinutes * minute;
  return state.focusMinutes * minute;
}

export function getPomodoroRemainingMs(state: FocusTimerState, now: number) {
  if (state.mode === "pomodoro" && state.isRunning && state.deadlineAt !== null)
    return Math.max(0, state.deadlineAt - now);
  return Math.max(0, state.remainingMs);
}

export function getStopwatchElapsedMs(state: FocusTimerState, now: number) {
  const runningTime =
    state.mode === "stopwatch" && state.isRunning && state.stopwatchStartedAt !== null
      ? Math.max(0, now - state.stopwatchStartedAt)
      : 0;
  return Math.max(0, state.stopwatchElapsedMs + runningTime);
}

export function startFocusTimer(state: FocusTimerState, now: number): FocusTimerState {
  if (state.isRunning) return state;
  if (state.mode === "pomodoro") {
    const remainingMs = state.remainingMs > 0 ? state.remainingMs : phaseDurationMs(state);
    return {
      ...state,
      isRunning: true,
      remainingMs,
      deadlineAt: now + remainingMs,
      phaseStartedAt: state.phaseStartedAt ?? now,
    };
  }
  return {
    ...state,
    isRunning: true,
    stopwatchStartedAt: now,
    stopwatchSessionStartedAt: state.stopwatchSessionStartedAt ?? now,
  };
}

export function pauseFocusTimer(state: FocusTimerState, now: number): FocusTimerState {
  if (!state.isRunning) return state;
  if (state.mode === "pomodoro") {
    const completed = advanceExpiredPomodoro(state, now);
    if (completed !== state) return completed;
    return {
      ...state,
      isRunning: false,
      remainingMs: getPomodoroRemainingMs(state, now),
      deadlineAt: null,
    };
  }
  return {
    ...state,
    isRunning: false,
    stopwatchElapsedMs: getStopwatchElapsedMs(state, now),
    stopwatchStartedAt: null,
  };
}

export function switchFocusMode(
  state: FocusTimerState,
  mode: FocusMode,
  now: number,
): FocusTimerState {
  if (state.mode === mode) return state;
  const paused = pauseFocusTimer(state, now);
  return { ...paused, mode };
}

export function resetFocusTimer(state: FocusTimerState): FocusTimerState {
  if (state.mode === "pomodoro") {
    return {
      ...state,
      isRunning: false,
      remainingMs: phaseDurationMs(state),
      deadlineAt: null,
      phaseStartedAt: null,
    };
  }
  return {
    ...state,
    isRunning: false,
    stopwatchElapsedMs: 0,
    stopwatchStartedAt: null,
    stopwatchSessionStartedAt: null,
    laps: [],
  };
}

export function setPomodoroPreset(
  state: FocusTimerState,
  focusMinutes: number,
  shortBreakMinutes: number,
): FocusTimerState {
  if (
    state.isRunning ||
    !Number.isInteger(focusMinutes) ||
    focusMinutes < 1 ||
    focusMinutes > 240 ||
    !Number.isInteger(shortBreakMinutes) ||
    shortBreakMinutes < 1 ||
    shortBreakMinutes > 30
  ) {
    return state;
  }
  const next = {
    ...state,
    focusMinutes,
    shortBreakMinutes,
    longBreakMinutes: Math.max(state.longBreakMinutes, shortBreakMinutes),
  };
  if (state.mode === "pomodoro" && state.phase === "focus") {
    next.remainingMs = focusMinutes * minute;
    next.phaseStartedAt = null;
    next.deadlineAt = null;
  }
  return next;
}

/** Prepare a fresh named Focus block from Vision without erasing session history. */
export function prepareFocusSession(
  state: FocusTimerState,
  focusMinutes: number,
  shortBreakMinutes: number,
  taskName: string,
): FocusTimerState {
  if (
    state.isRunning ||
    !Number.isInteger(focusMinutes) ||
    focusMinutes < 1 ||
    focusMinutes > 240 ||
    !Number.isInteger(shortBreakMinutes) ||
    shortBreakMinutes < 1 ||
    shortBreakMinutes > 30
  ) {
    return state;
  }
  return {
    ...state,
    mode: "pomodoro",
    phase: "focus",
    focusMinutes,
    shortBreakMinutes,
    longBreakMinutes: Math.max(state.longBreakMinutes, shortBreakMinutes),
    completedPomodoros: 0,
    isRunning: false,
    remainingMs: focusMinutes * minute,
    deadlineAt: null,
    phaseStartedAt: null,
    stopwatchElapsedMs: 0,
    stopwatchStartedAt: null,
    stopwatchSessionStartedAt: null,
    laps: [],
    taskName: taskName.slice(0, 160),
  };
}

export function setFocusTaskName(state: FocusTimerState, taskName: string): FocusTimerState {
  return { ...state, taskName: taskName.slice(0, 160) };
}

export function setFocusBackground(
  state: FocusTimerState,
  backgroundId: FocusBackgroundId,
): FocusTimerState {
  return { ...state, backgroundId };
}

export function completePomodoroPhase(state: FocusTimerState, now: number): FocusTimerState {
  if (state.mode !== "pomodoro") return state;
  const remainingMs = getPomodoroRemainingMs(state, now);
  const completedSessionMs = Math.max(0, phaseDurationMs(state) - remainingMs);
  const history = [...state.history];
  let completedPomodoros = state.completedPomodoros;
  let phase: FocusPhase;

  if (state.phase === "focus") {
    completedPomodoros += 1;
    phase = completedPomodoros % 4 === 0 ? "long-break" : "short-break";
    if (completedSessionMs >= 1_000) {
      const startedAt = state.phaseStartedAt ?? Math.max(0, now - completedSessionMs);
      history.push({
        id: `pomodoro-${Math.round(startedAt)}-${history.length}`,
        mode: "pomodoro",
        label: state.taskName.trim() || "Session de concentration",
        startedAt: new Date(startedAt).toISOString(),
        durationSeconds: Math.max(1, Math.round(completedSessionMs / 1_000)),
        backgroundId: state.backgroundId,
      });
    }
  } else {
    phase = "focus";
  }

  const next: FocusTimerState = {
    ...state,
    phase,
    completedPomodoros,
    isRunning: false,
    remainingMs: 0,
    deadlineAt: null,
    phaseStartedAt: null,
    history: history.slice(-40),
  };
  next.remainingMs = phaseDurationMs(next);
  return next;
}

export function advanceExpiredPomodoro(state: FocusTimerState, now: number): FocusTimerState {
  if (
    state.mode !== "pomodoro" ||
    !state.isRunning ||
    state.deadlineAt === null ||
    state.deadlineAt > now
  ) {
    return state;
  }
  return completePomodoroPhase(state, state.deadlineAt);
}

export function recordStopwatchLap(state: FocusTimerState, now: number): FocusTimerState {
  if (state.mode !== "stopwatch" || !state.isRunning) return state;
  const elapsedMs = getStopwatchElapsedMs(state, now);
  return {
    ...state,
    laps: [...state.laps, { id: `lap-${Math.round(now)}-${state.laps.length}`, elapsedMs }].slice(
      -20,
    ),
  };
}

export function finishStopwatch(state: FocusTimerState, now: number): FocusTimerState {
  if (state.mode !== "stopwatch") return state;
  const elapsedMs = getStopwatchElapsedMs(state, now);
  const startedAt = state.stopwatchSessionStartedAt ?? Math.max(0, now - elapsedMs);
  const history = [...state.history];
  if (elapsedMs >= 1_000) {
    history.push({
      id: `stopwatch-${Math.round(startedAt)}-${history.length}`,
      mode: "stopwatch",
      label: state.taskName.trim() || "Session au chronomètre",
      startedAt: new Date(startedAt).toISOString(),
      durationSeconds: Math.max(1, Math.round(elapsedMs / 1_000)),
      backgroundId: state.backgroundId,
    });
  }
  return {
    ...state,
    isRunning: false,
    stopwatchElapsedMs: 0,
    stopwatchStartedAt: null,
    stopwatchSessionStartedAt: null,
    laps: [],
    history: history.slice(-40),
  };
}

export function formatTimerValue(milliseconds: number) {
  const totalSeconds = Math.floor(Math.max(0, milliseconds) / 1_000);
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return hours > 0
    ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(Math.floor(totalSeconds / 60))}:${pad(seconds)}`;
}

export function formatSessionDuration(seconds: number) {
  const totalMinutes = Math.floor(Math.max(0, seconds) / 60);
  if (totalMinutes < 1) return `${Math.max(1, Math.round(seconds))} s`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours} h ${minutes} min` : `${totalMinutes} min`;
}

export function getTodayFocusStats(history: FocusSession[], now: number) {
  const today = new Date(now);
  const sessions = history.filter((session) => {
    const date = new Date(session.startedAt);
    return (
      date.getFullYear() === today.getFullYear() &&
      date.getMonth() === today.getMonth() &&
      date.getDate() === today.getDate()
    );
  });
  return {
    sessions: sessions.length,
    seconds: sessions.reduce((total, session) => total + session.durationSeconds, 0),
  };
}
