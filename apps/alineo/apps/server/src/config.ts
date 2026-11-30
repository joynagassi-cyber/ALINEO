import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

/** .env keys whose file value loses to a different value already set in the environment. */
export function shadowedEnvKeys(
  file: Record<string, string | undefined>,
  env: Record<string, string | undefined> = process.env,
): string[] {
  return Object.keys(file).filter((key) => env[key] !== undefined && env[key] !== file[key]);
}

if (existsSync(".env")) {
  // loadEnvFile never overrides existing variables. A stale shell or system-wide value
  // (for example OPENAI_API_KEY) would otherwise silently replace the .env setting.
  const shadowed = shadowedEnvKeys(parseEnv(readFileSync(".env", "utf8")));
  process.loadEnvFile(".env");
  if (shadowed.length)
    console.warn(
      `[Alineo] Using ${shadowed.join(", ")} from the environment instead of .env. ` +
        (shadowed.length === 1
          ? "Unset it to use the .env value."
          : "Unset them to use the .env values."),
    );
}
// Keep SDK telemetry off in sample and live deployments unless the operator opts in.
// Only an explicit false enables it; normalize blank or malformed values to true.
// Config loads before runtime imports so the SDK observes this setting.
process.env.COPILOTKIT_TELEMETRY_SAMPLE_RATE ??= "1";
process.env.COPILOTKIT_TELEMETRY_DISABLED =
  process.env.COPILOTKIT_TELEMETRY_DISABLED?.trim().toLowerCase() === "false" ? "false" : "true";

export interface Config {
  mode: "sample" | "live";
  port: number;
  host: string;
  publicUrl: string;
  dataDir: string;
  databaseUrl?: string;
  supabaseUrl?: string;
  supabasePublishableKey?: string;
  supabaseServiceRoleKey?: string;
  supabaseStorageBucket?: string;
  fileStorage?: "local" | "supabase";
  publicWebUrl?: string;
  accessKey?: string;
  encryptionKey?: string;
  model?: string;
  jevMode?: "off" | "sample" | "live";
  typesafeApiKey?: string;
  jevModel?: string;
  agentBackend: "sample" | "model" | "agui";
  agentUrl?: string;
  agentToken?: string;
  intelligenceApiKey?: string;
  googleClientId?: string;
  googleClientSecret?: string;
  googleRedirectUri: string;
  workerUrl?: string;
  workerToken?: string;
  taskWorkerEnabled?: boolean;
  taskPollIntervalMs?: number;
  webSearchEnabled?: boolean;
  knowledgeBaseEnabled?: boolean;
  webSearchProvider?: WebSearchProvider;
  tavilyApiKey?: string;
  computerEnabled?: boolean;
  computerImage?: string;
  /** Brand already persisted in the local computer deployment metadata, if any. */
  computerName?: "alineo" | "openfuse" | "openmuse";
  /** Set at startup for older installs that predate computer-name metadata. */
  computerLegacyNames?: boolean;
  computerDeploymentId?: string;
  computerProvider?: ComputerProvider;
  computerE2bTemplate?: string;
  e2bApiKey?: string;
  composioApiKey?: string;
  composioAuthConfigs?: Record<string, string>;
  allowedOrigins: string[];
  trustProxy?: boolean;
}

export type ComputerProvider = "docker" | "e2b-desktop";
export type WebSearchProvider = "parallel" | "tavily";

/** Pinned so live rankings do not shift when TypeSafe moves the `jev-latest` alias. */
export const defaultJevModel = "jev-1.13.0";

export const intelligenceKeyRequiredMessage =
  "Alineo requires CPK_INTELLIGENCE_API_KEY. " +
  "Run `npx copilotkit@latest login` and `npx copilotkit@latest project select`, " +
  "then set the generated server-only key. " +
  "See https://docs.copilotkit.ai/intelligence/connect-your-runtime";

export function required(name: string, message: string, value = process.env[name]): string {
  if (!value?.trim()) throw new Error(message);
  return value.trim();
}

export function parseComposioAuthConfigs(value?: string): Record<string, string> | undefined {
  const input = value?.trim();
  if (!input) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    throw new Error(
      "COMPOSIO_AUTH_CONFIGS_JSON must contain a JSON object of toolkit slugs to auth-config IDs",
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new Error(
      "COMPOSIO_AUTH_CONFIGS_JSON must contain a JSON object of toolkit slugs to auth-config IDs",
    );
  const result: Record<string, string> = {};
  for (const [slug, id] of Object.entries(parsed)) {
    if (
      !/^[a-z][a-z0-9_-]{0,63}$/.test(slug) ||
      typeof id !== "string" ||
      !id.trim() ||
      id.length > 240
    )
      throw new Error(
        "COMPOSIO_AUTH_CONFIGS_JSON contains an invalid toolkit slug or auth-config ID",
      );
    result[slug] = id.trim();
  }
  if (Object.keys(result).length > 40)
    throw new Error("COMPOSIO_AUTH_CONFIGS_JSON may contain at most 40 toolkit mappings");
  return Object.keys(result).length ? result : undefined;
}

export function assertApiDeploymentConfig(config: Config): void {
  // The local sample uses CopilotKit's SSE runtime and never contacts the
  // Intelligence service. Live deployments still require its server-only key.
  if (config.mode === "live")
    required(
      "CPK_INTELLIGENCE_API_KEY",
      intelligenceKeyRequiredMessage,
      config.intelligenceApiKey ?? "",
    );
}

/** Accept a full worker URL, or host:port from a platform that omits the scheme. */
export function browserWorkerUrl(value?: string): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return trimmed.includes("://") ? trimmed : `http://${trimmed}`;
}

/** The data directory when DATA_DIR is unset, relative to `cwd`. */
export function defaultDataDir(cwd = process.cwd()): string {
  const current = ".alineo";
  if (existsSync(resolve(cwd, current))) return current;
  // Keep existing local workspaces in place after the user-facing product rename.
  for (const legacy of [".openfuse", ".openmuse"])
    if (existsSync(resolve(cwd, legacy))) return legacy;
  return current;
}

/** The Alineo access key, with compatibility for existing installations. */
export function accessKeyFromEnv(env: Record<string, string | undefined> = process.env) {
  return env.ALINEO_ACCESS_KEY || env.OPENFUSE_ACCESS_KEY || env.OPENMUSE_ACCESS_KEY;
}

// Provider SDKs retry transient failures before the response starts, with
// exponential backoff: OpenAI and Anthropic retry HTTP 408, 409, 429, 5xx and
// connection errors and honor retry-after; Gemini retries 408, 429, 500, 502,
// 503 and 504. Other 4xx responses such as 400, 401 and 403 fail on the first
// attempt, and a stream that fails after it starts is not retried. External
// writes never re-fire here: they are dispatched outside the model loop through
// reviewed, idempotency-keyed actions.
export const MODEL_MAX_RETRIES = 2;
function isTokenEncryptionKey(value: string): boolean {
  const bytes = Buffer.from(value, "base64");
  return bytes.length === 32 && bytes.toString("base64") === value;
}

export function readConfig(): Config {
  const mode = process.env.WORKSPACE_MODE ?? "sample";
  if (mode !== "sample" && mode !== "live")
    throw new Error("WORKSPACE_MODE must be sample or live");
  const backend = process.env.AGENT_BACKEND ?? (mode === "sample" ? "sample" : "model");
  if (backend !== "sample" && backend !== "model" && backend !== "agui")
    throw new Error("AGENT_BACKEND must be sample, model or agui");
  if (mode === "live" && backend === "sample")
    throw new Error("Live workspaces cannot use the sample agent");
  const webSearchProvider = process.env.WEB_SEARCH_PROVIDER?.trim().toLowerCase() || "parallel";
  if (webSearchProvider !== "parallel" && webSearchProvider !== "tavily")
    throw new Error("WEB_SEARCH_PROVIDER must be parallel or tavily");
  const jevMode = process.env.JEV_MODE ?? "off";
  if (jevMode !== "off" && jevMode !== "sample" && jevMode !== "live")
    throw new Error("JEV_MODE must be off, sample or live");
  const typesafeApiKey = process.env.TYPESAFE_API_KEY?.trim();
  if (jevMode === "live" && !typesafeApiKey)
    throw new Error("JEV_MODE=live requires a nonblank TYPESAFE_API_KEY");
  const computerProvider = process.env.COMPUTER_PROVIDER?.trim() || "docker";
  if (computerProvider !== "docker" && computerProvider !== "e2b-desktop")
    throw new Error("COMPUTER_PROVIDER must be docker or e2b-desktop");
  const e2bApiKey = process.env.E2B_API_KEY?.trim();
  if (process.env.COMPUTER_ENABLED === "true" && computerProvider === "e2b-desktop") {
    if (!e2bApiKey)
      throw new Error("COMPUTER_PROVIDER=e2b-desktop requires a nonblank E2B_API_KEY");
    // Sandboxes are matched by metadata across the whole E2B team, and every default
    // install would otherwise derive the same deployment label from localhost:8787.
    if (!process.env.COMPUTER_DEPLOYMENT_ID?.trim())
      throw new Error(
        "COMPUTER_PROVIDER=e2b-desktop requires a unique COMPUTER_DEPLOYMENT_ID, e.g. from `openssl rand -hex 12`",
      );
  }
  const port = Number(process.env.PORT ?? 8787);
  const encryptionKey = process.env.TOKEN_ENCRYPTION_KEY?.trim() || undefined;
  if (mode === "live" && encryptionKey && !isTokenEncryptionKey(encryptionKey))
    throw new Error("TOKEN_ENCRYPTION_KEY must be 32 random bytes encoded as base64");
  const taskPollIntervalMs = Number(process.env.TASK_POLL_INTERVAL_MS ?? 1000);
  if (
    !Number.isInteger(taskPollIntervalMs) ||
    taskPollIntervalMs < 250 ||
    taskPollIntervalMs > 60000
  )
    throw new Error("TASK_POLL_INTERVAL_MS must be an integer from 250 to 60000");
  const publicUrl =
    process.env.PUBLIC_API_URL ?? process.env.RENDER_EXTERNAL_URL ?? `http://localhost:${port}`;
  const supabaseUrl = process.env.SUPABASE_URL?.trim() || undefined;
  const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() || undefined;
  if (Boolean(supabaseUrl) !== Boolean(supabasePublishableKey))
    throw new Error("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be configured together");
  if (supabaseUrl) {
    const parsed = new URL(supabaseUrl);
    if (parsed.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(parsed.hostname))
      throw new Error("SUPABASE_URL must use HTTPS");
  }
  const fileStorage = process.env.FILE_STORAGE?.trim().toLowerCase() || "local";
  if (fileStorage !== "local" && fileStorage !== "supabase")
    throw new Error("FILE_STORAGE must be local or supabase");
  const supabaseStorageBucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "alineo-files";
  if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(supabaseStorageBucket))
    throw new Error("SUPABASE_STORAGE_BUCKET must be a simple bucket name");
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || undefined;
  const config: Config = {
    mode,
    port,
    host: process.env.HOST ?? "127.0.0.1",
    publicUrl,
    dataDir: resolve(process.env.DATA_DIR ?? defaultDataDir()),
    databaseUrl: process.env.DATABASE_URL?.trim() || undefined,
    supabaseUrl,
    supabasePublishableKey,
    supabaseServiceRoleKey,
    supabaseStorageBucket,
    fileStorage,
    publicWebUrl: process.env.PUBLIC_WEB_URL?.trim() || "http://localhost:8081",
    accessKey: accessKeyFromEnv(),
    encryptionKey,
    model: process.env.MODEL,
    jevMode,
    typesafeApiKey,
    jevModel: process.env.JEV_MODEL?.trim() || defaultJevModel,
    agentBackend: backend,
    agentUrl: process.env.AGENT_URL,
    agentToken: process.env.AGENT_TOKEN,
    intelligenceApiKey: process.env.CPK_INTELLIGENCE_API_KEY?.trim() || undefined,
    googleClientId: process.env.GOOGLE_CLIENT_ID,
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
    googleRedirectUri: `${publicUrl}/api/google/callback`,
    workerUrl: browserWorkerUrl(process.env.BROWSER_WORKER_URL),
    workerToken: process.env.WORKER_TOKEN,
    taskWorkerEnabled: process.env.TASK_WORKER_ENABLED !== "false",
    taskPollIntervalMs,
    webSearchEnabled: process.env.WEB_SEARCH_ENABLED !== "false",
    knowledgeBaseEnabled: process.env.KNOWLEDGE_BASE_ENABLED !== "false",
    webSearchProvider,
    tavilyApiKey: process.env.TAVILY_API_KEY?.trim() || undefined,
    computerEnabled: process.env.COMPUTER_ENABLED === "true",
    computerImage: process.env.COMPUTER_IMAGE,
    // A blank line from .env is unset; otherwise every such install would share one name.
    computerDeploymentId: process.env.COMPUTER_DEPLOYMENT_ID?.trim() || undefined,
    computerProvider,
    computerE2bTemplate: process.env.COMPUTER_E2B_TEMPLATE?.trim() || "desktop",
    e2bApiKey,
    composioApiKey: process.env.COMPOSIO_API_KEY?.trim() || undefined,
    composioAuthConfigs: parseComposioAuthConfigs(process.env.COMPOSIO_AUTH_CONFIGS_JSON),
    allowedOrigins: (
      process.env.ALLOWED_ORIGINS ?? "http://localhost:8081,http://127.0.0.1:8081"
    ).split(","),
    // Only trust X-Forwarded-For/X-Real-IP when the deployment is known to sit
    // behind a proxy that sets them; otherwise a direct caller can spoof them.
    trustProxy: process.env.TRUST_PROXY === "true",
  };
  const hasSupabaseAuth = Boolean(config.supabaseUrl && config.supabasePublishableKey);
  if (mode === "live" && config.accessKey && config.accessKey.length < 24)
    throw new Error("Live mode requires ALINEO_ACCESS_KEY to contain at least 24 characters");
  if (mode === "live" && !config.encryptionKey)
    throw new Error("Live mode requires TOKEN_ENCRYPTION_KEY (32-byte base64)");
  if (mode === "live" && !hasSupabaseAuth && !config.accessKey)
    throw new Error(
      "Live mode requires either a 24+ character ALINEO_ACCESS_KEY or SUPABASE_URL with SUPABASE_PUBLISHABLE_KEY",
    );
  if (mode === "live" && hasSupabaseAuth && !config.databaseUrl)
    throw new Error(
      "Supabase Auth in live mode requires DATABASE_URL for the Alineo records store",
    );
  if (
    config.fileStorage === "supabase" &&
    (!config.supabaseUrl || !config.supabaseServiceRoleKey || !config.supabaseStorageBucket)
  )
    throw new Error(
      "FILE_STORAGE=supabase requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and a storage bucket",
    );
  if (mode === "sample" && !["127.0.0.1", "localhost", "::1"].includes(config.host))
    throw new Error("Sample workspace is local-only. HOST must be a loopback address.");
  return config;
}
