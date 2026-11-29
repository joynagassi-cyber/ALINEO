import type { VisionRoutine } from "../../../packages/domain/src";
import { visionKindLabels } from "./vision-planner";

export const visionReminderIdentifierPrefix = "alineo-vision-";
export const maxScheduledVisionReminders = 60;

export interface VisionReminderRequest {
  identifier: string;
  routineId: string;
  title: string;
  body: string;
  /** JavaScript weekday numbering: Sunday is 0. */
  dayOfWeek: number;
  /** Expo's native weekly trigger numbering: Sunday is 1. */
  weekday: number;
  hour: number;
  minute: number;
  nextAt: number;
  fingerprint: string;
}

export interface VisionReminderPlan {
  reminders: VisionReminderRequest[];
  total: number;
  deferred: number;
}

export interface ExistingVisionReminder {
  identifier: string;
  fingerprint?: string;
}

export function buildVisionReminderPlan(
  routines: VisionRoutine[],
  now = new Date(),
  limit = maxScheduledVisionReminders,
): VisionReminderPlan {
  const candidates: VisionReminderRequest[] = [];
  for (const routine of routines) {
    if (!routine.active || !routine.reminderTime || !routine.daysOfWeek.length) continue;
    const match = /^(\d{2}):(\d{2})$/.exec(routine.reminderTime);
    if (!match) continue;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) continue;
    const body = `${visionKindLabels[routine.kind]} · prenez ce temps à votre rythme.`;
    for (const dayOfWeek of new Set(routine.daysOfWeek)) {
      if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) continue;
      const fingerprint = JSON.stringify([routine.title, body, dayOfWeek, hour, minute]);
      candidates.push({
        identifier: `${visionReminderIdentifierPrefix}${encodeURIComponent(routine.id)}-${dayOfWeek}`,
        routineId: routine.id,
        title: `Temps pour ${routine.title}`,
        body,
        dayOfWeek,
        weekday: dayOfWeek + 1,
        hour,
        minute,
        nextAt: nextOccurrence(now, dayOfWeek, hour, minute),
        fingerprint,
      });
    }
  }

  candidates.sort((a, b) => a.nextAt - b.nextAt || a.identifier.localeCompare(b.identifier));
  const boundedLimit = Number.isFinite(limit)
    ? Math.max(0, Math.floor(limit))
    : maxScheduledVisionReminders;
  const reminders = candidates.slice(0, boundedLimit);
  return { reminders, total: candidates.length, deferred: candidates.length - reminders.length };
}

export function reconcileVisionReminders(
  existing: ExistingVisionReminder[],
  desired: VisionReminderRequest[],
) {
  const wanted = new Map(desired.map((reminder) => [reminder.identifier, reminder]));
  const currentlyScheduled = new Map(existing.map((reminder) => [reminder.identifier, reminder]));
  const cancel = existing
    .filter((reminder) => {
      if (!reminder.identifier.startsWith(visionReminderIdentifierPrefix)) return false;
      const next = wanted.get(reminder.identifier);
      return !next || next.fingerprint !== reminder.fingerprint;
    })
    .map((reminder) => reminder.identifier);
  const schedule = desired.filter((reminder) => {
    const existingReminder = currentlyScheduled.get(reminder.identifier);
    return !existingReminder || existingReminder.fingerprint !== reminder.fingerprint;
  });
  return { cancel, schedule };
}

function nextOccurrence(now: Date, dayOfWeek: number, hour: number, minute: number) {
  const candidate = new Date(now);
  const dayOffset = (dayOfWeek - candidate.getDay() + 7) % 7;
  candidate.setDate(candidate.getDate() + dayOffset);
  candidate.setHours(hour, minute, 0, 0);
  if (candidate.getTime() <= now.getTime()) candidate.setDate(candidate.getDate() + 7);
  return candidate.getTime();
}
