import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  accessKeyFromEnv,
  assertApiDeploymentConfig,
  browserWorkerUrl,
  type Config,
  defaultDataDir,
  parseComposioAuthConfigs,
  readConfig,
  shadowedEnvKeys,
} from "../apps/server/src/config.ts";

const sampleConfig: Config = {
  mode: "sample",
  port: 8787,
  host: "127.0.0.1",
  publicUrl: "http://localhost:8787",
  dataDir: ".alineo",
  agentBackend: "sample",
  googleRedirectUri: "http://localhost:8787/api/google/callback",
  allowedOrigins: ["http://localhost:8081"],
};

function liveConfig(intelligenceApiKey?: string): Config {
  return {
    ...sampleConfig,
    mode: "live",
    agentBackend: "model",
    intelligenceApiKey,
  };
}

const missingKeyMessage =
  "Alineo requires CPK_INTELLIGENCE_API_KEY. " +
  "Run `npx copilotkit@latest login` and `npx copilotkit@latest project select`, " +
  "then set the generated server-only key. " +
  "See https://docs.copilotkit.ai/intelligence/connect-your-runtime";
const testEncryptionKey = Buffer.alloc(32, 23).toString("base64");

test("the local sample does not require Intelligence, while live mode does", () => {
  for (const key of [undefined, "", " \t\n"]) {
    assert.doesNotThrow(() =>
      assertApiDeploymentConfig({ ...sampleConfig, intelligenceApiKey: key }),
    );
    assert.throws(() => assertApiDeploymentConfig({ ...liveConfig(), intelligenceApiKey: key }), {
      name: "Error",
      message: missingKeyMessage,
    });
  }
});

test("sample and live modes accept a non-empty Intelligence key", () => {
  for (const mode of [sampleConfig, liveConfig()]) {
    assert.doesNotThrow(() =>
      assertApiDeploymentConfig({ ...mode, intelligenceApiKey: "test-project-key-never-sent" }),
    );
  }
});

test("Composio auth-config mappings are server-side JSON with validated toolkit slugs", () => {
  assert.equal(parseComposioAuthConfigs(undefined), undefined);
  assert.equal(parseComposioAuthConfigs("  "), undefined);
  assert.deepEqual(parseComposioAuthConfigs('{"github":" ac_github ","notion":"ac_notion"}'), {
    github: "ac_github",
    notion: "ac_notion",
  });
  for (const value of ["not-json", "[]", "null", '{"GitHub":"ac_1"}', '{"github":" "}']) {
    assert.throws(() => parseComposioAuthConfigs(value), /COMPOSIO_AUTH_CONFIGS_JSON/);
  }
});

test("web search defaults to Parallel, supports Tavily selection and can be disabled", (t) => {
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
  });
  process.env.WORKSPACE_MODE = "sample";
  process.env.AGENT_BACKEND = "model";
  process.env.HOST = "127.0.0.1";
  process.env.CPK_INTELLIGENCE_API_KEY = "test-project-key-never-sent";
  delete process.env.WEB_SEARCH_PROVIDER;
  delete process.env.TAVILY_API_KEY;
  assert.equal(readConfig().webSearchProvider, "parallel");
  assert.equal(readConfig().tavilyApiKey, undefined);
  process.env.WEB_SEARCH_PROVIDER = "tavily";
  process.env.TAVILY_API_KEY = "  tavily-fixture-key  ";
  assert.equal(readConfig().webSearchProvider, "tavily");
  assert.equal(readConfig().tavilyApiKey, "tavily-fixture-key");
  process.env.WEB_SEARCH_PROVIDER = "invalid";
  assert.throws(() => readConfig(), /WEB_SEARCH_PROVIDER must be parallel or tavily/);
  process.env.WEB_SEARCH_PROVIDER = "tavily";
  delete process.env.TAVILY_API_KEY;
  delete process.env.WEB_SEARCH_ENABLED;
  assert.equal(readConfig().webSearchEnabled, true);
  for (const value of ["true", "", "1", "TRUE"]) {
    process.env.WEB_SEARCH_ENABLED = value;
    assert.equal(readConfig().webSearchEnabled, true);
  }
  process.env.WEB_SEARCH_ENABLED = "false";
  assert.equal(readConfig().webSearchEnabled, false);
});

test("the private knowledge base is enabled by default and can be disabled explicitly", (t) => {
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
  });
  process.env.WORKSPACE_MODE = "sample";
  process.env.AGENT_BACKEND = "sample";
  process.env.HOST = "127.0.0.1";
  delete process.env.KNOWLEDGE_BASE_ENABLED;
  assert.equal(readConfig().knowledgeBaseEnabled, true);
  process.env.KNOWLEDGE_BASE_ENABLED = "false";
  assert.equal(readConfig().knowledgeBaseEnabled, false);
});

test("Jev mode is off by default and validates explicit modes", async () => {
  const { readConfig } = await import("../apps/server/src/config.ts");
  const old = {
    JEV_MODE: process.env.JEV_MODE,
    TYPESAFE_API_KEY: process.env.TYPESAFE_API_KEY,
    CPK_INTELLIGENCE_API_KEY: process.env.CPK_INTELLIGENCE_API_KEY,
  };
  try {
    process.env.CPK_INTELLIGENCE_API_KEY = "test-project-key-never-sent";
    delete process.env.JEV_MODE;
    assert.equal(readConfig().jevMode, "off");
    process.env.JEV_MODE = "sample";
    assert.equal(readConfig().jevMode, "sample");
    process.env.JEV_MODE = "live";
    delete process.env.TYPESAFE_API_KEY;
    assert.throws(() => readConfig(), /TYPESAFE_API_KEY/);
    process.env.TYPESAFE_API_KEY = "fixture-key";
    assert.equal(readConfig().typesafeApiKey, "fixture-key");
    process.env.JEV_MODE = "invalid";
    assert.throws(() => readConfig(), /JEV_MODE/);
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("browser worker URL keeps an existing scheme and adds http to host:port", () => {
  assert.equal(browserWorkerUrl(undefined), undefined);
  assert.equal(browserWorkerUrl("  "), undefined);
  assert.equal(browserWorkerUrl("http://127.0.0.1:8790"), "http://127.0.0.1:8790");
  assert.equal(browserWorkerUrl("https://browser.internal:8790"), "https://browser.internal:8790");
  assert.equal(browserWorkerUrl("alineo-browser-h4fx:8790"), "http://alineo-browser-h4fx:8790");
});

test("environment variables that override a different .env value are reported by name", () => {
  const file = { OPENAI_API_KEY: "sk-or-file", MODEL: "openai/gpt-5", PORT: "8787", EMPTY: "" };
  const env = { OPENAI_API_KEY: "sk-proj-system", MODEL: "openai/gpt-5", EMPTY: "set" };
  assert.deepEqual(shadowedEnvKeys(file, env), ["OPENAI_API_KEY", "EMPTY"]);
  assert.deepEqual(shadowedEnvKeys(file, {}), []);
});

test("computer provider defaults to Docker and e2b-desktop requires a server-side key", async () => {
  const { readConfig } = await import("../apps/server/src/config.ts");
  const keys = [
    "COMPUTER_PROVIDER",
    "COMPUTER_ENABLED",
    "E2B_API_KEY",
    "COMPUTER_E2B_TEMPLATE",
    "COMPUTER_DEPLOYMENT_ID",
    "CPK_INTELLIGENCE_API_KEY",
  ];
  const old = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    process.env.CPK_INTELLIGENCE_API_KEY = "test-project-key-never-sent";
    for (const key of keys.slice(0, 5)) delete process.env[key];
    assert.equal(readConfig().computerProvider, "docker");
    process.env.COMPUTER_DEPLOYMENT_ID = " ";
    assert.equal(readConfig().computerDeploymentId, undefined);
    delete process.env.COMPUTER_DEPLOYMENT_ID;
    process.env.COMPUTER_PROVIDER = "k8s";
    assert.throws(() => readConfig(), /COMPUTER_PROVIDER/);
    process.env.COMPUTER_PROVIDER = "e2b-desktop";
    process.env.COMPUTER_ENABLED = "true";
    process.env.E2B_API_KEY = " ";
    assert.throws(() => readConfig(), /E2B_API_KEY/);
    process.env.E2B_API_KEY = "fixture-key";
    // A team-wide sandbox namespace needs an explicit, unique deployment id.
    assert.throws(() => readConfig(), /COMPUTER_DEPLOYMENT_ID/);
    process.env.COMPUTER_DEPLOYMENT_ID = "fixture-deployment";
    const config = readConfig();
    assert.equal(config.computerProvider, "e2b-desktop");
    assert.equal(config.computerE2bTemplate, "desktop");
    assert.equal(config.e2bApiKey, "fixture-key");
  } finally {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("Alineo config is preferred while earlier credentials and data stay compatible", async (t) => {
  const key = "k".repeat(24);
  assert.equal(accessKeyFromEnv({ ALINEO_ACCESS_KEY: key }), key);
  assert.equal(accessKeyFromEnv({ ALINEO_ACCESS_KEY: key, OPENFUSE_ACCESS_KEY: "legacy" }), key);
  assert.equal(accessKeyFromEnv({ OPENFUSE_ACCESS_KEY: key }), key);
  assert.equal(accessKeyFromEnv({ OPENMUSE_ACCESS_KEY: key }), key);
  assert.equal(accessKeyFromEnv({ OPENFUSE_ACCESS_KEY: "", OPENMUSE_ACCESS_KEY: key }), key);
  assert.equal(accessKeyFromEnv({}), undefined);

  const root = await mkdtemp(join(tmpdir(), "alineo-data-dir-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal(defaultDataDir(root), ".alineo");
  await mkdir(join(root, ".openmuse"));
  assert.equal(defaultDataDir(root), ".openmuse");
  await mkdir(join(root, ".openfuse"));
  assert.equal(defaultDataDir(root), ".openfuse");
  await mkdir(join(root, ".alineo"));
  assert.equal(defaultDataDir(root), ".alineo");
});

test("live Supabase Auth requires a paired project key and PostgreSQL URL without a shared key", (t) => {
  const keys = [
    "WORKSPACE_MODE",
    "AGENT_BACKEND",
    "HOST",
    "PUBLIC_API_URL",
    "RENDER_EXTERNAL_URL",
    "CPK_INTELLIGENCE_API_KEY",
    "TOKEN_ENCRYPTION_KEY",
    "ALINEO_ACCESS_KEY",
    "OPENFUSE_ACCESS_KEY",
    "OPENMUSE_ACCESS_KEY",
    "DATABASE_URL",
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_STORAGE_BUCKET",
    "FILE_STORAGE",
    "COMPUTER_ENABLED",
    "COMPUTER_PROVIDER",
    "E2B_API_KEY",
    "COMPUTER_DEPLOYMENT_ID",
  ];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.WORKSPACE_MODE = "live";
  process.env.AGENT_BACKEND = "model";
  process.env.HOST = "0.0.0.0";
  process.env.RENDER_EXTERNAL_URL = "https://alineo-api.example.test";
  delete process.env.PUBLIC_API_URL;
  process.env.CPK_INTELLIGENCE_API_KEY = "fixture-intelligence-key";
  process.env.TOKEN_ENCRYPTION_KEY = testEncryptionKey;
  process.env.DATABASE_URL = "postgres://alineo@db.example.test/postgres";
  process.env.SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_fixture";
  delete process.env.ALINEO_ACCESS_KEY;
  delete process.env.OPENFUSE_ACCESS_KEY;
  delete process.env.OPENMUSE_ACCESS_KEY;
  delete process.env.FILE_STORAGE;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.COMPUTER_ENABLED;
  delete process.env.COMPUTER_PROVIDER;
  delete process.env.E2B_API_KEY;
  delete process.env.COMPUTER_DEPLOYMENT_ID;

  const config = readConfig();
  assert.equal(config.publicUrl, "https://alineo-api.example.test");
  assert.equal(config.googleRedirectUri, "https://alineo-api.example.test/api/google/callback");
  assert.equal(config.supabaseUrl, "https://project.supabase.co");
  assert.equal(config.supabasePublishableKey, "sb_publishable_fixture");
  assert.equal(config.databaseUrl, "postgres://alineo@db.example.test/postgres");

  delete process.env.SUPABASE_PUBLISHABLE_KEY;
  assert.throws(() => readConfig(), /must be configured together/);
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_fixture";
  delete process.env.DATABASE_URL;
  assert.throws(() => readConfig(), /requires DATABASE_URL/);
});

test("task worker polling interval can be tuned for low-cost hosting and is bounded", (t) => {
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
  });
  for (const key of [
    "TASK_POLL_INTERVAL_MS",
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_STORAGE_BUCKET",
    "FILE_STORAGE",
    "DATABASE_URL",
    "COMPUTER_PROVIDER",
    "E2B_API_KEY",
    "COMPUTER_DEPLOYMENT_ID",
    "WEB_SEARCH_PROVIDER",
    "JEV_MODE",
    "TYPESAFE_API_KEY",
    "COMPOSIO_AUTH_CONFIGS_JSON",
  ])
    delete process.env[key];
  process.env.WORKSPACE_MODE = "sample";
  process.env.AGENT_BACKEND = "sample";
  process.env.HOST = "127.0.0.1";
  process.env.COMPUTER_ENABLED = "false";

  assert.equal(readConfig().taskPollIntervalMs, 1000);
  process.env.TASK_POLL_INTERVAL_MS = "5000";
  assert.equal(readConfig().taskPollIntervalMs, 5000);
  for (const value of ["0", "249", "60001", "1.5", "invalid"]) {
    process.env.TASK_POLL_INTERVAL_MS = value;
    assert.throws(() => readConfig(), /TASK_POLL_INTERVAL_MS must be an integer/);
  }
});

test("Render-style private storage requires the server-only service-role key", (t) => {
  const keys = [
    "WORKSPACE_MODE",
    "AGENT_BACKEND",
    "HOST",
    "CPK_INTELLIGENCE_API_KEY",
    "TOKEN_ENCRYPTION_KEY",
    "DATABASE_URL",
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_STORAGE_BUCKET",
    "FILE_STORAGE",
  ];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.WORKSPACE_MODE = "live";
  process.env.AGENT_BACKEND = "model";
  process.env.HOST = "0.0.0.0";
  process.env.CPK_INTELLIGENCE_API_KEY = "fixture-intelligence-key";
  process.env.TOKEN_ENCRYPTION_KEY = "invalid-base64-key";
  assert.throws(
    () => readConfig(),
    /TOKEN_ENCRYPTION_KEY must be 32 random bytes encoded as base64/,
  );
  process.env.TOKEN_ENCRYPTION_KEY = testEncryptionKey;
  process.env.DATABASE_URL = "postgres://alineo@db.example.test/postgres";
  process.env.SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_fixture";
  process.env.SUPABASE_STORAGE_BUCKET = "alineo-files";
  process.env.FILE_STORAGE = "supabase";
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  assert.throws(
    () => assertApiDeploymentConfig(readConfig()),
    /FILE_STORAGE=supabase requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY/,
  );
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-service-role-key-never-a-real-credential";
  const config = readConfig();
  assert.equal(config.fileStorage, "supabase");
  assert.equal(config.supabaseStorageBucket, "alineo-files");
  assert.doesNotThrow(() => assertApiDeploymentConfig(config));

  process.env.FILE_STORAGE = "remote";
  assert.throws(() => readConfig(), /FILE_STORAGE must be local or supabase/);
});
