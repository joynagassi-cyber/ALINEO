import assert from "node:assert/strict";
import { test } from "node:test";
import { createDefaultPrayerWorkspace, prayerWorkspaceSchema } from "../../../packages/domain/src";
import {
  addPrayerMember,
  addPrayerSession,
  adjustPrayerSessionStart,
  nextPrayerStatus,
  prayerMemberQuadrant,
  removePrayerMember,
  removePrayerSession,
  resizePrayerSession,
  togglePrayerAssignment,
  togglePrayerMilestone,
  updatePrayerMember,
} from "../src/prayer-planner";

const now = new Date("2026-11-23T10:00:00.000Z");
const draft = {
  kind: "family" as const,
  name: "Ahouansou",
  description: "Paix et santé pour toute la famille.",
  urgent: true,
  important: true,
};

test("a new prayer plan starts with two daily periods and one-hour milestones", () => {
  const workspace = createDefaultPrayerWorkspace(now);
  assert.equal(workspace.sessions.length, 2);
  assert.deepEqual(
    workspace.sessions.map((session) => session.startTime),
    ["06:00", "20:00"],
  );
  assert.deepEqual(
    workspace.sessions.map((session) => session.milestones.length),
    [1, 1],
  );
  assert.equal(prayerWorkspaceSchema.parse(workspace).id, "default");
});

test("new people and family entries are spread across the least-populated hourly milestones", () => {
  const empty = createDefaultPrayerWorkspace(now);
  const first = addPrayerMember(empty, draft, "family-1", now);
  const second = addPrayerMember(
    first,
    { ...draft, kind: "person", name: "Marie" },
    "person-1",
    now,
  );
  const third = addPrayerMember(second, { ...draft, name: "Famille Kora" }, "family-2", now);
  assert.deepEqual(
    third.sessions.map((session) => session.milestones[0]?.memberIds),
    [["family-1", "family-2"], ["person-1"]],
  );
  assert.equal(third.members[0]?.kind, "family");
  assert.equal(third.members[0]?.name, "Ahouansou");
  assert.equal(prayerWorkspaceSchema.parse(third).members.length, 3);
});

test("a person can be assigned to or removed from an individual hourly milestone", () => {
  const workspace = addPrayerMember(createDefaultPrayerWorkspace(now), draft, "family-1", now);
  const morning = workspace.sessions[0];
  const evening = workspace.sessions[1];
  assert.ok(morning);
  assert.ok(evening);
  const morningHour = morning.milestones[0];
  const eveningHour = evening.milestones[0];
  assert.ok(morningHour);
  assert.ok(eveningHour);
  const additionallyAssigned = togglePrayerAssignment(
    workspace,
    evening.id,
    eveningHour.id,
    "family-1",
    now,
  );
  assert.deepEqual(additionallyAssigned.sessions[1]?.milestones[0]?.memberIds, ["family-1"]);
  const removedFromMorning = togglePrayerAssignment(
    additionallyAssigned,
    morning.id,
    morningHour.id,
    "family-1",
    now,
  );
  assert.deepEqual(removedFromMorning.sessions[0]?.milestones[0]?.memberIds, []);
  assert.doesNotThrow(() => prayerWorkspaceSchema.parse(removedFromMorning));
});

test("editing a prayer entry preserves its ID and updates its stage and priority", () => {
  const workspace = addPrayerMember(createDefaultPrayerWorkspace(now), draft, "family-1", now);
  const updated = updatePrayerMember(
    workspace,
    "family-1",
    { urgent: false, status: "in-prayer" },
    new Date("2026-11-23T11:00:00.000Z"),
  );
  assert.equal(updated.members[0]?.id, "family-1");
  assert.equal(updated.members[0]?.urgent, false);
  assert.equal(updated.members[0]?.status, "in-prayer");
  assert.equal(nextPrayerStatus("to-pray"), "in-prayer");
  assert.equal(nextPrayerStatus("in-prayer"), "follow-up");
  assert.equal(nextPrayerStatus("follow-up"), "to-pray");
  assert.equal(prayerMemberQuadrant({ urgent: true, important: true }), "priority");
  assert.equal(prayerMemberQuadrant({ urgent: false, important: true }), "plan");
  assert.equal(prayerMemberQuadrant({ urgent: true, important: false }), "share");
  assert.equal(prayerMemberQuadrant({ urgent: false, important: false }), "watch");
});

test("removing a person clears their assignments from every hourly milestone", () => {
  let workspace = addPrayerMember(createDefaultPrayerWorkspace(now), draft, "family-1", now);
  const firstSession = workspace.sessions[0];
  assert.ok(firstSession);
  workspace = resizePrayerSession(workspace, firstSession.id, 2, () => "hour-2", now);
  workspace = {
    ...workspace,
    sessions: workspace.sessions.map((session) => ({
      ...session,
      milestones: session.milestones.map((milestone) => ({
        ...milestone,
        memberIds: ["family-1"],
      })),
    })),
  };
  const removed = removePrayerMember(workspace, "family-1", now);
  assert.deepEqual(removed.members, []);
  assert.equal(
    removed.sessions
      .flatMap((session) => session.milestones)
      .every((milestone) => milestone.memberIds.length === 0),
    true,
  );
  assert.doesNotThrow(() => prayerWorkspaceSchema.parse(removed));
});

test("hourly milestones can be expanded or reduced but never removed entirely", () => {
  const workspace = createDefaultPrayerWorkspace(now);
  const session = workspace.sessions[0];
  assert.ok(session);
  const sessionId = session.id;
  let nextId = 0;
  const expanded = resizePrayerSession(workspace, sessionId, 3, () => `hour-${++nextId}`, now);
  assert.equal(expanded.sessions[0]?.milestones.length, 3);
  assert.equal(expanded.sessions[0]?.milestones[2]?.title, "Heure 3");
  const reduced = resizePrayerSession(expanded, sessionId, 0, () => "unused", now);
  assert.equal(reduced.sessions[0]?.milestones.length, 1);
  assert.equal(prayerWorkspaceSchema.parse(expanded).sessions[0]?.milestones.length, 3);
});

test("daily check-offs belong to a date, session times move in half-hour increments, and two periods remain", () => {
  const workspace = createDefaultPrayerWorkspace(now);
  const session = workspace.sessions[0];
  assert.ok(session);
  const milestone = session.milestones[0];
  assert.ok(milestone);
  const checked = togglePrayerMilestone(workspace, session.id, milestone.id, "2026-11-23", now);
  assert.equal(checked.sessions[0]?.milestones[0]?.completedOn, "2026-11-23");
  const unchecked = togglePrayerMilestone(checked, session.id, milestone.id, "2026-11-23", now);
  assert.equal(unchecked.sessions[0]?.milestones[0]?.completedOn, undefined);
  const nextDay = togglePrayerMilestone(checked, session.id, milestone.id, "2026-11-24", now);
  assert.equal(nextDay.sessions[0]?.milestones[0]?.completedOn, "2026-11-24");
  const moved = adjustPrayerSessionStart(workspace, session.id, -1, now);
  assert.equal(moved.sessions[0]?.startTime, "05:30");
  const wrapped = adjustPrayerSessionStart(moved, session.id, -1, now);
  assert.equal(wrapped.sessions[0]?.startTime, "05:00");
  const midnight = {
    ...workspace,
    sessions: workspace.sessions.map((item) =>
      item.id === session.id ? { ...item, startTime: "00:00" } : item,
    ),
  };
  assert.equal(
    adjustPrayerSessionStart(midnight, session.id, -1, now).sessions[0]?.startTime,
    "23:30",
  );
  assert.equal(removePrayerSession(workspace, session.id, now).sessions.length, 2);
});

test("a third daily prayer period can be added and later removed", () => {
  const workspace = createDefaultPrayerWorkspace(now);
  const extended = addPrayerSession(workspace, "session-3", "hour-3", now);
  assert.equal(extended.sessions.length, 3);
  assert.equal(extended.sessions[2]?.milestones[0]?.title, "Heure 1");
  const reduced = removePrayerSession(extended, "session-3", now);
  assert.equal(reduced.sessions.length, 2);
});
