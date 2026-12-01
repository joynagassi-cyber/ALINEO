import type { FocusWorkspace } from "../../../packages/domain/src/focus";
import type { FocusSession, FocusTimerState } from "./focus-timer";

const MAX_SYNCED_SESSIONS = 500;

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
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, MAX_SYNCED_SESSIONS);
}

/** Extracts the server-persisted subset of FocusTimerState without ephemeral countdown fields. */
export function toFocusWorkspacePayload(state: FocusTimerState): FocusWorkspace {
  return {
    id: "default",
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

/**
 * Merges a remote FocusWorkspace into local state without interrupting an active timer
 * or dropping offline-recorded local sessions.
 */
export function mergeRemoteFocusWorkspace(
  local: FocusTimerState,
  remote: FocusWorkspace,
): FocusTimerState {
  const mergedHistory = deduplicateSessions([...local.history, ...remote.history]);
  const completedPomodoros = Math.max(local.completedPomodoros, remote.completedPomodoros);

  if (local.isRunning) {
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
