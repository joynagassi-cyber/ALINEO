import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../apps/server/src/app.ts";
import type { Config } from "../apps/server/src/config.ts";
import { createStore, type Store } from "../apps/server/src/db.ts";
import type { FocusWorkspace } from "../packages/domain/src/focus.ts";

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
  directory = await mkdtemp(join(tmpdir(), "alineo-focus-api-"));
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
    allowedOrigins: [],
  };
  server = await createApp(db, config);
  aliceToken = await issueToken("alice");
  bobToken = await issueToken("bob");
});

after(async () => {
  server.agent.stop();
  await db.close();
  await rm(directory, { recursive: true, force: true });
});

test("Focus starts with defaults, requires authentication, and is isolated by account", async () => {
  const anonymous = await server.app.request("/api/focus");
  assert.equal(anonymous.status, 401);

  const initialResponse = await server.app.request("/api/focus", { headers: headers(aliceToken) });
  assert.equal(initialResponse.status, 200);
  const initial = (await initialResponse.json()) as FocusWorkspace;
  assert.equal(initial.mode, "pomodoro");
  assert.equal(initial.focusMinutes, 25);
  assert.equal(initial.completedPomodoros, 0);
  assert.deepEqual(initial.history, []);

  const updated: FocusWorkspace = {
    ...initial,
    focusMinutes: 45,
    shortBreakMinutes: 10,
    completedPomodoros: 2,
    backgroundId: "dusk",
    taskName: "Revue architecture",
    history: [
      {
        id: "focus-1",
        mode: "pomodoro",
        label: "Revue architecture",
        startedAt: "2026-12-01T08:00:00Z",
        durationSeconds: 2700,
        backgroundId: "dusk",
      },
    ],
  };
  const saveResponse = await server.app.request("/api/focus", {
    method: "PUT",
    headers: headers(aliceToken),
    body: JSON.stringify(updated),
  });
  assert.equal(saveResponse.status, 200);
  const saved = (await saveResponse.json()) as FocusWorkspace;
  assert.equal(saved.focusMinutes, 45);
  assert.equal(saved.completedPomodoros, 2);
  assert.equal(saved.history.length, 1);
  assert.ok(saved.updatedAt);

  // Alice reloads her persisted state.
  const reloaded = (await (
    await server.app.request("/api/focus", { headers: headers(aliceToken) })
  ).json()) as FocusWorkspace;
  assert.equal(reloaded.focusMinutes, 45);
  assert.equal(reloaded.history[0]?.id, "focus-1");

  // Bob's Focus workspace remains completely isolated.
  const bobResponse = await server.app.request("/api/focus", { headers: headers(bobToken) });
  assert.equal(bobResponse.status, 200);
  const bob = (await bobResponse.json()) as FocusWorkspace;
  assert.equal(bob.focusMinutes, 25);
  assert.deepEqual(bob.history, []);
});

test("Focus PUT merges concurrent multi-device sessions monotonically without losing data (P0-2)", async () => {
  const deviceA = {
    focusMinutes: 25,
    completedPomodoros: 1,
    history: [
      {
        id: "concurrent-a",
        mode: "pomodoro",
        label: "Device A",
        startedAt: "2026-12-01T10:00:00Z",
        durationSeconds: 1500,
        backgroundId: "canopy",
      },
    ],
  };
  const deviceB = {
    focusMinutes: 45,
    completedPomodoros: 1,
    history: [
      {
        id: "concurrent-b",
        mode: "pomodoro",
        label: "Device B",
        startedAt: "2026-12-01T10:30:00Z",
        durationSeconds: 2700,
        backgroundId: "dusk",
      },
    ],
  };

  const [rawA, rawB] = await Promise.all([
    server.app.request("/api/focus", {
      method: "PUT",
      headers: headers(bobToken),
      body: JSON.stringify(deviceA),
    }),
    server.app.request("/api/focus", {
      method: "PUT",
      headers: headers(bobToken),
      body: JSON.stringify(deviceB),
    }),
  ]);
  const [resA, resB] = (await Promise.all([rawA.json(), rawB.json()])) as [
    FocusWorkspace,
    FocusWorkspace,
  ];

  const finalState = (await (
    await server.app.request("/api/focus", { headers: headers(bobToken) })
  ).json()) as FocusWorkspace;

  assert.ok(Math.max(resA.version, resB.version) >= 2);
  assert.deepEqual(
    finalState.history.map((s) => s.id),
    ["concurrent-a", "concurrent-b"],
  );
  assert.equal(finalState.completedPomodoros, 2);
  assert.ok(finalState.ownerKey);

  // Verify P1-2: 100 + two independent completions merges to 102 even when count > history length.
  await server.app.request("/api/focus", {
    method: "PUT",
    headers: headers(bobToken),
    body: JSON.stringify({ completedPomodoros: 100, history: [] }),
  });
  await Promise.all([
    server.app.request("/api/focus", {
      method: "PUT",
      headers: headers(bobToken),
      body: JSON.stringify({
        completedPomodoros: 101,
        history: [
          {
            id: "over-cap-a",
            mode: "pomodoro",
            label: "A",
            startedAt: "2026-12-01T11:00:00Z",
            durationSeconds: 1500,
            backgroundId: "canopy",
          },
        ],
      }),
    }),
    server.app.request("/api/focus", {
      method: "PUT",
      headers: headers(bobToken),
      body: JSON.stringify({
        completedPomodoros: 101,
        history: [
          {
            id: "over-cap-b",
            mode: "pomodoro",
            label: "B",
            startedAt: "2026-12-01T11:30:00Z",
            durationSeconds: 1500,
            backgroundId: "tide",
          },
        ],
      }),
    }),
  ]);
  const afterOverCap = (await (
    await server.app.request("/api/focus", { headers: headers(bobToken) })
  ).json()) as FocusWorkspace;
  assert.equal(afterOverCap.completedPomodoros, 102);
});

test("Focus GET never overwrites PUT and two API instances merge concurrently via DB CAS (P0-1 & P0-2)", async () => {
  const charlieToken = await issueToken("charlie");
  const config: Config = {
    mode: "sample",
    port: 8788,
    host: "127.0.0.1",
    publicUrl: "http://localhost:8788",
    dataDir: directory,
    agentBackend: "sample",
    intelligenceApiKey: "test-project-key-never-sent",
    googleRedirectUri: "http://localhost:8788/api/google/callback",
    allowedOrigins: [],
  };
  const secondServer = await createApp(db, config);
  try {
    // P0-1: simultaneous initial GET + PUT never overwrites taskName with defaults.
    await Promise.all([
      server.app.request("/api/focus", { headers: headers(charlieToken) }),
      secondServer.app.request("/api/focus", {
        method: "PUT",
        headers: headers(charlieToken),
        body: JSON.stringify({ taskName: "keep-me", focusMinutes: 45 }),
      }),
    ]);
    const afterGetPut = (await (
      await server.app.request("/api/focus", { headers: headers(charlieToken) })
    ).json()) as FocusWorkspace;
    assert.equal(afterGetPut.taskName, "keep-me");

    // P0-2: two distinct API server instances sharing the same DB merge concurrent PUTs.
    await Promise.all([
      server.app.request("/api/focus", {
        method: "PUT",
        headers: headers(charlieToken),
        body: JSON.stringify({
          completedPomodoros: 1,
          history: [
            {
              id: "inst-1",
              mode: "pomodoro",
              label: "Instance 1",
              startedAt: "2026-12-01T12:00:00Z",
              durationSeconds: 1500,
              backgroundId: "canopy",
            },
          ],
        }),
      }),
      secondServer.app.request("/api/focus", {
        method: "PUT",
        headers: headers(charlieToken),
        body: JSON.stringify({
          completedPomodoros: 1,
          history: [
            {
              id: "inst-2",
              mode: "pomodoro",
              label: "Instance 2",
              startedAt: "2026-12-01T12:30:00Z",
              durationSeconds: 1500,
              backgroundId: "tide",
            },
          ],
        }),
      }),
    ]);
    const merged = (await (
      await server.app.request("/api/focus", { headers: headers(charlieToken) })
    ).json()) as FocusWorkspace;
    assert.deepEqual(
      merged.history.map((s) => s.id),
      ["inst-1", "inst-2"],
    );
    assert.equal(merged.completedPomodoros, 2);
  } finally {
    secondServer.agent.stop();
  }
});

test("Focus merge is idempotent when replaying an evicted session beyond 500 entries (P1-1)", async () => {
  const daveToken = await issueToken("dave");
  const fullHistory = Array.from({ length: 500 }, (_, i) => ({
    id: `s-${i}`,
    mode: "pomodoro" as const,
    label: `Session ${i}`,
    startedAt: new Date(Date.parse("2026-12-01T01:00:00Z") + i * 60_000).toISOString(),
    durationSeconds: 1500,
    backgroundId: "canopy" as const,
  }));
  await server.app.request("/api/focus", {
    method: "PUT",
    headers: headers(daveToken),
    body: JSON.stringify({ completedPomodoros: 500, history: fullHistory }),
  });

  const evictedPayload = {
    completedPomodoros: 1,
    history: [
      {
        id: "ancient-evicted",
        mode: "pomodoro" as const,
        label: "Old",
        startedAt: "2025-01-01T00:00:00Z",
        durationSeconds: 1500,
        backgroundId: "canopy" as const,
      },
    ],
  };
  const firstReplay = (await (
    await server.app.request("/api/focus", {
      method: "PUT",
      headers: headers(daveToken),
      body: JSON.stringify(evictedPayload),
    })
  ).json()) as FocusWorkspace;
  const secondReplay = (await (
    await server.app.request("/api/focus", {
      method: "PUT",
      headers: headers(daveToken),
      body: JSON.stringify(evictedPayload),
    })
  ).json()) as FocusWorkspace;

  assert.equal(firstReplay.completedPomodoros, 500);
  assert.equal(secondReplay.completedPomodoros, 500);
});

test("Focus rejects malformed presets, invalid timestamps, and duplicate session IDs", async () => {
  const invalidPayloads = [
    { focusMinutes: 0 },
    { focusMinutes: 241 },
    { backgroundId: "unknown-theme" },
    {
      history: [
        {
          id: "dup-1",
          mode: "pomodoro",
          label: "A",
          startedAt: "2026-12-01T08:00:00Z",
          durationSeconds: 600,
          backgroundId: "canopy",
        },
        {
          id: "dup-1",
          mode: "stopwatch",
          label: "B",
          startedAt: "2026-12-01T09:00:00Z",
          durationSeconds: 300,
          backgroundId: "tide",
        },
      ],
    },
    {
      history: [
        {
          id: "bad-time",
          mode: "pomodoro",
          label: "Bad",
          startedAt: "not-a-timestamp",
          durationSeconds: 600,
          backgroundId: "canopy",
        },
      ],
    },
  ];

  for (const payload of invalidPayloads) {
    const response = await server.app.request("/api/focus", {
      method: "PUT",
      headers: headers(aliceToken),
      body: JSON.stringify(payload),
    });
    assert.equal(response.status, 422, `Expected 422 for payload ${JSON.stringify(payload)}`);
  }
});
