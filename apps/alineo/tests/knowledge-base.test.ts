import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createApp } from "../apps/server/src/app.ts";
import type { Config } from "../apps/server/src/config.ts";
import { createStore, type Store } from "../apps/server/src/db.ts";
import { KnowledgeBaseService } from "../apps/server/src/knowledge-base.ts";

const serviceRoleFixture = "fixture-service-role-key-never-a-real-credential";
const vector = () => [1, ...Array<number>(383).fill(0)];

function baseConfig(directory: string): Config {
  return {
    mode: "sample",
    port: 8787,
    host: "127.0.0.1",
    publicUrl: "http://localhost:8787",
    dataDir: directory,
    agentBackend: "sample",
    googleRedirectUri: "http://localhost:8787/api/google/callback",
    allowedOrigins: ["http://localhost:8081"],
  };
}

test("private-library search uses the 384d normalized vector, exact RPC contract and threshold", async (t) => {
  const db = await createStore();
  t.after(() => db.close());
  const requests: Array<{ url: URL; init?: RequestInit }> = [];
  const rows = [
    {
      id: "unchanged-chunk-id",
      content: "Extrait privé, fourni uniquement à l’utilisateur authentifié.",
      metadata: {
        doc_id: "intercession-resume",
        title: "La prière d’intercession (résumé)",
        author: "Dutch Sheets",
        language: "fr",
        page_start: 75,
        page_end: 76,
        chunk_index: 14,
        source_file: "original-private-source.pdf",
      },
      similarity: 0.668,
    },
    {
      id: "boundary-chunk-id",
      content: "À la limite exacte du seuil.",
      metadata: {
        doc_id: "harvestime-prayer",
        title: "La Prière d’Intercession (cours Harvestime)",
        language: "fr",
        page_start: 97,
        page_end: 97,
      },
      similarity: 0.45,
    },
    {
      id: "below-threshold-id",
      content: "Ne doit pas être retourné.",
      metadata: {
        doc_id: "private-book",
        title: "Private book",
        language: "en",
        page_start: 1,
        page_end: 2,
      },
      similarity: 0.4499,
    },
  ];
  const service = new KnowledgeBaseService(
    db,
    {
      ...baseConfig("/tmp/unused"),
      knowledgeBaseEnabled: true,
      supabaseUrl: "https://private-project.supabase.co",
      supabaseServiceRoleKey: serviceRoleFixture,
    },
    {
      embedQuery: async (query) => {
        assert.equal(query, "comment préparer son cœur avant de prier ?");
        return vector();
      },
      fetcher: async (input, init) => {
        requests.push({ url: new URL(input instanceof Request ? input.url : String(input)), init });
        return new Response(JSON.stringify(rows), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  );

  const result = await service.search({ query: "comment préparer son cœur avant de prier ?" });
  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.url.pathname, "/rest/v1/rpc/match_kb_chunks");
  assert.equal(requests[0]?.init?.method, "POST");
  const headers = new Headers(requests[0]?.init?.headers);
  assert.equal(headers.get("Authorization"), `Bearer ${serviceRoleFixture}`);
  assert.equal(headers.get("apikey"), serviceRoleFixture);
  const body = JSON.parse(String(requests[0]?.init?.body)) as {
    query_embedding: number[];
    match_count: number;
    filter_language: string | null;
    filter_doc_id: string | null;
  };
  assert.equal(body.query_embedding.length, 384);
  assert.equal(Math.hypot(...body.query_embedding), 1);
  assert.equal(body.match_count, 5);
  assert.equal(body.filter_language, null);
  assert.equal(body.filter_doc_id, null);
  assert.deepEqual(
    result.results.map((hit) => hit.similarity),
    [0.668, 0.45],
  );
  assert.equal(result.results[0]?.citation, "(La prière d’intercession (résumé), p. 75–76)");
  assert.equal(
    result.results[0]?.content,
    "Extrait privé, fourni uniquement à l’utilisateur authentifié.",
  );
  const serialized = JSON.stringify(result);
  assert.ok(!serialized.includes("unchanged-chunk-id"));
  assert.ok(!serialized.includes("source_file"));
  assert.ok(!serialized.includes(serviceRoleFixture));
  assert.ok(!serialized.includes("Ne doit pas être retourné"));
});

test("empty eligible results explicitly say the answer was not found in the private library", async (t) => {
  const db = await createStore();
  t.after(() => db.close());
  const service = new KnowledgeBaseService(
    db,
    {
      ...baseConfig("/tmp/unused"),
      supabaseUrl: "https://private-project.supabase.co",
      supabaseServiceRoleKey: serviceRoleFixture,
    },
    {
      embedQuery: async () => vector(),
      fetcher: async () =>
        new Response(
          JSON.stringify([
            {
              id: "below-threshold-id",
              content: "Not eligible",
              metadata: {
                doc_id: "private-book",
                title: "Private book",
                language: "en",
                page_start: 1,
                page_end: 1,
              },
              similarity: 0.449,
            },
          ]),
          { status: 200 },
        ),
    },
  );
  const result = await service.search({ query: "question" });
  assert.deepEqual(result.results, []);
  assert.equal(result.message, "Je n’ai pas trouvé cette information dans la bibliothèque.");
});

test("catalogue reads metadata only, groups the existing doc IDs, caches, and keeps skill settings per owner", async (t) => {
  const db = await createStore();
  t.after(() => db.close());
  let fetchCount = 0;
  const service = new KnowledgeBaseService(
    db,
    {
      ...baseConfig("/tmp/unused"),
      supabaseUrl: "https://private-project.supabase.co",
      supabaseServiceRoleKey: serviceRoleFixture,
    },
    {
      fetcher: async (input, init) => {
        fetchCount++;
        const url = new URL(input instanceof Request ? input.url : String(input));
        assert.equal(url.pathname, "/rest/v1/kb_chunks");
        assert.equal(url.searchParams.get("select"), "metadata");
        assert.equal(url.searchParams.get("limit"), "5000");
        assert.equal(init?.method, "GET");
        return new Response(
          JSON.stringify([
            {
              metadata: {
                doc_id: "source-fr",
                title: "Source française",
                author: "Autrice",
                language: "fr",
                page_start: 1,
                page_end: 2,
              },
            },
            {
              metadata: {
                doc_id: "source-fr",
                title: "Source française",
                author: "Autrice",
                language: "fr",
                page_start: 3,
                page_end: 4,
              },
            },
            {
              metadata: {
                doc_id: "source-en",
                title: "English source",
                author: "Author",
                language: "en",
                page_start: 1,
                page_end: 2,
              },
            },
          ]),
          { status: 200 },
        );
      },
    },
  );
  const first = await service.snapshot("owner-one");
  const second = await service.snapshot("owner-one");
  assert.equal(fetchCount, 1);
  assert.equal(first.catalogReady, true);
  assert.equal(first.totalChunks, 3);
  assert.equal(first.sourceCount, 2);
  assert.deepEqual(first.languageCounts, { fr: 2, en: 1, other: 0 });
  assert.equal(first.sources.find((source) => source.docId === "source-fr")?.chunkCount, 2);
  assert.equal(second.skill.enabled, true);
  await service.setSkillEnabled("owner-one", false);
  assert.equal((await service.snapshot("owner-one")).skill.enabled, false);
  assert.equal((await service.snapshot("owner-two")).skill.enabled, true);
});

test("knowledge endpoints require an Alineo session and expose only safe state", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "alineo-knowledge-api-"));
  const db: Store = await createStore();
  t.after(async () => {
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  const server = await createApp(db, baseConfig(directory));
  t.after(() => server.agent.stop());
  assert.equal((await server.app.request("/api/knowledge")).status, 401);
  const session = await server.app.request("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(session.status, 200);
  const { token } = (await session.json()) as { token: string };
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const snapshotResponse = await server.app.request("/api/knowledge", { headers });
  assert.equal(snapshotResponse.status, 200);
  const snapshot = await snapshotResponse.json();
  assert.equal(snapshot.configured, false);
  assert.equal(snapshot.skill.enabled, true);
  assert.equal(JSON.stringify(snapshot).includes(serviceRoleFixture), false);

  const disabled = await server.app.request("/api/knowledge/skill", {
    method: "PUT",
    headers,
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(disabled.status, 200);
  assert.deepEqual(await disabled.json(), { enabled: false });
  const workspaceResponse = await server.app.request("/api/workspace", { headers });
  const workspace = await workspaceResponse.json();
  assert.equal(workspace.runtime.knowledgeBaseConfigured, false);
  assert.equal(workspace.runtime.knowledgeSkillEnabled, false);
  const search = await server.app.request("/api/knowledge/search", {
    method: "POST",
    headers,
    body: JSON.stringify({ query: "test question" }),
  });
  assert.equal(search.status, 503);
});
