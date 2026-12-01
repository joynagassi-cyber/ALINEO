import type { CalendarEvent, Mail } from "../../../../../packages/domain/src";
import { localDateTime } from "../../date-time";

export function todayDate(now = new Date()) {
  return localDateTime(now.toISOString(), Intl.DateTimeFormat().resolvedOptions().timeZone).date;
}

export function eventDate(event: CalendarEvent) {
  return event.allDay ? event.start : localDateTime(event.start, event.timeZone).date;
}

export function selectTodayEvents(events: CalendarEvent[], date: string): CalendarEvent[] {
  return events
    .filter((event) => eventDate(event) === date)
    .sort((a, b) => a.start.localeCompare(b.start));
}

export function selectUnreadMail(messages: Mail[]): Mail[] {
  return messages.filter((message) => message.unread);
}
