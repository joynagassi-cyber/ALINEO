import { z } from "zod";

export const focusModeSchema = z.enum(["pomodoro", "stopwatch"]);
export const focusBackgroundIdSchema = z.enum(["canopy", "tide", "dusk"]);
export const MAX_FOCUS_HISTORY = 500;
export const MAX_COMPLETED_POMODOROS = 100_000;

export const focusSessionSchema = z.object({
  id: z.string().trim().min(1).max(120),
  mode: focusModeSchema,
  label: z.string().trim().max(160),
  startedAt: z.iso.datetime({ offset: true }),
  durationSeconds: z.number().int().min(1).max(86_400),
  backgroundId: focusBackgroundIdSchema,
});

function checkUniqueHistoryIds(
  workspace: { history: readonly { id: string }[] },
  ctx: z.RefinementCtx,
) {
  const seen = new Set<string>();
  for (let i = 0; i < workspace.history.length; i += 1) {
    const id = workspace.history[i]?.id;
    if (!id) continue;
    if (seen.has(id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["history", i, "id"],
        message: "Duplicate focus session id.",
      });
    }
    seen.add(id);
  }
}

export const focusWorkspaceSchema = z
  .object({
    id: z.literal("default").default("default"),
    ownerKey: z.string().trim().min(1).max(64).optional(),
    version: z.number().int().min(0).default(0),
    mode: focusModeSchema.default("pomodoro"),
    focusMinutes: z.number().int().min(1).max(240).default(25),
    shortBreakMinutes: z.number().int().min(1).max(30).default(5),
    longBreakMinutes: z.number().int().min(1).max(60).default(15),
    completedPomodoros: z.number().int().min(0).max(MAX_COMPLETED_POMODOROS).default(0),
    backgroundId: focusBackgroundIdSchema.default("canopy"),
    taskName: z.string().trim().max(160).default(""),
    history: z.array(focusSessionSchema).max(MAX_FOCUS_HISTORY).default([]),
    updatedAt: z.iso.datetime({ offset: true }).optional(),
  })
  .superRefine(checkUniqueHistoryIds);

/** Strict PUT contract: rejects empty `{}` or partial payloads that would reset preferences. */
export const focusWorkspacePutSchema = z
  .object({
    id: z.literal("default").default("default"),
    ownerKey: z.string().trim().min(1).max(64).optional(),
    version: z.number().int().min(0).optional().default(0),
    mode: focusModeSchema,
    focusMinutes: z.number().int().min(1).max(240),
    shortBreakMinutes: z.number().int().min(1).max(30),
    longBreakMinutes: z.number().int().min(1).max(60),
    completedPomodoros: z.number().int().min(0).max(MAX_COMPLETED_POMODOROS),
    backgroundId: focusBackgroundIdSchema,
    taskName: z.string().trim().max(160),
    history: z.array(focusSessionSchema).max(MAX_FOCUS_HISTORY),
    updatedAt: z.iso.datetime({ offset: true }).optional(),
  })
  .superRefine(checkUniqueHistoryIds);

export type FocusWorkspace = z.infer<typeof focusWorkspaceSchema>;
export type FocusSessionRecord = z.infer<typeof focusSessionSchema>;

export function createDefaultFocusWorkspace(): FocusWorkspace {
  return {
    id: "default",
    version: 0,
    mode: "pomodoro",
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    completedPomodoros: 0,
    backgroundId: "canopy",
    taskName: "",
    history: [],
  };
}

/**
 * Merges two Focus workspaces monotonically on the server:
 * - History is deduplicated by session id, ordered oldest-to-newest, and capped at MAX_FOCUS_HISTORY.
 * - completedPomodoros never decreases, reflects newly retained Pomodoro sessions, and is bounded
 *   to MAX_COMPLETED_POMODOROS so the saved record always satisfies focusWorkspaceSchema.
 * - version increments monotonically so concurrent or out-of-order PUTs never erase sessions.
 */
export function mergeFocusWorkspaces(
  existing: FocusWorkspace | null,
  incoming: FocusWorkspace,
  nowIso = new Date().toISOString(),
): FocusWorkspace {
  const existingIds = new Set((existing?.history ?? []).map((session) => session.id));
  const byId = new Map<string, FocusSessionRecord>();
  for (const session of existing?.history ?? []) {
    byId.set(session.id, session);
  }
  for (const session of incoming.history) {
    if (!byId.has(session.id)) {
      byId.set(session.id, session);
    }
  }
  const mergedHistory = [...byId.values()]
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id))
    .slice(-MAX_FOCUS_HISTORY);

  const addedPomodoros = mergedHistory.filter(
    (session) => session.mode === "pomodoro" && !existingIds.has(session.id),
  ).length;
  const mergedPomodoroCount = mergedHistory.filter((session) => session.mode === "pomodoro").length;
  const completedPomodoros = Math.min(
    MAX_COMPLETED_POMODOROS,
    Math.max(
      (existing?.completedPomodoros ?? 0) + addedPomodoros,
      incoming.completedPomodoros,
      mergedPomodoroCount,
    ),
  );

  return focusWorkspaceSchema.parse({
    ...incoming,
    id: "default",
    version: (existing?.version ?? 0) + 1,
    completedPomodoros,
    history: mergedHistory,
    updatedAt: nowIso,
  });
}
