import assert from "node:assert/strict";
import test from "node:test";
import type { CalendarEvent, Mail } from "../../../packages/domain/src";
import { selectTodayEvents, selectUnreadMail } from "../src/screens/today/model.ts";

function event(id: string, start: string, allDay = true): CalendarEvent {
  return {
    id,
    calendarId: "demo",
    title: `Événement ${id}`,
    start,
    end: start,
    allDay,
    timeZone: "UTC",
    location: "",
    description: "",
    attendees: [],
  };
}

function mail(id: string, unread: boolean): Mail {
  return {
    id,
    threadId: `thread-${id}`,
    from: "demo@example.test",
    sender: "Exemple",
    to: [],
    subject: `Courriel ${id}`,
    body: "Message de démonstration.",
    date: "2026-01-01T12:00:00.000Z",
    unread,
    label: "INBOX",
    attachments: [],
  };
}

test("today dashboard filters events by local calendar date and sorts them by start", () => {
  const events = [
    event("later", "2026-06-12T15:00:00.000Z", false),
    event("other-day", "2026-06-11"),
    event("earlier", "2026-06-12T08:00:00.000Z", false),
    event("all-day", "2026-06-12"),
  ];

  assert.deepEqual(
    selectTodayEvents(events, "2026-06-12").map((item) => item.id),
    ["all-day", "earlier", "later"],
  );
  assert.deepEqual(
    events.map((item) => item.id),
    ["later", "other-day", "earlier", "all-day"],
  );
});

test("today dashboard selects unread mail without manufacturing counts", () => {
  const messages = [mail("read", false), mail("unread-1", true), mail("unread-2", true)];

  assert.deepEqual(
    selectUnreadMail(messages).map((item) => item.id),
    ["unread-1", "unread-2"],
  );
  assert.equal(selectUnreadMail([]).length, 0);
});
