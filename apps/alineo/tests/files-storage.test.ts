import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Auth } from "../apps/server/src/auth.ts";
import type { Config } from "../apps/server/src/config.ts";
import { createStore } from "../apps/server/src/db.ts";
import { Files } from "../apps/server/src/files.ts";
import { createSamplePdf } from "../packages/integrations/src/pdf.ts";

const serviceRoleKey = "synthetic-storage-service-role-key-never-a-real-credential";
const config: Config = {
  mode: "sample",
  port: 8787,
  host: "127.0.0.1",
  publicUrl: "https://api.example.test",
  dataDir: ".alineo-test-storage",
  agentBackend: "sample",
  googleRedirectUri: "https://api.example.test/api/google/callback",
  allowedOrigins: [],
  fileStorage: "supabase",
  supabaseUrl: "https://project.example.test",
  supabaseServiceRoleKey: serviceRoleKey,
  supabaseStorageBucket: "alineo-files",
};

test("Supabase private storage keeps PDFs durable and idempotent outside Render's ephemeral disk", async (t) => {
  const db = await createStore();
  t.after(() => db.close());
  const files = new Files(db, config, new Auth(db, config, "fixture-signing-key"));
  const objects = new Map<string, Uint8Array>();
  const requests: { method: string; url: string; authorization: string | null; key: string }[] = [];

  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    const bucketIndex = parts.indexOf("alineo-files");
    assert.notEqual(bucketIndex, -1);
    const key = parts.slice(bucketIndex + 1).join("/");
    requests.push({
      method: request.method,
      url: request.url,
      authorization: request.headers.get("authorization"),
      key,
    });
    assert.equal(request.headers.get("apikey"), serviceRoleKey);
    assert.equal(request.headers.get("authorization"), `Bearer ${serviceRoleKey}`);

    if (request.method === "POST") {
      assert.equal(request.headers.get("content-type"), "application/pdf");
      assert.equal(request.headers.get("x-upsert"), "false");
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (objects.has(key)) return new Response("already exists", { status: 409 });
      objects.set(key, bytes);
      return new Response(null, { status: 200 });
    }

    const bytes = objects.get(key);
    return bytes
      ? new Response(Uint8Array.from(bytes).buffer)
      : new Response("missing", { status: 404 });
  });

  const owner = "supabase-storage-owner";
  const source = await createSamplePdf();
  const [first, concurrentRetry] = await Promise.all([
    files.import(owner, "source.pdf", source, "test upload", undefined, "stable-upload-1"),
    files.import(owner, "source.pdf", source, "test upload", undefined, "stable-upload-1"),
  ]);

  assert.equal(first.id, concurrentRetry.id);
  assert.equal(objects.size, 1);
  assert.deepEqual(await files.bytes(owner, first.id), Buffer.from(source));
  assert.match(first.url, /^https:\/\/api\.example\.test\/api\/files\//);
  assert.equal(first.url.includes(serviceRoleKey), false);
  assert.equal(
    requests.some((request) => request.method === "GET"),
    true,
  );
  assert.ok(requests.every((request) => !request.key.includes(owner)));
  assert.ok(requests.every((request) => !request.url.includes(serviceRoleKey)));
  assert.ok(
    requests.some((request) =>
      request.url.includes(`/storage/v1/object/authenticated/alineo-files/`),
    ),
  );
  await assert.rejects(files.bytes("different-owner", first.id), /File not found/);
});

test("legacy on-disk PDFs can be dry-run checked and copied before removing a Render disk", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "alineo-storage-migration-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const db = await createStore();
  t.after(() => db.close());
  const localConfig = { ...config, dataDir: directory, fileStorage: "local" as const };
  const auth = new Auth(db, localConfig, "fixture-signing-key");
  const localFiles = new Files(db, localConfig, auth);
  const owner = "legacy-disk-owner";
  const source = await createSamplePdf();
  const legacy = await localFiles.import(owner, "legacy.pdf", source, "old Render disk");
  const cloudFiles = new Files(db, { ...config, dataDir: directory }, auth);
  const objects = new Map<string, Uint8Array>();

  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    const key = parts.slice(parts.indexOf("alineo-files") + 1).join("/");
    assert.equal(request.headers.get("apikey"), serviceRoleKey);
    if (request.method === "POST") {
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (objects.has(key)) return new Response("already exists", { status: 409 });
      objects.set(key, bytes);
      return new Response(null, { status: 200 });
    }
    const bytes = objects.get(key);
    return bytes
      ? new Response(Uint8Array.from(bytes).buffer)
      : new Response("missing", { status: 404 });
  });

  assert.deepEqual(await cloudFiles.migrateLocalToSupabase({ dryRun: true }), {
    total: 1,
    uploaded: 0,
    alreadyPresent: 0,
    pendingUpload: 1,
    verified: 0,
  });
  assert.equal(objects.size, 0);
  assert.deepEqual(await cloudFiles.migrateLocalToSupabase(), {
    total: 1,
    uploaded: 1,
    alreadyPresent: 0,
    pendingUpload: 0,
    verified: 1,
  });
  assert.deepEqual(await cloudFiles.migrateLocalToSupabase(), {
    total: 1,
    uploaded: 0,
    alreadyPresent: 1,
    pendingUpload: 0,
    verified: 1,
  });
  assert.deepEqual(
    await readFile(join(directory, "files", `${legacy.id}.pdf`)),
    Buffer.from(source),
  );
  assert.deepEqual(await cloudFiles.bytes(owner, legacy.id), Buffer.from(source));
});
