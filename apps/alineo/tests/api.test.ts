import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { EventType } from "@ag-ui/core";
import { lastValueFrom, toArray } from "rxjs";
import { createApp } from "../apps/server/src/app.ts";
import { Auth } from "../apps/server/src/auth.ts";
import type { Config } from "../apps/server/src/config.ts";
import { createStore, type Store } from "../apps/server/src/db.ts";
import { ConversationAgent } from "../apps/server/src/engine/conversation.ts";
import type { AgentService } from "../apps/server/src/engine/service.ts";
import { deterministicFileId, Files } from "../apps/server/src/files.ts";
import type { ActionProposal, Artifact, Workspace } from "../packages/domain/src/index.ts";
import { createSamplePdf } from "../packages/integrations/src/pdf.ts";

let db: Store,
  app: Awaited<ReturnType<typeof createApp>>["app"],
  auth: Auth,
  agent: AgentService,
  config: Config,
  token: string,
  directory: string;
const headers = () => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
before(async () => {
  directory = await mkdtemp(join(tmpdir(), "alineo-api-"));
  db = await createStore();
  config = {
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
  ({ app, agent, auth } = await createApp(db, config));
  const response = await app.request("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(response.status, 200);
  token = (await response.json()).token;
});
after(async () => {
  await db.close();
  await rm(directory, { recursive: true, force: true });
});

test("health reports storage backends without exposing credentials", async () => {
  const response = await app.request("/api/health");
  assert.equal(response.status, 200);
  const health = await response.json();
  assert.deepEqual(health.persistence, { records: "embedded", files: "local" });
  assert.equal(JSON.stringify(health).includes("fixture"), false);
});

test("API errors include stable codes while retaining the existing error message contract", async () => {
  const unauthenticated = await app.request("/api/workspace");
  assert.equal(unauthenticated.status, 401);
  assert.equal((await unauthenticated.json()).code, "AUTHENTICATION_REQUIRED");

  const invalidRoute = await app.request("/api/conversations/not-a-uuid", { headers: headers() });
  assert.equal(invalidRoute.status, 422);
  assert.equal((await invalidRoute.json()).code, "VALIDATION_FAILED");
});

test("API protects private data and rejects unrelated web origins", async () => {
  assert.equal((await app.request("/api/workspace")).status, 401);
  assert.equal(
    (
      await app.request("/api/workspace", {
        headers: { ...headers(), Origin: "https://unrelated.example" },
      })
    ).status,
    403,
  );
});
test("sample-mode local conversations keep separate, persistent histories per thread", async () => {
  const firstId = randomUUID();
  const secondId = randomUUID();
  const messages = [
    { id: randomUUID(), role: "user", content: "Préparer le lancement du projet" },
    { id: randomUUID(), role: "assistant", content: "Commençons par les priorités." },
  ];
  assert.equal((await app.request("/api/conversations", { headers: headers() })).status, 200);
  const saved = await app.request(`/api/conversations/${firstId}`, {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify({ messages }),
  });
  assert.equal(saved.status, 200, await saved.clone().text());
  const createdEmpty = await app.request(`/api/conversations/${secondId}`, {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify({ messages: [] }),
  });
  assert.equal(createdEmpty.status, 200);
  const emptyThread = await app.request(`/api/conversations/${secondId}`, { headers: headers() });
  assert.deepEqual((await emptyThread.json()).messages, []);
  const secondMessages = [
    { id: randomUUID(), role: "user", content: "Préparer le budget de lancement" },
  ];
  const savedSecond = await app.request(`/api/conversations/${secondId}`, {
    method: "PUT",
    headers: headers(),
    body: JSON.stringify({ messages: secondMessages }),
  });
  assert.equal(savedSecond.status, 200);

  const first = await app.request(`/api/conversations/${firstId}`, { headers: headers() });
  assert.deepEqual((await first.json()).messages, messages);
  const second = await app.request(`/api/conversations/${secondId}`, { headers: headers() });
  assert.deepEqual((await second.json()).messages, secondMessages);
  const list = await app.request("/api/conversations", { headers: headers() });
  const summaries = (await list.json()).threads;
  assert.deepEqual(
    summaries.map((thread: { id: string }) => thread.id).sort(),
    [firstId, secondId].sort(),
  );
  assert.equal(
    summaries.find((thread: { id: string }) => thread.id === firstId).title,
    "Préparer le lancement du projet",
  );
  assert.equal(
    summaries.find((thread: { id: string }) => thread.id === secondId).title,
    "Préparer le budget de lancement",
  );

  const main = await app.request("/api/conversation", { headers: headers() });
  assert.deepEqual((await main.json()).messages, []);
  assert.equal(
    (await app.request(`/api/conversations/not-a-uuid`, { headers: headers() })).status,
    422,
  );
});

test("the Alineo preview-safe session header authenticates and retains legacy compatibility", async () => {
  const response = await app.request("/api/workspace", {
    headers: { "X-Alineo-Session": token },
  });
  assert.equal(response.status, 200);
  const legacyResponse = await app.request("/api/workspace", {
    headers: { "X-OpenFuse-Session": token },
  });
  assert.equal(legacyResponse.status, 200);
  const preflight = await app.request("/api/workspace", {
    method: "OPTIONS",
    headers: {
      Origin: "http://localhost:8081",
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "x-alineo-session,x-openfuse-session",
    },
  });
  assert.match(preflight.headers.get("Access-Control-Allow-Headers") ?? "", /x-alineo-session/i);
  assert.match(preflight.headers.get("Access-Control-Allow-Headers") ?? "", /x-openfuse-session/i);
});
test("signing out revokes only the current session", async () => {
  const signIn = await app.request("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  const revoked = (await signIn.json()).token;
  const auth = { Authorization: `Bearer ${revoked}` };
  const previewAuth = { "X-OpenFuse-Session": revoked };
  assert.equal(
    (await app.request("/api/session", { method: "DELETE", headers: previewAuth })).status,
    200,
  );
  assert.equal((await app.request("/api/workspace", { headers: auth })).status, 401);
  assert.equal(
    (await app.request("/api/session", { method: "DELETE", headers: auth })).status,
    401,
  );
  assert.equal((await app.request("/api/workspace", { headers: headers() })).status, 200);
});
test("an expired session is rejected and its row is removed", async () => {
  const signIn = await app.request("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  const expired = (await signIn.json()).token;
  const id = createHash("sha256").update(expired).digest("hex");
  await db.put("system", "sessions", { id, owner: "local-user", expiresAt: Date.now() - 1 });
  const response = await app.request("/api/workspace", {
    headers: { Authorization: `Bearer ${expired}` },
  });
  assert.equal(response.status, 401);
  assert.equal(await db.get("system", "sessions", id), null);
});
test("an expired session still returns 401 when its cleanup fails", async (t) => {
  const signIn = await app.request("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  const expired = (await signIn.json()).token;
  const id = createHash("sha256").update(expired).digest("hex");
  await db.put("system", "sessions", { id, owner: "local-user", expiresAt: Date.now() - 1 });
  t.mock.method(db, "remove", () => Promise.reject(new Error("db unavailable")));
  const response = await app.request("/api/workspace", {
    headers: { Authorization: `Bearer ${expired}` },
  });
  assert.equal(response.status, 401);
});
test("file operations recover a published PDF when metadata persistence fails", async (t) => {
  const owner = "file-recovery";
  const bytes = await createSamplePdf();
  const insert = db.insertIfAbsent.bind(db);
  let publishedId = "";
  t.mock.method(db, "insertIfAbsent", async (...args: Parameters<Store["insertIfAbsent"]>) => {
    if (args[0] === owner && args[1] === "files" && !publishedId) {
      publishedId = args[2].id;
      throw new Error("metadata unavailable");
    }
    return insert(...args);
  });
  await assert.rejects(
    agent.files.import(owner, "sample.pdf", bytes, "fixture", undefined, "import-once"),
    /metadata unavailable/,
  );
  assert.ok(publishedId);
  assert.equal((await agent.files.list(owner)).length, 0);
  const restarted = new Files(db, config, new Auth(db, config, "sample-signing-key"));
  const recovered = await restarted.import(
    owner,
    "sample.pdf",
    bytes,
    "fixture",
    undefined,
    "import-once",
  );
  assert.equal(recovered.id, publishedId);
  assert.deepEqual(new Uint8Array(await restarted.bytes(owner, recovered.id)), bytes);
  assert.equal((await restarted.list(owner)).length, 1);
});

test("file operation identity isolates owners, inputs and independent requests", async () => {
  const owner = "file-identities";
  const bytes = await createSamplePdf();
  const source = await agent.files.import(owner, "sample.pdf", bytes, "fixture");
  const fields = { participant_name: "Sample Student", permission_granted: true };
  const [first, concurrent] = await Promise.all([
    agent.files.fill(owner, source.id, fields, "task-fill"),
    agent.files.fill(owner, source.id, fields, "task-fill"),
  ]);
  assert.equal(first.id, concurrent.id);
  assert.equal(first.createdAt, concurrent.createdAt);
  assert.equal((await agent.files.list(owner)).filter((file) => file.parentId).length, 1);
  const reordered = await agent.files.fill(
    owner,
    source.id,
    {
      permission_granted: true,
      participant_name: "Sample Student",
    },
    "task-fill",
  );
  assert.equal(reordered.id, first.id);
  assert.notEqual((await agent.files.fill(owner, source.id, fields, "another-task")).id, first.id);
  assert.notEqual(
    (await agent.files.fill(owner, source.id, { participant_name: "Another Student" }, "task-fill"))
      .id,
    first.id,
  );
  const manual = await agent.files.fill(owner, source.id, fields);
  assert.notEqual((await agent.files.fill(owner, source.id, fields)).id, manual.id);
  const otherOwner = await agent.files.import(
    "other-file-owner",
    "sample.pdf",
    bytes,
    "fixture",
    undefined,
    "owner-scoped",
  );
  assert.notEqual(
    (await agent.files.import(owner, "sample.pdf", bytes, "fixture", undefined, "owner-scoped")).id,
    otherOwner.id,
  );
});

test("keyed file IDs are UUIDs that work through lookup, content reads and attachments", async () => {
  const owner = "local-user";
  const sample = await createSamplePdf();
  const source = await agent.files.import(owner, "form.pdf", sample, "test");
  const fields = { participant_name: "Sample Student", permission_granted: true };
  const filled = await agent.files.fill(owner, source.id, fields, "task-1:fill_pdf");
  const imported = await agent.files.import(
    owner,
    "a.pdf",
    sample,
    "test",
    undefined,
    "attachment:1",
  );
  assert.equal((await agent.files.fill(owner, source.id, fields, "task-1:fill_pdf")).id, filled.id);
  for (const id of [filled.id, imported.id]) {
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal((await agent.files.get(owner, id)).id, id);
    const content = await app.request(`/api/files/${id}/content`, { headers: headers() });
    assert.equal(content.status, 200);
    assert.equal(
      Buffer.from(await content.arrayBuffer())
        .subarray(0, 5)
        .toString(),
      "%PDF-",
    );
    const proposal = await app.request("/api/actions", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        kind: "email.send",
        data: {
          to: ["sample@example.com"],
          subject: "Attached",
          body: "See attached.",
          attachmentIds: [id],
        },
      }),
    });
    assert.equal(proposal.status, 201);
  }
  assert.equal(deterministicFileId(owner, "x"), deterministicFileId(owner, "x"));
  assert.notEqual(deterministicFileId(owner, "x"), deterministicFileId("other", "x"));
});

test("sample workspace serves a real PDF and filling creates a new version", async () => {
  const response = await app.request("/api/workspace", { headers: headers() });
  assert.equal(response.status, 200);
  const workspace: Workspace = await response.json();
  assert.equal(workspace.mode, "sample");
  assert.equal(workspace.mail.length, 4);
  const original = workspace.files[0];
  assert.equal(original.pageCount, 2);
  const signed = await app.request(original.url);
  assert.equal(signed.headers.get("content-type"), "application/pdf");
  const bytes = new Uint8Array(await signed.arrayBuffer());
  assert.equal(new TextDecoder().decode(bytes.slice(0, 5)), "%PDF-");
  const fill = await app.request(`/api/files/${original.id}/fill`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      fields: { participant_name: "Sample Student", permission_granted: true },
    }),
  });
  assert.equal(fill.status, 201);
  const output: Artifact = await fill.json();
  assert.notEqual(output.id, original.id);
  assert.equal(output.parentId, original.id);
  assert.equal(output.fields?.find((f) => f.name === "participant_name")?.value, "Sample Student");
  const unchanged = await app.request(original.url);
  assert.deepEqual(new Uint8Array(await unchanged.arrayBuffer()), bytes);
  const forged = new URL(original.url);
  forged.searchParams.set("owner", "another-user");
  assert.equal((await app.request(forged.toString())).status, 403);
});
test("reviewed sample email persists a receipt, then revocation blocks another proposal", async () => {
  const propose = () =>
    app.request("/api/actions", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        kind: "email.send",
        data: {
          to: ["sample@example.com"],
          subject: "Permission slip",
          body: "Here is the sample form.",
        },
      }),
    });
  const proposal: ActionProposal = await (await propose()).json();
  assert.equal(proposal.status, "awaiting_review");
  const denied = await app.request(`/api/actions/${proposal.id}/decide`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ hash: proposal.hash, decision: "deny" }),
  });
  assert.equal((await denied.json()).status, "denied");
  const approved: ActionProposal = await (await propose()).json();
  const result = await app.request(`/api/actions/${approved.id}/decide`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ hash: approved.hash, decision: "approve" }),
  });
  const saved: ActionProposal = await result.json();
  assert.equal(saved.status, "succeeded");
  assert.match(saved.result ?? "", /local sent mail/);
  const pending: ActionProposal = await (await propose()).json();
  await app.request("/api/google/disconnect", { method: "POST", headers: headers(), body: "{}" });
  const revoked = await app.request(`/api/actions/${pending.id}/decide`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ hash: pending.hash, decision: "approve" }),
  });
  assert.equal(revoked.status, 409);
});
test("missing browser setup is explicit rather than a fictional browser session", async () => {
  const response = await app.request("/api/browsers", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ url: "https://example.com" }),
  });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /not configured/);
});
test("calendar ranges and complete sample mail threads survive navigation", async () => {
  await app.request("/api/google/connect", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ capability: "read" }),
  });
  const calendars = await app.request("/api/calendars", { headers: headers() });
  assert.equal((await calendars.json())[0].id, "primary");
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);
  const next = new Date(tomorrow.getTime() + 86400000);
  const range = new URLSearchParams({
    timeMin: tomorrow.toISOString(),
    timeMax: next.toISOString(),
    calendarId: "primary",
  });
  const events = await app.request(`/api/calendar/events?${range}`, { headers: headers() });
  assert.equal(events.status, 200);
  assert.deepEqual(await events.json(), []);
  const thread = await app.request("/api/mail/threads/trip-thread", { headers: headers() });
  assert.equal(thread.status, 200);
  assert.equal((await thread.json())[0].id, "mail-fieldtrip");
  const invalid = await app.request(
    "/api/calendar/events?timeMin=2026-09-20T00:00:00Z&timeMax=2026-09-19T00:00:00Z",
    { headers: headers() },
  );
  assert.equal(invalid.status, 422);
});
function sampleRun(threadId: string, runId: string, messageId: string, content: string) {
  return new ConversationAgent(config, agent, "local-user").run({
    threadId,
    runId,
    messages: [{ id: messageId, role: "user", content }],
    tools: [],
    context: [],
    state: {},
  });
}

test("sample agent streams actual AG-UI events without a model key", async () => {
  const info = await app.request("/api/copilotkit/info", { headers: headers() });
  assert.equal(info.status, 200);
  const stream = JSON.stringify(
    await lastValueFrom(
      sampleRun("sample-test", "sample-run", "message1", "Show my calendar").pipe(toArray()),
    ),
  );
  assert.match(stream, /RUN_STARTED/);
  assert.match(stream, /TEXT_MESSAGE_CONTENT/);
  assert.match(stream, /RUN_FINISHED/);
  assert.match(stream, /Your local calendar has/);
});

test("sample agent keeps open-ended replies in French for the French workspace", async () => {
  const stream = JSON.stringify(
    await lastValueFrom(
      sampleRun(
        "sample-french-thread",
        "sample-french-run",
        "message-french",
        "Aide-moi à organiser ma journée",
      ).pipe(toArray()),
    ),
  );
  assert.match(stream, /J’ai enregistré/);
  assert.match(stream, /Activité/);
  assert.doesNotMatch(stream, /I’ve saved/);
});

test("guided document delegation streams a rich tool result bound to its saved task", async () => {
  const events = await lastValueFrom(
    sampleRun(
      "document-thread",
      "document-run",
      "document-request",
      "Complete the permission slip",
    ).pipe(toArray()),
  );
  const start = events.find((event) => event.type === EventType.TOOL_CALL_START);
  const result = events.find((event) => event.type === EventType.TOOL_CALL_RESULT);
  assert.equal(start?.toolCallName, "delegate_task");
  assert.equal(result?.toolCallId, start?.toolCallId);
  assert.ok(result && typeof result.content === "string");
  const { id } = JSON.parse(result.content);
  const task = await db.get<{ input: { messageId: string }; kind: string }>(
    "local-user",
    "tasks",
    id,
  );
  assert.equal(task?.kind, "document");
  assert.equal(task?.input.messageId, "mail-fieldtrip");
});

test("signed links authorize only the requests their page makes", async () => {
  const link = (path: string) => {
    const url = new URL(auth.sign("local-user", path));
    return `${url.pathname}${url.search}`;
  };
  const file = link(`/api/files/${randomUUID()}/content`);
  const consoleLink = link(`/api/browsers/${randomUUID()}/console`);
  // Accepted links reach the handler, which then finds no such resource.
  assert.equal((await app.request(file)).status, 404);
  assert.equal((await app.request(file, { method: "HEAD" })).status, 404);
  assert.equal((await app.request(consoleLink)).status, 404);
  assert.equal(
    (
      await app.request(consoleLink, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "key", key: "Enter" }),
      })
    ).status,
    404,
  );
  // Any other method needs a session, so a route added later cannot inherit link access.
  for (const [path, method] of [
    [file, "PUT"],
    [file, "DELETE"],
    [file, "POST"],
    [consoleLink, "DELETE"],
    [consoleLink, "PATCH"],
  ])
    assert.equal((await app.request(path, { method })).status, 401, `${method} ${path}`);
});
