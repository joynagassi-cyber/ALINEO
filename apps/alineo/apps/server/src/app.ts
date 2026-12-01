import "./config.ts";
import { createHash, randomUUID } from "node:crypto";
import { MessageSchema } from "@ag-ui/core/schemas";
import { CopilotKitIntelligence } from "@copilotkit/runtime/v2";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  calendarRangeSchema,
  createDefaultFocusWorkspace,
  createDefaultPrayerWorkspace,
  createDefaultVisionWorkspace,
  emailDraftSchema,
  focusWorkspaceSchema,
  mergeFocusWorkspaces,
  prayerWorkspaceSchema,
  proposalSchema,
  visionWorkspaceSchema,
} from "../../../packages/domain/src/index.ts";
import {
  GOOGLE_FREE_MODELS,
  GOOGLE_FREE_MODELS_CHECKED_AT,
  GOOGLE_FREE_MODELS_PRICING_URL,
} from "../../../packages/domain/src/model-providers.ts";
import { ActionService } from "./actions.ts";
import { agentConfigured, makeRuntime } from "./agent.ts";
import { createAuth } from "./auth.ts";
import { BrowserService } from "./browser.ts";
import { type ComposioClientFactory, ComposioService } from "./composio.ts";
import { ComposioCatalogService } from "./composio-catalog.ts";
import { ComputerService, type DockerRunner, resolveComputerDeployment } from "./computer.ts";
import { computerRoutes } from "./computer-routes.ts";
import { assertApiDeploymentConfig, type Config } from "./config.ts";
import type { Store } from "./db.ts";
import { agentRoutes } from "./engine/routes.ts";
import { AgentService } from "./engine/service.ts";
import { AppError, apiErrorCodeForStatus } from "./errors.ts";
import { Files } from "./files.ts";
import { GoogleAuth } from "./google-auth.ts";
import { knowledgeSearchSchema } from "./knowledge-base.ts";
import {
  modelProviderConfigured,
  modelProviderKeyEnv,
  modelProviderSnapshot,
  parseModelSpec,
} from "./model-providers.ts";
import { rateLimit } from "./rate-limit.ts";
import { WorkspaceService } from "./workspace.ts";

const localConversationId = z.string().uuid();
const selectableModelProviders = new Set(["agnes", "openrouter", "google", "groq", "zenmux"]);
const modelIdSchema = z
  .string()
  .trim()
  .min(3)
  .max(240)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/, "Model ID contains unsupported characters");
const composioCatalogQuerySchema = z.object({
  search: z
    .string()
    .trim()
    .max(160)
    .transform((value) => value || undefined)
    .optional(),
  category: z
    .string()
    .trim()
    .max(120)
    .transform((value) => value || undefined)
    .optional(),
  cursor: z
    .string()
    .max(2048)
    .refine(
      (value) =>
        !value.split("").some((character) => {
          const code = character.charCodeAt(0);
          return code < 0x20 || code === 0x7f;
        }),
    )
    .transform((value) => (value.trim() ? value : undefined))
    .optional(),
  limit: z
    .string()
    .regex(/^\d{1,3}$/)
    .optional()
    .transform((value) => (value ? Number(value) : 30))
    .refine((value) => value >= 1 && value <= 100),
  sort_by: z.enum(["usage", "alphabetically"]).optional().default("alphabetically"),
});
function localConversationTitle(messages: unknown[]): string {
  const userMessage = messages.find(
    (message) =>
      typeof message === "object" &&
      message !== null &&
      "role" in message &&
      message.role === "user",
  );
  if (!userMessage || typeof userMessage !== "object" || !("content" in userMessage))
    return "Nouvelle conversation";
  const content = userMessage.content;
  const text =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content
            .filter(
              (part): part is { text: string } =>
                typeof part === "object" &&
                part !== null &&
                "text" in part &&
                typeof part.text === "string",
            )
            .map((part) => part.text)
            .join(" ")
        : "";
  const title = text.replace(/\\s+/g, " ").trim();
  return title
    ? title.length > 72
      ? `${title.slice(0, 69).trimEnd()}…`
      : title
    : "Nouvelle conversation";
}

export async function createApp(
  db: Store,
  config: Config,
  options: {
    docker?: DockerRunner;
    composioFactory?: ComposioClientFactory;
    composioCatalogFetch?: typeof fetch;
  } = {},
) {
  assertApiDeploymentConfig(config);
  await resolveComputerDeployment(config);
  const auth = await createAuth(db, config),
    files = new Files(db, config, auth),
    google = new GoogleAuth(db, config),
    workspace = new WorkspaceService(db, config, files, google);
  const actions = new ActionService(db, {
    execute: (owner, input, connectionId, targetVersion) =>
      workspace.execute(owner, input, connectionId, targetVersion),
    prepare: (owner, input, connectionId) => workspace.prepare(owner, input, connectionId),
    connected: (owner) => workspace.connected(owner),
    connection: (owner) => workspace.connection(owner),
  });
  const browser = new BrowserService(db, config, auth, files);
  const computer = new ComputerService(db, config, options.docker);
  const composio = new ComposioService(config, options.composioFactory);
  const composioCatalog = new ComposioCatalogService(config, options.composioCatalogFetch);
  const agent = new AgentService(
    db,
    config,
    workspace,
    files,
    actions,
    browser,
    computer,
    composio,
  );
  const intelligence = config.intelligenceApiKey
    ? new CopilotKitIntelligence({ apiKey: config.intelligenceApiKey })
    : undefined;
  const runtime = makeRuntime(config, agent, auth, intelligence);
  const app = new Hono<{ Variables: { owner: string } }>();
  const origins = new Set([...config.allowedOrigins, new URL(config.publicUrl).origin]);
  app.use("*", async (c, next) => {
    const origin = c.req.header("origin");
    if (origin && !origins.has(origin)) return c.json({ error: "Origin is not allowed" }, 403);
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
    c.header("Cache-Control", "no-store");
    await next();
  });
  app.use(
    "*",
    cors({
      origin: (origin) => (origins.has(origin) ? origin : undefined),
      allowHeaders: ["Content-Type", "Authorization", "X-Alineo-Session", "X-OpenFuse-Session"],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      credentials: true,
    }),
  );
  app.use(
    "*",
    bodyLimit({
      maxSize: 12 * 1024 * 1024,
      onError: (c) =>
        c.json(
          {
            error: "Request is too large; PDFs must be 10 MB or smaller",
            code: apiErrorCodeForStatus(413),
          },
          413,
        ),
    }),
  );
  app.use("/api/*", rateLimit(Boolean(config.trustProxy)));
  app.use("/api/session", rateLimit(Boolean(config.trustProxy), { maxRequests: 30 }));
  app.use("/api/auth/signup", rateLimit(Boolean(config.trustProxy), { maxRequests: 8 }));
  app.use("/api/composio/connect", rateLimit(Boolean(config.trustProxy), { maxRequests: 8 }));
  app.use("/api/connectors/catalog", rateLimit(Boolean(config.trustProxy), { maxRequests: 30 }));
  app.onError((error, c) => {
    if (error instanceof z.ZodError)
      return c.json(
        {
          error: error.issues.map((i) => i.message).join("; "),
          code: apiErrorCodeForStatus(422),
        },
        422,
      );
    if (error instanceof AppError)
      return c.json({ error: error.message, code: error.code }, error.status);
    if (error.name === "PdfError" || error.name === "RecurringEventError")
      return c.json({ error: error.message, code: apiErrorCodeForStatus(422) }, 422);
    if (error instanceof SyntaxError)
      return c.json({ error: "Invalid request data", code: apiErrorCodeForStatus(400) }, 400);
    // Provider and document errors are useful, but raw stack traces and token-bearing responses are not.
    console.error(`[Alineo] ${error.name}`);
    return c.json(
      {
        error:
          error.name === "PdfError" || error.name === "GoogleApiError"
            ? error.message
            : "Request failed. Check the server setup and try again.",
        code: apiErrorCodeForStatus(502),
      },
      502,
    );
  });
  app.get("/api/health", (c) =>
    c.json({
      ok: true,
      mode: config.mode,
      authProvider:
        config.supabaseUrl && config.supabasePublishableKey
          ? "supabase"
          : config.mode === "live"
            ? "access-key"
            : "local",
      agentConfigured: agentConfigured(config),
      browserConfigured: Boolean(config.workerUrl && config.workerToken),
      persistence: {
        records: config.databaseUrl ? "postgres" : "embedded",
        files: config.fileStorage ?? "local",
      },
    }),
  );
  const emailSchema = z
    .string()
    .trim()
    .email()
    .max(320)
    .transform((value) => value.toLowerCase());
  const passwordSchema = z.string().min(8).max(256);
  app.post("/api/auth/signup", async (c) => {
    const body = z
      .object({ email: emailSchema, password: passwordSchema })
      .parse(await c.req.json());
    const result = await auth.signUp(body.email, body.password);
    return c.json(result, 202);
  });
  app.post("/api/session", async (c) => {
    const body = z
      .object({
        accessKey: z.string().max(512).optional(),
        email: emailSchema.optional(),
        password: passwordSchema.optional(),
      })
      .refine((value) => Boolean(value.email) === Boolean(value.password))
      .refine((value) => !(value.accessKey && value.email))
      .parse(await c.req.json());
    const credentials =
      body.email && body.password ? { email: body.email, password: body.password } : undefined;
    const session = await auth.session(body.accessKey, credentials);
    await workspace.ensureSample(session.owner, actions);
    await agent.ensure(session.owner);
    if (config.mode === "sample") await agent.refreshIdeas(session.owner);
    return c.json({ token: session.token, mode: session.mode });
  });
  app.get("/api/google/callback", async (c) => {
    if (c.req.query("error"))
      return c.html("<h1>Google connection cancelled</h1><p>You can return to Alineo.</p>", 400);
    const state = c.req.query("state"),
      code = c.req.query("code");
    if (!state || !code) throw new AppError("Google callback is incomplete");
    await google.callback(state, code);
    return c.html(
      "<h1>Google is connected</h1><p>Return to Alineo and refresh your workspace.</p>",
    );
  });
  app.use("/api/*", async (c, next) => {
    // A signed URL grants only the requests its page makes: reads, and the console's input.
    const method = c.req.method === "HEAD" ? "GET" : c.req.method;
    const signedRoute =
      (method === "GET" &&
        /^\/api\/files\/[^/]+\/content$|^\/api\/browsers\/[^/]+\/(?:preview|console)$/.test(
          c.req.path,
        )) ||
      (method === "POST" && /^\/api\/browsers\/[^/]+\/console$/.test(c.req.path));
    const owner =
      signedRoute && c.req.query("signature")
        ? auth.verify(new URL(c.req.url))
        : await auth.owner(
            c.req.header("authorization"),
            c.req.header("x-alineo-session") ?? c.req.header("x-openfuse-session"),
          );
    c.set("owner", owner);
    await next();
  });
  app.delete("/api/session", async (c) => {
    await auth.revoke(
      c.req.header("authorization"),
      c.req.header("x-alineo-session") ?? c.req.header("x-openfuse-session"),
    );
    return c.json({ ok: true });
  });
  app.get("/api/workspace", async (c) => {
    const owner = c.get("owner");
    const [snapshot, reachable, knowledgeSkillEnabled] = await Promise.all([
      workspace.snapshot(owner, c.req.query("q")),
      browser.reachable(),
      agent.knowledge.skillEnabled(owner),
    ]);
    snapshot.runtime.knowledgeBaseConfigured = agent.knowledge.isConfigured();
    snapshot.runtime.knowledgeSkillEnabled = knowledgeSkillEnabled;
    snapshot.browsers = snapshot.browsers.map((s) => browser.decorate(owner, s));
    // A configured worker that does not answer is offline, not ready.
    snapshot.connections = snapshot.connections.map((connection) =>
      connection.id === "browser" && connection.status === "connected" && !reachable
        ? { ...connection, status: "unavailable" }
        : connection,
    );
    return c.json(snapshot);
  });
  app.get("/api/knowledge", async (c) => c.json(await agent.knowledge.snapshot(c.get("owner"))));
  app.put("/api/knowledge/skill", async (c) => {
    const { enabled } = z.object({ enabled: z.boolean() }).parse(await c.req.json());
    return c.json(await agent.knowledge.setSkillEnabled(c.get("owner"), enabled));
  });
  app.post("/api/knowledge/search", async (c) => {
    const input = knowledgeSearchSchema.parse(await c.req.json());
    return c.json(await agent.knowledge.search(input, c.req.raw.signal));
  });
  app.get("/api/prayer", async (c) => {
    const owner = c.get("owner");
    const saved = await db.get<unknown>(owner, "prayer-workspace", "default");
    if (saved) return c.json(prayerWorkspaceSchema.parse(saved));
    const initial = createDefaultPrayerWorkspace();
    await db.put(owner, "prayer-workspace", initial);
    return c.json(initial);
  });
  app.put("/api/prayer", async (c) => {
    const owner = c.get("owner");
    const input = prayerWorkspaceSchema.parse(await c.req.json());
    const saved = { ...input, updatedAt: new Date().toISOString() };
    await db.put(owner, "prayer-workspace", saved);
    return c.json(saved);
  });
  app.get("/api/vision", async (c) => {
    const owner = c.get("owner");
    const saved = await db.get<unknown>(owner, "vision-workspace", "default");
    if (saved) return c.json(visionWorkspaceSchema.parse(saved));
    const initial = createDefaultVisionWorkspace();
    await db.put(owner, "vision-workspace", initial);
    return c.json(initial);
  });
  app.put("/api/vision", async (c) => {
    const owner = c.get("owner");
    const input = visionWorkspaceSchema.parse(await c.req.json());
    const saved = { ...input, updatedAt: new Date().toISOString() };
    await db.put(owner, "vision-workspace", saved);
    return c.json(saved);
  });
  const focusLocks = new Map<string, Promise<void>>();
  const withFocusLock = async <T>(owner: string, fn: () => Promise<T>): Promise<T> => {
    const previous = focusLocks.get(owner) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current);
    focusLocks.set(owner, tail);
    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (focusLocks.get(owner) === tail) focusLocks.delete(owner);
    }
  };
  const focusOwnerKey = (owner: string) =>
    createHash("sha256").update(owner).digest("hex").slice(0, 16);

  app.get("/api/focus", async (c) => {
    const owner = c.get("owner");
    const ownerKey = focusOwnerKey(owner);
    const saved = await db.get<unknown>(owner, "focus-workspace", "default");
    if (saved) return c.json({ ...focusWorkspaceSchema.parse(saved), ownerKey });
    const initial = { ...createDefaultFocusWorkspace(), ownerKey };
    await db.put(owner, "focus-workspace", initial);
    return c.json(initial);
  });
  app.put("/api/focus", async (c) => {
    const owner = c.get("owner");
    const ownerKey = focusOwnerKey(owner);
    const input = focusWorkspaceSchema.parse(await c.req.json());
    const saved = await withFocusLock(owner, async () => {
      const existingRaw = await db.get<unknown>(owner, "focus-workspace", "default");
      const existing = existingRaw ? focusWorkspaceSchema.parse(existingRaw) : null;
      const merged = { ...mergeFocusWorkspaces(existing, input), ownerKey };
      await db.put(owner, "focus-workspace", merged);
      return merged;
    });
    return c.json(saved);
  });
  app.get("/api/connectors/catalog", async (c) => {
    const parsed = composioCatalogQuerySchema.safeParse({
      search: c.req.query("search"),
      category: c.req.query("category"),
      cursor: c.req.query("cursor"),
      limit: c.req.query("limit"),
      sort_by: c.req.query("sort_by"),
    });
    if (!parsed.success)
      throw new AppError("Les paramètres de recherche du catalogue sont invalides.", 422);
    const { sort_by: sortBy, ...query } = parsed.data;
    return c.json(await composioCatalog.list({ ...query, sortBy }));
  });
  app.get("/api/composio/connections", async (c) =>
    c.json(await composio.snapshot(c.get("owner"))),
  );
  app.post("/api/composio/connect", async (c) => {
    const body = z.object({ toolkit: z.string().trim().min(1).max(80) }).parse(await c.req.json());
    return c.json(await composio.connect(c.get("owner"), body.toolkit));
  });
  app.patch("/api/composio/connections/:id", async (c) => {
    const id = z.string().trim().min(1).max(240).parse(c.req.param("id"));
    const body = z.object({ enabled: z.boolean() }).parse(await c.req.json());
    return c.json(await composio.setEnabled(c.get("owner"), id, body.enabled));
  });
  app.delete("/api/composio/connections/:id", async (c) => {
    const id = z.string().trim().min(1).max(240).parse(c.req.param("id"));
    return c.json(await composio.disconnect(c.get("owner"), id));
  });
  const modelPreference = async (owner: string) =>
    db.get<{ id: string; model: string; updatedAt: string }>(owner, "model-settings", "default");
  const modelProviderResponse = async (owner: string) => {
    const preference = await modelPreference(owner);
    const selectedModel = preference?.model ?? config.model;
    return {
      ...modelProviderSnapshot(selectedModel, config.agentBackend, process.env),
      selection: preference
        ? { model: preference.model, source: "account" as const, updatedAt: preference.updatedAt }
        : config.model
          ? { model: config.model, source: "server" as const, updatedAt: null }
          : null,
      backend: config.agentBackend,
      googleFreeModels: GOOGLE_FREE_MODELS,
      googleFreeModelsCheckedAt: GOOGLE_FREE_MODELS_CHECKED_AT,
      googleFreeModelsPricingUrl: GOOGLE_FREE_MODELS_PRICING_URL,
    };
  };
  app.get("/api/model-providers", async (c) => c.json(await modelProviderResponse(c.get("owner"))));
  app.put("/api/model-providers", async (c) => {
    const { model } = z.object({ model: modelIdSchema }).parse(await c.req.json());
    const parsed = parseModelSpec(model);
    if (!parsed || !selectableModelProviders.has(parsed.provider))
      throw new AppError("Choose one of the supported Alineo model providers.", 422);
    if (config.agentBackend !== "model")
      throw new AppError(
        "Model selection is available when AGENT_BACKEND=model is enabled on the server.",
        409,
      );
    if (!modelProviderConfigured(model, process.env))
      throw new AppError(
        `Add ${modelProviderKeyEnv(parsed.provider)} to the server environment first. API keys are never stored in Alineo account preferences.`,
        409,
      );
    await db.put(c.get("owner"), "model-settings", {
      id: "default",
      model: `${parsed.provider}/${parsed.model}`,
      updatedAt: new Date().toISOString(),
    });
    return c.json(await modelProviderResponse(c.get("owner")));
  });
  app.delete("/api/model-providers", async (c) => {
    await db.remove(c.get("owner"), "model-settings", "default");
    return c.json(await modelProviderResponse(c.get("owner")));
  });
  app.route("/api/agent", agentRoutes(agent));
  app.route("/api/computer", computerRoutes(computer, files));
  app.get("/api/calendars", async (c) => c.json(await workspace.calendars(c.get("owner"))));
  app.get("/api/calendar/events", async (c) => {
    const query = z
      .object({
        calendarId: z.string().min(1).max(1024).optional(),
        timeMin: z.iso.datetime({ offset: true }).optional(),
        timeMax: z.iso.datetime({ offset: true }).optional(),
      })
      .parse(c.req.query());
    if (query.timeMin && query.timeMax) calendarRangeSchema.parse(query);
    return c.json(await workspace.events(c.get("owner"), query));
  });
  app.get("/api/mail/threads/:id", async (c) =>
    c.json(await workspace.thread(c.get("owner"), c.req.param("id"))),
  );
  app.post("/api/actions", async (c) => {
    const input = proposalSchema.parse(await c.req.json());
    if (input.kind === "email.send")
      for (const id of input.data.attachmentIds) await files.get(c.get("owner"), id);
    return c.json(await actions.propose(c.get("owner"), input), 201);
  });
  app.post("/api/actions/:id/decide", async (c) => {
    const body = z
      .object({ hash: z.string(), decision: z.enum(["approve", "deny"]) })
      .parse(await c.req.json());
    return c.json(
      await actions.decide(c.get("owner"), c.req.param("id"), body.hash, body.decision),
    );
  });
  app.get("/api/drafts", async (c) => c.json(await db.list(c.get("owner"), "drafts")));
  app.post("/api/drafts", async (c) => {
    const body = emailDraftSchema
      .extend({ id: z.string().uuid().optional() })
      .parse(await c.req.json());
    const existing = body.id
      ? await db.get<{ createdAt: string }>(c.get("owner"), "drafts", body.id)
      : null;
    if (body.id && !existing) throw new AppError("Draft not found", 404);
    return c.json(
      await db.put(c.get("owner"), "drafts", {
        ...body,
        id: body.id ?? randomUUID(),
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      }),
      201,
    );
  });
  app.post("/api/threads", async (c) => {
    if (!intelligence)
      throw new AppError("Rich Threads are not configured for this local workspace", 503);
    const { threadId } = z.object({ threadId: z.string().uuid() }).parse(await c.req.json());
    try {
      const result = await intelligence.getOrCreateThread({
        threadId,
        userId: c.get("owner"),
        agentId: "default",
        name: "Nouvelle conversation",
      });
      return c.json({ threadId: result.thread.id, existing: true }, result.created ? 201 : 200);
    } catch {
      throw new AppError(
        "Conversation could not be created. Check the Rich Threads connection and try again.",
        502,
      );
    }
  });
  app.get("/api/main-thread", async (c) => {
    if (!intelligence)
      throw new AppError("Rich Threads are not configured for this local workspace", 503);
    const owner = c.get("owner");
    await db.insertIfAbsent(owner, "conversation-settings", {
      id: "main",
      threadId: randomUUID(),
      existing: false,
    });
    const main = await db.get<{ threadId: string }>(owner, "conversation-settings", "main");
    if (!main) throw new AppError("Main conversation could not be loaded", 503);
    try {
      await intelligence.getOrCreateThread({
        threadId: main.threadId,
        userId: owner,
        agentId: "default",
      });
    } catch {
      throw new AppError(
        "Main conversation is unavailable. Check the Rich Threads connection and try again.",
        502,
      );
    }
    return c.json({ threadId: main.threadId, existing: true });
  });
  app.get("/api/conversation", async (c) =>
    c.json((await db.get(c.get("owner"), "conversations", "default")) ?? { messages: [] }),
  );
  app.put("/api/conversation", async (c) => {
    const body = await c.req.json();
    const messages = z.array(z.unknown()).max(1000).parse(body.messages);
    for (const message of messages) MessageSchema.parse(message);
    await db.put(c.get("owner"), "conversations", { id: "default", messages });
    return c.json({ ok: true });
  });
  app.get("/api/conversations", async (c) => {
    const records = await db.list<{
      id: string;
      title?: string;
      createdAt?: string;
      updatedAt?: string;
    }>(c.get("owner"), "conversations");
    return c.json({
      threads: records
        .filter(
          (record) => record.id !== "default" && localConversationId.safeParse(record.id).success,
        )
        .slice(0, 100)
        .map((record) => ({
          id: record.id,
          title: record.title ?? "Conversation sans titre",
          updatedAt: record.updatedAt ?? record.createdAt ?? "",
        })),
    });
  });
  app.get("/api/conversations/:id", async (c) => {
    const id = localConversationId.parse(c.req.param("id"));
    const conversation = await db.get<{ messages?: unknown[]; title?: string }>(
      c.get("owner"),
      "conversations",
      id,
    );
    return c.json({ id, messages: conversation?.messages ?? [], title: conversation?.title });
  });
  app.put("/api/conversations/:id", async (c) => {
    const id = localConversationId.parse(c.req.param("id"));
    const body = await c.req.json();
    const messages = z.array(z.unknown()).max(1000).parse(body.messages);
    for (const message of messages) MessageSchema.parse(message);
    const owner = c.get("owner");
    const existing = await db.get<{
      title?: string;
      createdAt?: string;
      messages?: unknown[];
    }>(owner, "conversations", id);
    const now = new Date().toISOString();
    const conversation = await db.put(owner, "conversations", {
      id,
      messages,
      title:
        existing?.title && existing.title !== "Nouvelle conversation"
          ? existing.title
          : localConversationTitle(messages),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
    return c.json({ ok: true, id: conversation.id, title: conversation.title });
  });
  app.post("/api/files", async (c) => {
    const data = await c.req.parseBody();
    const file = data.file;
    if (!(file instanceof File)) throw new AppError("Choose a PDF file");
    return c.json(
      await files.import(
        c.get("owner"),
        file.name,
        new Uint8Array(await file.arrayBuffer()),
        "Uploaded by you",
      ),
      201,
    );
  });
  app.get("/api/files/:id/content", async (c) => {
    const file = await files.get(c.get("owner"), c.req.param("id"));
    c.header("Content-Type", "application/pdf");
    c.header("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    return c.body(await files.bytes(c.get("owner"), file.id));
  });
  app.post("/api/files/:id/fill", async (c) => {
    const body = z
      .object({ fields: z.record(z.string(), z.union([z.string(), z.boolean()])) })
      .parse(await c.req.json());
    return c.json(await files.fill(c.get("owner"), c.req.param("id"), body.fields), 201);
  });
  app.post("/api/mail/import-attachment", async (c) => {
    const body = z.object({ reference: z.string() }).parse(await c.req.json());
    return c.json(await workspace.importAttachment(c.get("owner"), body.reference), 201);
  });
  app.post("/api/google/connect", async (c) => {
    const body = z.object({ capability: z.enum(["read", "write"]) }).parse(await c.req.json());
    if (config.mode === "sample") {
      await db.put(c.get("owner"), "settings", {
        id: "google",
        enabled: true,
        connectionId: randomUUID(),
      });
      return c.json({ url: null, connected: true });
    }
    return c.json(await google.connect(c.get("owner"), body.capability === "write"));
  });
  app.post("/api/google/disconnect", async (c) => {
    if (config.mode === "sample")
      await db.put(c.get("owner"), "settings", { id: "google", enabled: false });
    else await google.disconnect(c.get("owner"));
    return c.json({ ok: true });
  });
  app.post("/api/browsers", async (c) => {
    const body = z.object({ url: z.url().max(4096) }).parse(await c.req.json());
    return c.json(await browser.create(c.get("owner"), body.url), 201);
  });
  app.get("/api/browsers/:id", async (c) => {
    const owner = c.get("owner");
    return c.json(browser.decorate(owner, await browser.get(owner, c.req.param("id"))));
  });
  app.post("/api/browsers/:id/navigate", async (c) => {
    const body = z.object({ url: z.url().max(4096) }).parse(await c.req.json());
    return c.json(await browser.navigate(c.get("owner"), c.req.param("id"), body.url));
  });
  app.post("/api/browsers/:id/close", async (c) =>
    c.json(await browser.close(c.get("owner"), c.req.param("id"))),
  );
  app.get("/api/browsers/:id/read", async (c) =>
    c.json(await browser.read(c.get("owner"), c.req.param("id"))),
  );
  app.post("/api/browsers/:id/reopen", async (c) => {
    const raw = await c.req.text();
    const body = z.object({ url: z.url().max(4096).optional() }).parse(raw ? JSON.parse(raw) : {});
    return c.json(await browser.reopen(c.get("owner"), c.req.param("id"), body.url));
  });
  app.post("/api/browsers/:id/import-downloads", async (c) =>
    c.json(await browser.imports(c.get("owner"), c.req.param("id"))),
  );
  app.get("/api/browsers/:id/preview", async (c) => {
    const response = await browser.preview(c.get("owner"), c.req.param("id"));
    c.header("Content-Type", "image/png");
    return c.body(await response.arrayBuffer());
  });
  app.get("/api/browsers/:id/console", async (c) => {
    await browser.get(c.get("owner"), c.req.param("id"));
    c.header(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
    );
    return c.html(browser.console(c.get("owner"), c.req.param("id")));
  });
  app.post("/api/browsers/:id/console", async (c) => {
    await browser.input(c.get("owner"), c.req.param("id"), await c.req.json());
    return c.json({ ok: true });
  });
  app.all("/api/copilotkit/*", async (c) => {
    if (!agentConfigured(config))
      throw new AppError(
        "Configure a model and provider API key, or a valid AG-UI endpoint, to start chat",
        503,
      );
    const response = await runtime.fetch(c.req.raw);
    // Runtime 1.70 emits SSE strings; a WHATWG Response body requires byte chunks.
    const encoder = new TextEncoder();
    const body = response.body?.pipeThrough(
      new TransformStream({
        transform(chunk, controller) {
          controller.enqueue(typeof chunk === "string" ? encoder.encode(chunk) : chunk);
        },
      }),
    );
    return new Response(body, { status: response.status, headers: response.headers });
  });
  app.get("/", (c) =>
    c.json({ name: "Alineo", app: "http://localhost:8081", health: "/api/health" }),
  );
  return { app, auth, files, actions, workspace, agent, computer, composio };
}
