import { createAuth } from "./auth.ts";
import { readConfig } from "./config.ts";
import { createStore } from "./db.ts";
import { Files } from "./files.ts";

const config = readConfig();
if (!config.databaseUrl) throw new Error("File migration requires DATABASE_URL");
if (config.fileStorage !== "supabase")
  throw new Error("Set FILE_STORAGE=supabase and configure the private bucket before migration");

const db = await createStore({ databaseUrl: config.databaseUrl });
try {
  const files = new Files(db, config, await createAuth(db, config));
  const dryRun = process.argv.includes("--dry-run");
  const result = await files.migrateLocalToSupabase({ dryRun });
  console.log(
    `[Alineo] File migration ${dryRun ? "dry run" : "complete"}: ` +
      `${result.verified} verified, ${result.uploaded} uploaded, ` +
      `${result.alreadyPresent} already present, ${result.pendingUpload} pending, ` +
      `${result.total} metadata records.`,
  );
} catch (error) {
  console.error(
    `[Alineo] File migration failed: ${error instanceof Error ? error.message : "Unknown error"}`,
  );
  process.exitCode = 1;
} finally {
  await db.close();
}
