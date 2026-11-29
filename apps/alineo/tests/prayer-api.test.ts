import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../apps/server/src/app.ts";
import type { Config } from "../apps/server/src/config.ts";
import { createStore, type Store } from "../apps/server/src/db.ts";
import type { PrayerWorkspace } from "../packages/domain/src/index.ts";

let db: Store;
let server: Awaited<ReturnType<typeof createApp>>;
let directory: string;
let token: string;
const headers = () => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

before(async () => {
  directory = await mkdtemp(join(tmpdir(), "alineo-prayer-api-"));
  db = await createStore({ dataDir: join(directory, "db") });
  const config: Config = {
    mode: "sample",
    port: 8787,
    host: "127.0.0.1",
    publicUrl: "http://localhost:8787",
    dataDir: directory,
    agentBackend: "sample",
    intelligenceApiKey: "test-project-key-never-sent",
    googleRedirectUri: "http://localhost:8787/api/google/callback",
    allowedOrigins: ["http://localhost:8081"],
  };
  server = await createApp(db, config);
  const session = await server.app.request("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(session.status, 200);
  token = (await session.json()).token;
});

after(async () => {
  await server?.agent?.stop();
  await db?.close();
  if (directory) await rm(directory, { recursive: true, force: true });
});

test("prayer workspace is private and starts with two daily one-hour sessions", async () => {
  assert.equal((await server.app.request("/api/prayer")).status, 401);
  const response = await server.app.request("/api/prayer", { headers: headers() });
  assert.equal(response.status, 200, await response.clone().text());
  const workspace = (await response.json()) as PrayerWorkspace;
  assert.equal(workspace.id, "default");
  assert.deepEqual(
    workspace.sessions.map((session) => [
      session.title,
      session.startTime,
      session.milestones.length,
    ]),
    [
      ["Temps du matin", "06:00", 1],
      ["Temps du soir", "20:00", 1],
    ],
  );
  assert.deepEqual(await db.get("local-user", "prayer-workspace", "default"), workspace);
});

test("prayer entries, hourly assignments and progress persist through the authenticated API", async () => {
  const initial = (await (
    await server.app.request("/api/prayer", { headers: headers() })
  ).json()) as PrayerWorkspace;
  const member = {
    id: "member-family-1",
    kind: "family" as const,
    name: "Ahouansou",
    description: "Paix et santé pour toute la famille.",
    urgent: true,
    important: true,
    status: "to-pray" as const,
    createdAt: "2026-11-23T10:00:00.000Z",
    updatedAt: "2026-11-23T10:00:00.000Z",
  };
  const next: PrayerWorkspace = {
    ...initial,
    members: [member],
    sessions: initial.sessions.map((session, index) => ({
      ...session,
      milestones: session.milestones.map((milestone) => ({
        ...milestone,
        memberIds: index === 0 ? [member.id] : [],
        ...(index === 0 ? { completedOn: "2026-11-23" } : {}),
      })),
    })),
  };
  const saved = await server.app.request("/api/prayer", {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify(next),
  });
  assert.equal(saved.status, 200, await saved.clone().text());
  const result = (await saved.json()) as PrayerWorkspace;
  assert.equal(result.members[0]?.kind, "family");
  assert.equal(result.sessions[0]?.milestones[0]?.memberIds[0], member.id);
  assert.equal(result.sessions[0]?.milestones[0]?.completedOn, "2026-11-23");
  assert.notEqual(result.updatedAt, initial.updatedAt);

  const reloaded = await server.app.request("/api/prayer", { headers: headers() });
  assert.deepEqual(await reloaded.json(), result);
  assert.equal(
    (await server.app.request("/api/prayer", { method: "PUT", body: JSON.stringify(next) })).status,
    401,
  );
});

test("the API rejects fewer than two daily sessions and dangling assignment IDs", async () => {
  const initial = (await (
    await server.app.request("/api/prayer", { headers: headers() })
  ).json()) as PrayerWorkspace;
  const oneSession = await server.app.request("/api/prayer", {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify({ ...initial, sessions: initial.sessions.slice(0, 1) }),
  });
  assert.equal(oneSession.status, 422);

  const dangling = {
    ...initial,
    sessions: initial.sessions.map((session, index) => ({
      ...session,
      milestones: session.milestones.map((milestone) => ({
        ...milestone,
        memberIds: index === 0 ? ["missing-member"] : [],
      })),
    })),
  };
  const invalidAssignment = await server.app.request("/api/prayer", {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify(dangling),
  });
  assert.equal(invalidAssignment.status, 422);
});
