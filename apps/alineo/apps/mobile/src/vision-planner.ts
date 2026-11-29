import type {
  VisionCompletion,
  VisionRoutine,
  VisionWorkspace,
} from "../../../packages/domain/src";

export const visionWeekdays = [
  { value: 1, short: "Lu", label: "Lundi" },
  { value: 2, short: "Ma", label: "Mardi" },
  { value: 3, short: "Me", label: "Mercredi" },
  { value: 4, short: "Je", label: "Jeudi" },
  { value: 5, short: "Ve", label: "Vendredi" },
  { value: 6, short: "Sa", label: "Samedi" },
  { value: 0, short: "Di", label: "Dimanche" },
] as const;

export const visionKindLabels = {
  prayer: "Prière",
  scripture: "Lecture biblique",
  "spiritual-reading": "Lecture spirituelle",
  meditation: "Méditation",
  silence: "Silence et présence de Dieu",
  worship: "Louange",
  custom: "Autre pratique",
} as const;

export function localDayStamp(value = new Date()) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export function routinesScheduledForDay(routines: VisionRoutine[], day: number) {
  return routines.filter((routine) => routine.active && routine.daysOfWeek.includes(day));
}

export function completionForDay(completions: VisionCompletion[], routineId: string, date: string) {
  return completions.find(
    (completion) => completion.routineId === routineId && completion.completedOn === date,
  );
}

export function daySummary(workspace: VisionWorkspace, date = new Date()) {
  const dateKey = localDayStamp(date);
  const routines = routinesScheduledForDay(workspace.routines, date.getDay());
  const completed = routines.filter((routine) =>
    completionForDay(workspace.completions, routine.id, dateKey),
  );
  return {
    date: dateKey,
    routines,
    completed,
    remaining: routines.filter((routine) => !completed.some((item) => item.id === routine.id)),
    progress: routines.length ? Math.round((completed.length / routines.length) * 100) : null,
  };
}

export function weekSummary(workspace: VisionWorkspace, now = new Date()) {
  const mondayOffset = (now.getDay() + 6) % 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset);
  return visionWeekdays.map((weekday, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    const dateKey = localDayStamp(date);
    const routines = routinesScheduledForDay(workspace.routines, weekday.value);
    const completed = routines.filter((routine) =>
      completionForDay(workspace.completions, routine.id, dateKey),
    );
    return {
      ...weekday,
      date: dateKey,
      scheduled: routines.length,
      completed: completed.length,
      isToday: dateKey === localDayStamp(now),
    };
  });
}

export function toggleVisionCompletion(
  workspace: VisionWorkspace,
  routine: VisionRoutine,
  now = new Date(),
): VisionWorkspace {
  const completedOn = localDayStamp(now);
  const exists = completionForDay(workspace.completions, routine.id, completedOn);
  const completions = exists
    ? workspace.completions.filter(
        (completion) =>
          !(completion.routineId === routine.id && completion.completedOn === completedOn),
      )
    : [
        ...workspace.completions,
        {
          id: createId(),
          routineId: routine.id,
          routineTitle: routine.title,
          kind: routine.kind,
          completedOn,
          completedAt: now.toISOString(),
        },
      ];
  return { ...workspace, completions: completions.slice(-5000), updatedAt: now.toISOString() };
}

function createId() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
