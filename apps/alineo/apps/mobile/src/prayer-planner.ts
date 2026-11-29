import type {
  PrayerMember,
  PrayerMemberKind,
  PrayerMemberStatus,
  PrayerWorkspace,
} from "../../../packages/domain/src";

export type PrayerMemberDraft = Pick<
  PrayerMember,
  "kind" | "name" | "description" | "urgent" | "important"
>;

function stamped(workspace: PrayerWorkspace, now: Date): PrayerWorkspace {
  return { ...workspace, updatedAt: now.toISOString() };
}

function replaceMilestone(
  workspace: PrayerWorkspace,
  sessionId: string,
  milestoneId: string,
  update: (
    milestone: PrayerWorkspace["sessions"][number]["milestones"][number],
  ) => PrayerWorkspace["sessions"][number]["milestones"][number],
  now: Date,
): PrayerWorkspace {
  return stamped(
    {
      ...workspace,
      sessions: workspace.sessions.map((session) =>
        session.id !== sessionId
          ? session
          : {
              ...session,
              milestones: session.milestones.map((milestone) =>
                milestone.id === milestoneId ? update(milestone) : milestone,
              ),
            },
      ),
    },
    now,
  );
}

export function addPrayerMember(
  workspace: PrayerWorkspace,
  draft: PrayerMemberDraft,
  id: string,
  now = new Date(),
): PrayerWorkspace {
  const timestamp = now.toISOString();
  const member: PrayerMember = {
    ...draft,
    id,
    status: "to-pray",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  let target: { sessionId: string; milestoneId: string } | undefined;
  let targetCount = Number.MAX_SAFE_INTEGER;
  for (const session of workspace.sessions) {
    for (const milestone of session.milestones) {
      if (milestone.memberIds.length < targetCount) {
        target = { sessionId: session.id, milestoneId: milestone.id };
        targetCount = milestone.memberIds.length;
      }
    }
  }
  const next = { ...workspace, members: [...workspace.members, member] };
  return target
    ? replaceMilestone(
        next,
        target.sessionId,
        target.milestoneId,
        (milestone) => ({ ...milestone, memberIds: [...milestone.memberIds, id] }),
        now,
      )
    : stamped(next, now);
}

export function updatePrayerMember(
  workspace: PrayerWorkspace,
  memberId: string,
  patch: Partial<PrayerMemberDraft & { status: PrayerMemberStatus }>,
  now = new Date(),
): PrayerWorkspace {
  return stamped(
    {
      ...workspace,
      members: workspace.members.map((member) =>
        member.id === memberId ? { ...member, ...patch, updatedAt: now.toISOString() } : member,
      ),
    },
    now,
  );
}

export function setPrayerMemberStatus(
  workspace: PrayerWorkspace,
  memberId: string,
  status: PrayerMemberStatus,
  now = new Date(),
): PrayerWorkspace {
  return updatePrayerMember(workspace, memberId, { status }, now);
}

export function removePrayerMember(
  workspace: PrayerWorkspace,
  memberId: string,
  now = new Date(),
): PrayerWorkspace {
  return stamped(
    {
      ...workspace,
      members: workspace.members.filter((member) => member.id !== memberId),
      sessions: workspace.sessions.map((session) => ({
        ...session,
        milestones: session.milestones.map((milestone) => ({
          ...milestone,
          memberIds: milestone.memberIds.filter((id) => id !== memberId),
        })),
      })),
    },
    now,
  );
}

export function togglePrayerAssignment(
  workspace: PrayerWorkspace,
  sessionId: string,
  milestoneId: string,
  memberId: string,
  now = new Date(),
): PrayerWorkspace {
  return replaceMilestone(
    workspace,
    sessionId,
    milestoneId,
    (milestone) => ({
      ...milestone,
      memberIds: milestone.memberIds.includes(memberId)
        ? milestone.memberIds.filter((id) => id !== memberId)
        : [...milestone.memberIds, memberId],
    }),
    now,
  );
}

export function togglePrayerMilestone(
  workspace: PrayerWorkspace,
  sessionId: string,
  milestoneId: string,
  today: string,
  now = new Date(),
): PrayerWorkspace {
  return replaceMilestone(
    workspace,
    sessionId,
    milestoneId,
    (milestone) => ({
      ...milestone,
      completedOn: milestone.completedOn === today ? undefined : today,
    }),
    now,
  );
}

export function resizePrayerSession(
  workspace: PrayerWorkspace,
  sessionId: string,
  durationHours: number,
  createId: () => string,
  now = new Date(),
): PrayerWorkspace {
  const session = workspace.sessions.find((item) => item.id === sessionId);
  if (!session) return workspace;
  const targetHours = Math.max(1, Math.min(6, Math.floor(durationHours)));
  const milestones = session.milestones.slice(0, targetHours);
  while (milestones.length < targetHours) {
    milestones.push({
      id: createId(),
      title: `Heure ${milestones.length + 1}`,
      memberIds: [],
    });
  }
  return stamped(
    {
      ...workspace,
      sessions: workspace.sessions.map((item) =>
        item.id === sessionId ? { ...item, milestones } : item,
      ),
    },
    now,
  );
}

export function adjustPrayerSessionStart(
  workspace: PrayerWorkspace,
  sessionId: string,
  halfHours: -1 | 1,
  now = new Date(),
): PrayerWorkspace {
  return stamped(
    {
      ...workspace,
      sessions: workspace.sessions.map((session) => {
        if (session.id !== sessionId) return session;
        const [hours, minutes] = session.startTime.split(":").map(Number);
        const adjusted = (hours * 60 + minutes + halfHours * 30 + 24 * 60) % (24 * 60);
        const startTime = `${String(Math.floor(adjusted / 60)).padStart(2, "0")}:${String(adjusted % 60).padStart(2, "0")}`;
        return { ...session, startTime };
      }),
    },
    now,
  );
}

export function addPrayerSession(
  workspace: PrayerWorkspace,
  sessionId: string,
  milestoneId: string,
  now = new Date(),
): PrayerWorkspace {
  const existingTimes = new Set(workspace.sessions.map((session) => session.startTime));
  const startTime =
    ["12:00", "16:00", "09:00", "18:00", "14:00"].find((time) => !existingTimes.has(time)) ??
    "10:00";
  return stamped(
    {
      ...workspace,
      sessions: [
        ...workspace.sessions,
        {
          id: sessionId,
          title: `Temps ${workspace.sessions.length + 1}`,
          startTime,
          milestones: [{ id: milestoneId, title: "Heure 1", memberIds: [] }],
        },
      ],
    },
    now,
  );
}

export function removePrayerSession(
  workspace: PrayerWorkspace,
  sessionId: string,
  now = new Date(),
): PrayerWorkspace {
  if (workspace.sessions.length <= 2) return workspace;
  return stamped(
    { ...workspace, sessions: workspace.sessions.filter((session) => session.id !== sessionId) },
    now,
  );
}

export function prayerMemberKindLabel(kind: PrayerMemberKind) {
  return kind === "family" ? "Famille entière" : "Personne";
}

export function prayerStatusLabel(status: PrayerMemberStatus) {
  switch (status) {
    case "in-prayer":
      return "En prière";
    case "follow-up":
      return "À suivre";
    default:
      return "À prier";
  }
}

export function nextPrayerStatus(status: PrayerMemberStatus): PrayerMemberStatus {
  switch (status) {
    case "to-pray":
      return "in-prayer";
    case "in-prayer":
      return "follow-up";
    default:
      return "to-pray";
  }
}

export function prayerMemberQuadrant(member: Pick<PrayerMember, "urgent" | "important">) {
  if (member.urgent && member.important) return "priority" as const;
  if (!member.urgent && member.important) return "plan" as const;
  if (member.urgent && !member.important) return "share" as const;
  return "watch" as const;
}
