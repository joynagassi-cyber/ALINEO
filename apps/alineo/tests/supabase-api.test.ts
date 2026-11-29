import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createApp } from "../apps/server/src/app.ts";
import type { Config } from "../apps/server/src/config.ts";
import { createStore } from "../apps/server/src/db.ts";

test("Supabase users receive separate Alineo data owners", async (t) => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { email: string };
    const id =
      body.email === "first@example.com"
        ? "11111111-1111-4111-8111-111111111111"
        : "22222222-2222-4222-8222-222222222222";
    return Response.json({ access_token: `verified-${id}`, user: { id } });
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = previousFetch;
  });

  const db = await createStore();
  const dataDir = await mkdtemp(join(tmpdir(), "alineo-supabase-api-"));
  t.after(async () => {
    await db.close();
    await rm(dataDir, { recursive: true, force: true });
  });
  const config: Config = {
    mode: "sample",
    port: 8787,
    host: "127.0.0.1",
    publicUrl: "http://localhost:8787",
    publicWebUrl: "http://localhost:8081",
    dataDir,
    supabaseUrl: "https://project.supabase.co",
    supabasePublishableKey: "sb_publishable_test",
    agentBackend: "sample",
    googleRedirectUri: "http://localhost:8787/api/google/callback",
    allowedOrigins: ["http://localhost:8081"],
  };
  const { app } = await createApp(db, config);
  async function signIn(email: string) {
    const response = await app.request("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "strong-password" }),
    });
    assert.equal(response.status, 200, await response.clone().text());
    return (await response.json()).token as string;
  }

  const first = await signIn("first@example.com");
  const second = await signIn("second@example.com");
  const created = await app.request("/api/drafts", {
    method: "POST",
    headers: { Authorization: `Bearer ${first}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      to: ["recipient@example.com"],
      subject: "Private draft",
      body: "First user",
    }),
  });
  assert.equal(created.status, 201, await created.clone().text());

  const firstDrafts = await app.request("/api/drafts", {
    headers: { Authorization: `Bearer ${first}` },
  });
  const secondDrafts = await app.request("/api/drafts", {
    headers: { Authorization: `Bearer ${second}` },
  });
  assert.equal((await firstDrafts.json()).length, 1);
  assert.deepEqual(await secondDrafts.json(), []);
});
