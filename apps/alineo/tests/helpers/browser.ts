import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { Auth } from "../../apps/server/src/auth.ts";
import { BrowserService } from "../../apps/server/src/browser.ts";
import type { Config } from "../../apps/server/src/config.ts";
import { Store } from "../../apps/server/src/db.ts";
import { Files } from "../../apps/server/src/files.ts";

type Row = { data: Record<string, unknown> };
let sharedEmbeddedPromise: Promise<{
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Row[] }>;
  close: () => Promise<void>;
}> | null = null;

/**
 * Reuse one in-memory PGlite WASM instance per test worker process to avoid
 * accumulating 100-200 MB WASM linear-memory allocations across tests (SIGKILL/OOM).
 * Rows are cleared before and after each fixture so tests stay isolated.
 */
async function sharedTestStore(): Promise<Store> {
  if (!sharedEmbeddedPromise) {
    sharedEmbeddedPromise = (async () => {
      const { PGlite } = await import("@electric-sql/pglite");
      const embedded = new PGlite();
      await embedded.waitReady;
      await embedded.query(
        "CREATE TABLE IF NOT EXISTS records(owner text NOT NULL,kind text NOT NULL,id text NOT NULL,data jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(owner,kind,id))",
      );
      return {
        query: (sql: string, params?: unknown[]) => embedded.query<Row>(sql, params),
        close: () => embedded.close(),
      };
    })();
  }
  const embedded = await sharedEmbeddedPromise;
  await embedded.query("DELETE FROM records");
  return new Store({
    query: (sql, params) => embedded.query(sql, params),
    close: async () => {
      await embedded.query("DELETE FROM records");
    },
  });
}

export async function browserFixture(
  t: TestContext,
  handle: (path: string, body: Record<string, unknown>) => { status?: number; data: unknown },
) {
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
    const result = handle(request.url ?? "", body);
    response.writeHead(result.status ?? 200, { "content-type": "application/json" });
    response.end(JSON.stringify(result.data));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const directory = await mkdtemp(join(tmpdir(), "alineo-browser-service-"));
  const db = await sharedTestStore();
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
    workerUrl: `http://127.0.0.1:${address.port}`,
    workerToken: "test-worker-token-at-least-32-characters",
  };
  const auth = new Auth(db, config, "test-signing-key");
  const service = new BrowserService(db, config, auth, new Files(db, config, auth));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    await rm(directory, { recursive: true, force: true });
  });
  return { db, service, config };
}
