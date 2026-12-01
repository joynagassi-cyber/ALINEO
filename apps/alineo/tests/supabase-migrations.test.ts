import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";

test("Supabase migrations apply cleanly when pgvector is preinstalled in extensions schema", async () => {
  const db = new PGlite({ extensions: { vector } });
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE SCHEMA IF NOT EXISTS extensions;
      CREATE EXTENSION vector SCHEMA extensions;
      CREATE SCHEMA IF NOT EXISTS storage;
      CREATE TABLE storage.buckets (
        id text PRIMARY KEY,
        name text NOT NULL,
        public boolean NOT NULL,
        file_size_limit bigint,
        allowed_mime_types text[]
      );
      SET search_path = public;
    `);

    const migrationsDir = join(import.meta.dirname, "..", "supabase", "migrations");
    const files = readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    assert.ok(files.length >= 4, `Expected at least 4 migrations, found ${files.length}`);

    for (const file of files) {
      const sql = readFileSync(join(migrationsDir, file), "utf8");
      await db.exec(sql);
    }

    const rls = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `SELECT relname, relrowsecurity
         FROM pg_class
        WHERE relnamespace = 'public'::regnamespace
          AND relname IN ('records', 'kb_chunks')
        ORDER BY relname`,
    );
    assert.deepEqual(rls.rows, [
      { relname: "kb_chunks", relrowsecurity: true },
      { relname: "records", relrowsecurity: true },
    ]);

    const grants = await db.query<{ count: string }>(
      `SELECT count(*)::text AS count
         FROM information_schema.role_table_grants
        WHERE table_schema = 'public'
          AND table_name IN ('records', 'kb_chunks')
          AND grantee IN ('anon', 'authenticated', 'PUBLIC')`,
    );
    assert.equal(Number(grants.rows[0]?.count), 0);

    const vec = `[${Array.from({ length: 384 }, (_, i) => (i === 0 ? 1 : 0)).join(",")}]`;
    await db.query(
      `INSERT INTO public.kb_chunks (id, content, metadata, embedding)
       VALUES ('c1', 'hello', '{"doc_id":"d1","language":"fr"}'::jsonb, $1::extensions.vector)`,
      [vec],
    );
    const match = await db.query<{ id: string; similarity: number }>(
      `SELECT id, similarity FROM public.match_kb_chunks($1::extensions.vector, 5, 'fr', 'd1')`,
      [vec],
    );
    assert.equal(match.rows.length, 1);
    assert.equal(match.rows[0]?.id, "c1");
    assert.ok(Math.abs((match.rows[0]?.similarity ?? 0) - 1) < 1e-6);
  } finally {
    await db.close();
  }
});
