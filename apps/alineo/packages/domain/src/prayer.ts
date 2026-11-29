import { z } from "zod";

export type PrayerMemberKind = "person" | "family";
export type PrayerMemberStatus = "to-pray" | "in-prayer" | "follow-up";

export interface PrayerMember {
  id: string;
  kind: PrayerMemberKind;
  name: string;
  description: string;
  urgent: boolean;
  important: boolean;
  status: PrayerMemberStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PrayerMilestone {
  id: string;
  title: string;
  memberIds: string[];
  completedOn?: string;
}

export interface PrayerSession {
  id: string;
  title: string;
  startTime: string;
  milestones: PrayerMilestone[];
}

export interface PrayerWorkspace {
  id: "default";
  members: PrayerMember[];
  sessions: PrayerSession[];
  updatedAt: string;
}

const idSchema = z.string().trim().min(1).max(120);
const dateSchema = z.iso.date();
const dateTimeSchema = z.iso.datetime({ offset: true });

export const prayerMemberSchema = z.object({
  id: idSchema,
  kind: z.enum(["person", "family"]),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(1200),
  urgent: z.boolean(),
  important: z.boolean(),
  status: z.enum(["to-pray", "in-prayer", "follow-up"]),
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
});

export const prayerMilestoneSchema = z.object({
  id: idSchema,
  title: z.string().trim().min(1).max(80),
  memberIds: z.array(idSchema).max(300),
  completedOn: dateSchema.optional(),
});

export const prayerSessionSchema = z.object({
  id: idSchema,
  title: z.string().trim().min(1).max(80),
  startTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  milestones: z.array(prayerMilestoneSchema).min(1).max(6),
});

export const prayerWorkspaceSchema = z
  .object({
    id: z.literal("default"),
    members: z.array(prayerMemberSchema).max(300),
    sessions: z.array(prayerSessionSchema).min(2).max(12),
    updatedAt: dateTimeSchema,
  })
  .superRefine((workspace, context) => {
    const memberIds = new Set<string>();
    for (const [index, member] of workspace.members.entries()) {
      if (memberIds.has(member.id)) {
        context.addIssue({
          code: "custom",
          path: ["members", index, "id"],
          message: "Each prayer-list entry must have a unique ID.",
        });
      }
      memberIds.add(member.id);
    }

    const sessionIds = new Set<string>();
    const milestoneIds = new Set<string>();
    for (const [sessionIndex, session] of workspace.sessions.entries()) {
      if (sessionIds.has(session.id)) {
        context.addIssue({
          code: "custom",
          path: ["sessions", sessionIndex, "id"],
          message: "Each prayer period must have a unique ID.",
        });
      }
      sessionIds.add(session.id);
      for (const [milestoneIndex, milestone] of session.milestones.entries()) {
        if (milestoneIds.has(milestone.id)) {
          context.addIssue({
            code: "custom",
            path: ["sessions", sessionIndex, "milestones", milestoneIndex, "id"],
            message: "Each hourly milestone must have a unique ID.",
          });
        }
        milestoneIds.add(milestone.id);
        if (new Set(milestone.memberIds).size !== milestone.memberIds.length) {
          context.addIssue({
            code: "custom",
            path: ["sessions", sessionIndex, "milestones", milestoneIndex, "memberIds"],
            message: "A person can only be assigned once to an hourly milestone.",
          });
        }
        for (const memberId of milestone.memberIds) {
          if (!memberIds.has(memberId)) {
            context.addIssue({
              code: "custom",
              path: ["sessions", sessionIndex, "milestones", milestoneIndex, "memberIds"],
              message: "Hourly milestones can only reference entries in the prayer list.",
            });
          }
        }
      }
    }
  });

export function createDefaultPrayerWorkspace(now = new Date()): PrayerWorkspace {
  return {
    id: "default",
    members: [],
    sessions: [
      {
        id: "prayer-session-morning",
        title: "Temps du matin",
        startTime: "06:00",
        milestones: [
          {
            id: "prayer-hour-morning-1",
            title: "Heure 1",
            memberIds: [],
          },
        ],
      },
      {
        id: "prayer-session-evening",
        title: "Temps du soir",
        startTime: "20:00",
        milestones: [
          {
            id: "prayer-hour-evening-1",
            title: "Heure 1",
            memberIds: [],
          },
        ],
      },
    ],
    updatedAt: now.toISOString(),
  };
}
