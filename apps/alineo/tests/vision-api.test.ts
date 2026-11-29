import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../apps/server/src/app.ts";
import type { Config } from "../apps/server/src/config.ts";
import { createStore, type Store } from "../apps/server/src/db.ts";
import type { VisionWorkspace } from "../packages/domain/src/vision.ts";

let db: Store;
let server: Awaited<ReturnType<typeof createApp>>;
let directory: string;
let aliceToken: string;
let bobToken: string;
const headers = (token = aliceToken) => ({
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
});

async function issueToken(owner: string) {
  const token = randomBytes(32).toString("base64url");
  const id = createHash("sha256").update(token).digest("hex");
  await db.put("system", "sessions", { id, owner, expiresAt: Date.now() + 60_000 });
  return token;
}

before(async () => {
  directory = await mkdtemp(join(tmpdir(), "alineo-vision-api-"));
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
  aliceToken = await issueToken("alice");
  bobToken = await issueToken("bob");
});

after(async () => {
  await server?.agent?.stop();
  await db?.close();
  if (directory) await rm(directory, { recursive: true, force: true });
});

test("Vision starts empty, is authenticated, and is isolated by account", async () => {
  assert.equal((await server.app.request("/api/vision")).status, 401);
  const response = await server.app.request("/api/vision", { headers: headers() });
  assert.equal(response.status, 200, await response.clone().text());
  const workspace = (await response.json()) as VisionWorkspace;
  assert.deepEqual(workspace.routines, []);
  assert.deepEqual(workspace.completions, []);
  assert.deepEqual(await db.get("alice", "vision-workspace", "default"), workspace);

  const bob = await server.app.request("/api/vision", { headers: headers(bobToken) });
  assert.equal(bob.status, 200);
  assert.deepEqual(await bob.json(), {
    id: "default",
    routines: [],
    completions: [],
    updatedAt: (await db.get<VisionWorkspace>("bob", "vision-workspace", "default"))?.updatedAt,
  });
});

test("Vision routines, chosen schedules, reminders, and completed days persist", async () => {
  const initial = (await (
    await server.app.request("/api/vision", { headers: headers() })
  ).json()) as VisionWorkspace;
  const timestamp = "2026-11-23T10:00:00.000Z";
  const routine = {
    id: "routine-silence",
    title: "Silence dans la présence de Dieu",
    kind: "silence" as const,
    durationMinutes: 60,
    daysOfWeek: [1, 3, 5],
    reminderTime: "06:30",
    active: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const completion = {
    id: "complete-silence-2026-11-23",
    routineId: routine.id,
    routineTitle: routine.title,
    kind: routine.kind,
    completedOn: "2026-11-23",
    completedAt: timestamp,
  };
  const next = { ...initial, routines: [routine], completions: [completion] };
  const saved = await server.app.request("/api/vision", {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify(next),
  });
  assert.equal(saved.status, 200, await saved.clone().text());
  const result = (await saved.json()) as VisionWorkspace;
  assert.deepEqual(result.routines[0]?.daysOfWeek, [1, 3, 5]);
  assert.equal(result.routines[0]?.reminderTime, "06:30");
  assert.equal(result.completions[0]?.completedOn, "2026-11-23");
  assert.ok(Number.isFinite(Date.parse(result.updatedAt)));

  const reloaded = await server.app.request("/api/vision", { headers: headers() });
  assert.deepEqual(await reloaded.json(), result);
  const otherAccount = (await (
    await server.app.request("/api/vision", { headers: headers(bobToken) })
  ).json()) as VisionWorkspace;
  assert.deepEqual(otherAccount.routines, []);
  assert.deepEqual(otherAccount.completions, []);
});

test("Vision rejects malformed routine schedules, reminders, durations, and duplicate daily completions", async () => {
  const initial = (await (
    await server.app.request("/api/vision", { headers: headers() })
  ).json()) as VisionWorkspace;
  const routine = {
    id: "routine-reading",
    title: "Lecture spirituelle",
    kind: "spiritual-reading",
    durationMinutes: 45,
    daysOfWeek: [2, 4],
    active: true,
    createdAt: "2026-11-23T10:00:00.000Z",
    updatedAt: "2026-11-23T10:00:00.000Z",
  };
  const invalidPayloads = [
    { ...routine, durationMinutes: 241 },
    { ...routine, reminderTime: "25:90" },
    { ...routine, daysOfWeek: [2, 2] },
  ];
  for (const invalid of invalidPayloads) {
    const response = await server.app.request("/api/vision", {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify({ ...initial, routines: [invalid] }),
    });
    assert.equal(response.status, 422);
  }

  const completion = {
    id: "same-day-1",
    routineId: routine.id,
    routineTitle: routine.title,
    kind: routine.kind,
    completedOn: "2026-11-23",
    completedAt: "2026-11-23T10:00:00.000Z",
    durationMinutes: 45,
  };
  const duplicates = await server.app.request("/api/vision", {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify({
      ...initial,
      routines: [routine],
      completions: [completion, { ...completion, id: "same-day-2" }],
    }),
  });
  assert.equal(duplicates.status, 422);
});
