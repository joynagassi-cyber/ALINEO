import { type FocusWorkspace, MAX_FOCUS_HISTORY } from "../../../packages/domain/src/focus";
import type { FocusSession, FocusTimerState } from "./focus-timer";

/**
 * Deduplicates sessions by id and orders chronologically (oldest -> newest)
 * to match `focus-timer.ts` (`slice(-40)` keeps the most recent sessions).
 */
function deduplicateSessions(sessions: readonly FocusSession[]): FocusSession[] {
  const byId = new Map<string, FocusSession>();
  for (const session of sessions) {
    const id = session.id.trim();
    if (!id || byId.has(id)) continue;
    byId.set(id, {
      ...session,
      id,
      label: session.label.trim().slice(0, 160),
      durationSeconds: Math.max(1, Math.min(86_400, Math.round(session.durationSeconds))),
    });
  }
  return [...byId.values()]
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id))
    .slice(-MAX_FOCUS_HISTORY);
}

/** Stable per-account storage scope so switching accounts never leaks Focus history on shared devices. */
export function focusStorageScope(mode: "sample" | "live", email?: string, name?: string): string {
  if (mode === "sample") return "sample";
  const identity = email?.trim().toLowerCase() || name?.trim().toLowerCase() || "live";
  return `live-${identity}`;
}

/** Opaque, deterministic local fallback scope derived from the active session token (never stores raw token). */
export function sessionFallbackScope(token: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `session-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

/** Merges stored local history/counts into in-memory state when the user edited Focus before hydration finished. */
export function mergeStoredFocusState(
  current: FocusTimerState,
  stored: FocusTimerState,
): FocusTimerState {
  const mergedHistory = deduplicateSessions([...stored.history, ...current.history]);
  const mergedPomodoroCount = mergedHistory.filter((session) => session.mode === "pomodoro").length;
  return {
    ...current,
    completedPomodoros: Math.max(
      current.completedPomodoros,
      stored.completedPomodoros,
      mergedPomodoroCount,
    ),
    history: mergedHistory,
  };
}

/** Extracts the server-persisted subset of FocusTimerState without ephemeral countdown fields. */
export function toFocusWorkspacePayload(state: FocusTimerState): FocusWorkspace {
  return {
    id: "default",
    version: 0,
    mode: state.mode,
    focusMinutes: state.focusMinutes,
    shortBreakMinutes: state.shortBreakMinutes,
    longBreakMinutes: state.longBreakMinutes,
    completedPomodoros: state.completedPomodoros,
    backgroundId: state.backgroundId,
    taskName: state.taskName.trim().slice(0, 160),
    history: deduplicateSessions(state.history),
  };
}

/** Canonical JSON key for comparing persisted Focus payloads (ignoring server-managed version/updatedAt). */
export function focusSyncFingerprint(payload: FocusWorkspace): string {
  return JSON.stringify({
    mode: payload.mode,
    focusMinutes: payload.focusMinutes,
    shortBreakMinutes: payload.shortBreakMinutes,
    longBreakMinutes: payload.longBreakMinutes,
    completedPomodoros: payload.completedPomodoros,
    backgroundId: payload.backgroundId,
    taskName: payload.taskName,
    history: payload.history,
  });
}

function hasActiveOrPausedProgress(state: FocusTimerState): boolean {
  if (state.isRunning) return true;
  if (state.stopwatchElapsedMs > 0 || state.laps.length > 0) return true;
  const fullPhaseMs =
    state.phase === "focus"
      ? state.focusMinutes * 60_000
      : state.phase === "short-break"
        ? state.shortBreakMinutes * 60_000
        : state.longBreakMinutes * 60_000;
  return state.remainingMs !== fullPhaseMs;
}

/**
 * Merges a remote FocusWorkspace into local state without interrupting an active/paused timer,
 * clobbering in-flight local edits, or dropping offline-recorded sessions.
 */
export function mergeRemoteFocusWorkspace(
  local: FocusTimerState,
  remote: FocusWorkspace,
  options: { hasLocalEdits?: boolean } = {},
): FocusTimerState {
  const mergedHistory = deduplicateSessions([...local.history, ...remote.history]);
  const mergedPomodoroCount = mergedHistory.filter((session) => session.mode === "pomodoro").length;
  const completedPomodoros = Math.max(
    local.completedPomodoros,
    remote.completedPomodoros,
    mergedPomodoroCount,
  );

  if (options.hasLocalEdits || hasActiveOrPausedProgress(local)) {
    return {
      ...local,
      completedPomodoros,
      history: mergedHistory,
    };
  }

  const adoptRemotePrefs =
    local.history.length === 0 &&
    local.completedPomodoros === 0 &&
    (remote.history.length > 0 || remote.completedPomodoros > 0 || Boolean(remote.updatedAt));

  if (!adoptRemotePrefs) {
    return {
      ...local,
      completedPomodoros,
      history: mergedHistory,
    };
  }

  const nextRemainingMs =
    local.phase === "focus"
      ? remote.focusMinutes * 60_000
      : local.phase === "short-break"
        ? remote.shortBreakMinutes * 60_000
        : remote.longBreakMinutes * 60_000;

  return {
    ...local,
    mode: remote.mode,
    focusMinutes: remote.focusMinutes,
    shortBreakMinutes: remote.shortBreakMinutes,
    longBreakMinutes: remote.longBreakMinutes,
    remainingMs: nextRemainingMs,
    backgroundId: remote.backgroundId,
    taskName: remote.taskName,
    completedPomodoros,
    history: mergedHistory,
  };
}
