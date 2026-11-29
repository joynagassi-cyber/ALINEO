import { z } from "zod";

export const VISION_ROUTINE_KINDS = [
  "prayer",
  "scripture",
  "spiritual-reading",
  "meditation",
  "silence",
  "worship",
  "custom",
] as const;

export type VisionRoutineKind = (typeof VISION_ROUTINE_KINDS)[number];

export interface VisionRoutine {
  id: string;
  title: string;
  kind: VisionRoutineKind;
  durationMinutes: number;
  /** JavaScript weekday numbers: Sunday is 0. An empty list means not scheduled. */
  daysOfWeek: number[];
  /** Device-local 24-hour time. Reminders are optional and never imply a completed practice. */
  reminderTime?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VisionCompletion {
  id: string;
  routineId: string;
  routineTitle: string;
  kind: VisionRoutineKind;
  completedOn: string;
  completedAt: string;
}

export interface VisionWorkspace {
  id: "default";
  routines: VisionRoutine[];
  completions: VisionCompletion[];
  updatedAt: string;
}

const idSchema = z.string().trim().min(1).max(120);
const dateTimeSchema = z.iso.datetime({ offset: true });
const timeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);

export const visionRoutineSchema = z.object({
  id: idSchema,
  title: z.string().trim().min(1).max(120),
  kind: z.enum(VISION_ROUTINE_KINDS),
  durationMinutes: z.number().int().min(1).max(240),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7),
  reminderTime: timeSchema.optional(),
  active: z.boolean(),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});

export const visionCompletionSchema = z.object({
  id: idSchema,
  routineId: idSchema,
  routineTitle: z.string().trim().min(1).max(120),
  kind: z.enum(VISION_ROUTINE_KINDS),
  completedOn: z.iso.date(),
  completedAt: dateTimeSchema,
});

export const visionWorkspaceSchema = z
  .object({
    id: z.literal("default"),
    routines: z.array(visionRoutineSchema).max(100),
    completions: z.array(visionCompletionSchema).max(5000),
    updatedAt: dateTimeSchema,
  })
  .superRefine((workspace, context) => {
    const routineIds = new Set<string>();
    for (const [index, routine] of workspace.routines.entries()) {
      if (routineIds.has(routine.id)) {
        context.addIssue({
          code: "custom",
          path: ["routines", index, "id"],
          message: "Each Vision routine must have a unique ID.",
        });
      }
      routineIds.add(routine.id);
      if (new Set(routine.daysOfWeek).size !== routine.daysOfWeek.length) {
        context.addIssue({
          code: "custom",
          path: ["routines", index, "daysOfWeek"],
          message: "A weekday can only appear once in a routine schedule.",
        });
      }
    }

    const completionKeys = new Set<string>();
    for (const [index, completion] of workspace.completions.entries()) {
      const key = `${completion.routineId}:${completion.completedOn}`;
      if (completionKeys.has(key)) {
        context.addIssue({
          code: "custom",
          path: ["completions", index],
          message: "A routine can only be marked complete once per day.",
        });
      }
      completionKeys.add(key);
    }
  });

/** Empty means exactly that: no spiritual commitment or routine is created without the user's choice. */
export function createDefaultVisionWorkspace(now = new Date()): VisionWorkspace {
  return {
    id: "default",
    routines: [],
    completions: [],
    updatedAt: now.toISOString(),
  };
}
