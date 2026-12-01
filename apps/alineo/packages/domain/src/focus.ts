import { z } from "zod";

export const focusModeSchema = z.enum(["pomodoro", "stopwatch"]);
export const focusBackgroundIdSchema = z.enum(["canopy", "tide", "dusk"]);

export const focusSessionSchema = z.object({
  id: z.string().trim().min(1).max(120),
  mode: focusModeSchema,
  label: z.string().trim().max(160),
  startedAt: z.iso.datetime({ offset: true }),
  durationSeconds: z.number().int().min(1).max(86_400),
  backgroundId: focusBackgroundIdSchema,
});

export const focusWorkspaceSchema = z
  .object({
    id: z.literal("default").default("default"),
    mode: focusModeSchema.default("pomodoro"),
    focusMinutes: z.number().int().min(1).max(240).default(25),
    shortBreakMinutes: z.number().int().min(1).max(30).default(5),
    longBreakMinutes: z.number().int().min(1).max(60).default(15),
    completedPomodoros: z.number().int().min(0).max(100_000).default(0),
    backgroundId: focusBackgroundIdSchema.default("canopy"),
    taskName: z.string().trim().max(160).default(""),
    history: z.array(focusSessionSchema).max(500).default([]),
    updatedAt: z.iso.datetime({ offset: true }).optional(),
  })
  .superRefine((workspace, ctx) => {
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
  });

export type FocusWorkspace = z.infer<typeof focusWorkspaceSchema>;
export type FocusSessionRecord = z.infer<typeof focusSessionSchema>;

export function createDefaultFocusWorkspace(): FocusWorkspace {
  return {
    id: "default",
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
