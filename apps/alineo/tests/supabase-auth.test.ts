import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Auth } from "../apps/server/src/auth.ts";
import type { Config } from "../apps/server/src/config.ts";
import { createStore, type Store } from "../apps/server/src/db.ts";

let db: Store;
let directory: string;
const config: Config = {
  mode: "live",
  port: 8787,
  host: "127.0.0.1",
  publicUrl: "https://api.alineo.example",
  publicWebUrl: "https://alineo.example",
  dataDir: ".alineo-test",
  databaseUrl: "postgres://unused",
  supabaseUrl: "https://project.supabase.co",
  supabasePublishableKey: "sb_publishable_test",
  encryptionKey: "test-encryption-key",
  agentBackend: "model",
  googleRedirectUri: "https://api.alineo.example/api/google/callback",
  allowedOrigins: ["https://alineo.example"],
};

before(async () => {
  directory = await mkdtemp(join(tmpdir(), "alineo-supabase-auth-"));
  db = await createStore();
});
after(async () => {
  await db.close();
  await rm(directory, { recursive: true, force: true });
});

test("Supabase password sign-in creates a scoped Alineo session for the returned user id", async (t) => {
  const previousFetch = globalThis.fetch;
  let requestedUrl = "";
  let requestedHeaders: HeadersInit | undefined;
  let requestedBody: unknown;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requestedUrl = String(input);
    requestedHeaders = init?.headers;
    requestedBody = JSON.parse(String(init?.body));
    return Response.json({ access_token: "verified-supabase-token", user: { id: "user-123" } });
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = previousFetch;
  });

  const auth = new Auth(db, config, "test-signing-key");
  const session = await auth.session(undefined, {
    email: "person@example.com",
    password: "never-log-this-password",
  });
  assert.equal(session.owner, "user-123");
  assert.equal(await auth.owner(`Bearer ${session.token}`), "user-123");
  assert.equal(new URL(requestedUrl).pathname, "/auth/v1/token");
  assert.equal(new URL(requestedUrl).searchParams.get("grant_type"), "password");
  assert.equal(new Headers(requestedHeaders).get("apikey"), "sb_publishable_test");
  assert.deepEqual(requestedBody, {
    email: "person@example.com",
    password: "never-log-this-password",
  });
});

test("Supabase sign-up directs confirmation emails to the configured app", async (t) => {
  const previousFetch = globalThis.fetch;
  let requestedUrl = "";
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requestedUrl = String(input);
    return Response.json({ id: "user-123" });
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = previousFetch;
  });

  const auth = new Auth(db, config, "test-signing-key");
  assert.deepEqual(await auth.signUp("person@example.com", "strong-password"), {
    confirmationRequired: true,
  });
  assert.equal(new URL(requestedUrl).pathname, "/auth/v1/signup");
  assert.equal(new URL(requestedUrl).searchParams.get("redirect_to"), "https://alineo.example");
});

test("Supabase sign-up errors do not disclose whether an account exists", async (t) => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    Response.json({ message: "User already registered" }, { status: 422 })) as typeof fetch;
  t.after(() => {
    globalThis.fetch = previousFetch;
  });

  const auth = new Auth(db, config, "test-signing-key");
  await assert.rejects(
    auth.signUp("person@example.com", "strong-password"),
    (error: unknown) =>
      error instanceof Error &&
      error.message === "Impossible de créer le compte. Vérifiez l’adresse e-mail et réessayez.",
  );
});

test("invalid Supabase credentials do not create sessions or disclose provider errors", async (t) => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    Response.json({ message: "provider-private detail" }, { status: 400 })) as typeof fetch;
  t.after(() => {
    globalThis.fetch = previousFetch;
  });

  const auth = new Auth(db, config, "test-signing-key");
  const existingSessionCount = (await db.list("system", "sessions")).length;
  await assert.rejects(
    auth.session(undefined, { email: "person@example.com", password: "wrong-password" }),
    (error: unknown) =>
      error instanceof Error &&
      error.message === "Adresse e-mail ou mot de passe incorrect, ou adresse non confirmée",
  );
  assert.equal((await db.list("system", "sessions")).length, existingSessionCount);
});

test("Supabase Auth network failures become a safe service-unavailable error", async (t) => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error("network detail");
  }) as typeof fetch;
  t.after(() => {
    globalThis.fetch = previousFetch;
  });

  const auth = new Auth(db, config, "test-signing-key");
  await assert.rejects(
    auth.signUp("person@example.com", "strong-password"),
    (error: unknown) =>
      error instanceof Error &&
      error.message === "Le service de connexion est temporairement indisponible",
  );
});
