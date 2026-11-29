import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { lastValueFrom, toArray } from "rxjs";
import { createApp } from "../apps/server/src/app.ts";
import type { Config } from "../apps/server/src/config.ts";
import { createStore } from "../apps/server/src/db.ts";
import { ConversationAgent } from "../apps/server/src/engine/conversation.ts";
import {
  GOOGLE_FREE_MODELS,
  MODEL_PROVIDER_ORDER,
} from "../packages/domain/src/model-providers.ts";
import { chatCompletionsFixture } from "./helpers/model.ts";

const providerKeys = [
  "AGNES_API_KEY",
  "OPENROUTER_API_KEY",
  "GOOGLE_API_KEY",
  "GROQ_API_KEY",
  "ZENMUX_API_KEY",
];

test("provider priority and Google free-model snapshot are deliberate and quota-agnostic", () => {
  assert.deepEqual(MODEL_PROVIDER_ORDER, ["agnes", "openrouter", "google", "groq", "zenmux"]);
  assert.ok(GOOGLE_FREE_MODELS.some((model) => model.id === "gemini-3.8-flash"));
  assert.ok(GOOGLE_FREE_MODELS.every((model) => !("quota" in model)));
});

test("provider picker is authenticated, account-scoped, and never returns provider secrets", async (t) => {
  const previous = Object.fromEntries(providerKeys.map((key) => [key, process.env[key]]));
  process.env.AGNES_API_KEY = "fixture-agnes-secret";
  process.env.ZENMUX_API_KEY = "fixture-zenmux-secret";
  for (const key of ["OPENROUTER_API_KEY", "GOOGLE_API_KEY", "GROQ_API_KEY"])
    delete process.env[key];

  const directory = await mkdtemp(join(tmpdir(), "alineo-model-selection-"));
  const db = await createStore();
  const config: Config = {
    mode: "sample",
    port: 8787,
    host: "127.0.0.1",
    publicUrl: "http://localhost:8787",
    dataDir: directory,
    agentBackend: "model",
    model: "agnes/agnes-3.0-flash",
    intelligenceApiKey: "test-project-key-never-sent",
    googleRedirectUri: "http://localhost:8787/api/google/callback",
    allowedOrigins: [],
  };
  const server = await createApp(db, config);
  const issueToken = async (owner: string) => {
    const token = randomBytes(32).toString("base64url");
    const id = createHash("sha256").update(token).digest("hex");
    await db.put("system", "sessions", { id, owner, expiresAt: Date.now() + 60_000 });
    return token;
  };
  const alice = await issueToken("alice");
  const bob = await issueToken("bob");
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  t.after(async () => {
    await server.agent.stop();
    await db.close();
    await rm(directory, { recursive: true, force: true });
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  assert.equal((await server.app.request("/api/model-providers")).status, 401);
  const initialResponse = await server.app.request("/api/model-providers", {
    headers: auth(alice),
  });
  assert.equal(initialResponse.status, 200);
  const initial = await initialResponse.json();
  assert.deepEqual(initial.order, MODEL_PROVIDER_ORDER);
  assert.deepEqual(
    initial.providers.map((provider: { id: string }) => provider.id),
    MODEL_PROVIDER_ORDER,
  );
  assert.equal(
    initial.providers.find((provider: { id: string }) => provider.id === "agnes").configured,
    true,
  );
  assert.equal(
    initial.providers.find((provider: { id: string }) => provider.id === "groq").configured,
    false,
  );
  assert.equal(initial.selection.model, "agnes/agnes-3.0-flash");
  assert.equal(initial.selection.source, "server");
  assert.ok(!JSON.stringify(initial).includes("fixture-agnes-secret"));
  assert.ok(!JSON.stringify(initial).includes("fixture-zenmux-secret"));

  const rejected = await server.app.request("/api/model-providers", {
    method: "PUT",
    headers: { ...auth(alice), "Content-Type": "application/json" },
    body: JSON.stringify({ model: "groq/example-model" }),
  });
  assert.equal(rejected.status, 409);
  assert.match((await rejected.json()).error, /GROQ_API_KEY/);

  const savedResponse = await server.app.request("/api/model-providers", {
    method: "PUT",
    headers: { ...auth(alice), "Content-Type": "application/json" },
    body: JSON.stringify({ model: "zenmux/anthropic/claude-sonnet-4" }),
  });
  assert.equal(savedResponse.status, 200);
  const saved = await savedResponse.json();
  assert.equal(saved.selection.model, "zenmux/anthropic/claude-sonnet-4");
  assert.equal(saved.selection.source, "account");

  const bobsView = await server.app.request("/api/model-providers", { headers: auth(bob) });
  const bobSetup = await bobsView.json();
  assert.equal(bobSetup.selection.model, "agnes/agnes-3.0-flash");
  assert.equal(bobSetup.selection.source, "server");
  assert.equal(await db.get("bob", "model-settings", "default"), null);
  assert.equal(
    (await db.get<{ model: string }>("alice", "model-settings", "default"))?.model,
    "zenmux/anthropic/claude-sonnet-4",
  );

  const reset = await server.app.request("/api/model-providers", {
    method: "DELETE",
    headers: auth(alice),
  });
  assert.equal(reset.status, 200);
  const resetBody = await reset.json();
  assert.equal(resetBody.selection.model, "agnes/agnes-3.0-flash");
  assert.equal(resetBody.selection.source, "server");
  assert.equal(await db.get("alice", "model-settings", "default"), null);
});

test("chat requests use the selected account provider and preserve a nested model ID", async (t) => {
  const { requests } = await chatCompletionsFixture(t, () => undefined);
  const previous = Object.fromEntries(
    ["ZENMUX_API_KEY", "ZENMUX_BASE_URL"].map((key) => [key, process.env[key]]),
  );
  process.env.ZENMUX_API_KEY = "fixture-zenmux-chat-secret";
  process.env.ZENMUX_BASE_URL = process.env.OPENAI_BASE_URL;

  const directory = await mkdtemp(join(tmpdir(), "alineo-chat-model-selection-"));
  const db = await createStore();
  const config: Config = {
    mode: "sample",
    port: 8787,
    host: "127.0.0.1",
    publicUrl: "http://localhost:8787",
    dataDir: directory,
    agentBackend: "model",
    model: "agnes/agnes-3.0-flash",
    googleRedirectUri: "http://localhost:8787/api/google/callback",
    allowedOrigins: [],
  };
  const server = await createApp(db, config);
  await db.put("selected-owner", "model-settings", {
    id: "default",
    model: "zenmux/provider/model-id",
    updatedAt: new Date().toISOString(),
  });
  t.after(async () => {
    await server.agent.stop();
    await db.close();
    await rm(directory, { recursive: true, force: true });
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const conversation = new ConversationAgent(config, server.agent, "selected-owner");
  const events = await lastValueFrom(
    conversation
      .run({
        threadId: randomUUID(),
        runId: randomUUID(),
        messages: [{ id: randomUUID(), role: "user", content: "Réponds simplement bonjour." }],
        tools: [],
        context: [],
        state: {},
      })
      .pipe(toArray()),
  );
  assert.equal(events.at(-1)?.type, "RUN_FINISHED");
  assert.equal(requests.length, 1);
  assert.match(requests[0].path, /\/v1\/chat\/completions$/);
  const request = JSON.parse(requests[0].body);
  assert.equal(request.model, "provider/model-id");
  assert.ok(!requests[0].body.includes("fixture-zenmux-chat-secret"));
});
