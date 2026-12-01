import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../apps/server/src/app.ts";
import type { Config } from "../apps/server/src/config.ts";
import { createStore, type Store } from "../apps/server/src/db.ts";
import {
  createDefaultFocusWorkspace,
  type FocusWorkspace,
  MAX_COMPLETED_POMODOROS,
} from "../packages/domain/src/focus.ts";

let db: Store;
let server: Awaited<ReturnType<typeof createApp>>;
let directory: string;
let aliceToken: string;
let bobToken: string;

const headers = (token = aliceToken) => ({
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
});

function fullPayload(overrides: Partial<FocusWorkspace> = {}): FocusWorkspace {
  return { ...createDefaultFocusWorkspace(), ...overrides };
}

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

  const updated = fullPayload({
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
  });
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

  const reloaded = (await (
    await server.app.request("/api/focus", { headers: headers(aliceToken) })
  ).json()) as FocusWorkspace;
  assert.equal(reloaded.focusMinutes, 45);
  assert.equal(reloaded.history[0]?.id, "focus-1");

  const bobResponse = await server.app.request("/api/focus", { headers: headers(bobToken) });
  assert.equal(bobResponse.status, 200);
  const bob = (await bobResponse.json()) as FocusWorkspace;
  assert.equal(bob.focusMinutes, 25);
  assert.deepEqual(bob.history, []);
});

test("Focus PUT merges concurrent multi-device sessions monotonically and caps at MAX_COMPLETED_POMODOROS", async () => {
  const deviceA = fullPayload({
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
  });
  const deviceB = fullPayload({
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
  });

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

  // Verify P1-1: boundary at MAX_COMPLETED_POMODOROS stays valid on PUT and subsequent GET (200).
  const capPut1 = await server.app.request("/api/focus", {
    method: "PUT",
    headers: headers(bobToken),
    body: JSON.stringify(fullPayload({ completedPomodoros: MAX_COMPLETED_POMODOROS, history: [] })),
  });
  assert.equal(capPut1.status, 200);
  const capPut2 = await server.app.request("/api/focus", {
    method: "PUT",
    headers: headers(bobToken),
    body: JSON.stringify(
      fullPayload({
        completedPomodoros: MAX_COMPLETED_POMODOROS,
        history: [
          {
            id: "at-cap-session",
            mode: "pomodoro",
            label: "At cap",
            startedAt: "2026-12-01T11:00:00Z",
            durationSeconds: 1500,
            backgroundId: "canopy",
          },
        ],
      }),
    ),
  });
  assert.equal(capPut2.status, 200);
  const capGet = await server.app.request("/api/focus", { headers: headers(bobToken) });
  assert.equal(capGet.status, 200);
  const capBody = (await capGet.json()) as FocusWorkspace;
  assert.equal(capBody.completedPomodoros, MAX_COMPLETED_POMODOROS);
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
    await Promise.all([
      server.app.request("/api/focus", { headers: headers(charlieToken) }),
      secondServer.app.request("/api/focus", {
        method: "PUT",
        headers: headers(charlieToken),
        body: JSON.stringify(fullPayload({ taskName: "keep-me", focusMinutes: 45 })),
      }),
    ]);
    const afterGetPut = (await (
      await server.app.request("/api/focus", { headers: headers(charlieToken) })
    ).json()) as FocusWorkspace;
    assert.equal(afterGetPut.taskName, "keep-me");

    await Promise.all([
      server.app.request("/api/focus", {
        method: "PUT",
        headers: headers(charlieToken),
        body: JSON.stringify(
          fullPayload({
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
        ),
      }),
      secondServer.app.request("/api/focus", {
        method: "PUT",
        headers: headers(charlieToken),
        body: JSON.stringify(
          fullPayload({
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
        ),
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

test("Focus merge is idempotent when replaying an evicted session beyond 500 entries", async () => {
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
    body: JSON.stringify(fullPayload({ completedPomodoros: 500, history: fullHistory })),
  });

  const evictedPayload = fullPayload({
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
  });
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

test("Focus rejects empty/partial PUTs, malformed presets, invalid timestamps, and duplicate session IDs (P1-2)", async () => {
  const invalidPayloads = [
    {},
    { focusMinutes: 45 },
    fullPayload({ focusMinutes: 0 }),
    fullPayload({ focusMinutes: 241 }),
    { ...fullPayload(), backgroundId: "unknown-theme" },
    fullPayload({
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
    }),
    fullPayload({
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
    }),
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
