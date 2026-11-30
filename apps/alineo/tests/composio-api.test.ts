import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../apps/server/src/app.ts";
import {
  type ComposioClientFactory,
  ComposioService,
  composioUserId,
} from "../apps/server/src/composio.ts";
import type { Config } from "../apps/server/src/config.ts";
import { createStore, type Store } from "../apps/server/src/db.ts";

let db: Store;
let server: Awaited<ReturnType<typeof createApp>>;
let directory: string;
let token: string;
const owner = "local-user";
const accountOwners = new Map<string, string>();
const authToolkit = new Map([
  ["ac_github", "github"],
  ["ac_notion", "notion"],
]);
const linkCalls: Array<{ userId: string; authConfigId: string }> = [];
const authorizeCalls: Array<{ userId: string; toolkitSlug: string }> = [];
const catalogCalls: unknown[] = [];
const catalogApiCalls: Array<{ url: URL; apiKey: string | null }> = [];
const composioCatalogFetch: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const apiKey = new Headers(init?.headers).get("x-api-key");
  catalogApiCalls.push({ url, apiKey });
  assert.equal(apiKey, "synthetic-composio-key-not-a-real-credential");
  const secondPage = url.searchParams.has("cursor");
  const items = secondPage
    ? [{ slug: "notion", name: "Notion", meta: { description: "Knowledge spaces" } }]
    : [
        {
          slug: "github",
          name: "GitHub",
          auth_schemes: ["OAUTH2"],
          composio_managed_auth_schemes: ["OAUTH2"],
          no_auth: false,
          meta: {
            description: "Repositories and code hosting.",
            logo: "https://assets.composio.dev/logos/github.png",
            app_url: "https://github.com",
            categories: [{ id: "developer-tools", name: "Developer tools" }],
          },
        },
      ];
  return new Response(
    JSON.stringify({
      items,
      next_cursor: secondPage ? null : "catalog-cursor-page-2",
      total_items: 2,
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
};
const toolkitFixtures = [
  {
    name: "GitHub",
    slug: "github",
    isLocalToolkit: false,
    authSchemes: ["OAUTH2"],
    composioManagedAuthSchemes: ["OAUTH2"],
    noAuth: false,
    meta: {
      description: "Repositories and code hosting.",
      categories: [{ slug: "developer-tools", name: "Developer tools" }],
    },
  },
  {
    name: "Notion",
    slug: "notion",
    isLocalToolkit: false,
    authSchemes: ["OAUTH2"],
    composioManagedAuthSchemes: ["OAUTH2"],
    noAuth: false,
    meta: {
      description: "Notes and knowledge spaces.",
      categories: [{ slug: "productivity", name: "Productivity" }],
    },
  },
  {
    name: "Linear",
    slug: "linear",
    isLocalToolkit: false,
    authSchemes: ["OAUTH2"],
    composioManagedAuthSchemes: [],
    noAuth: false,
    meta: {
      description: "Issue tracking.",
      categories: [{ slug: "project-management", name: "Project management" }],
    },
  },
  {
    name: "Google Drive",
    slug: "googledrive",
    isLocalToolkit: false,
    authSchemes: ["OAUTH2"],
    composioManagedAuthSchemes: [],
    noAuth: false,
    meta: {
      description: "Cloud file storage.",
      categories: [{ slug: "storage", name: "Storage" }],
    },
  },
  {
    name: "Slack",
    slug: "slack",
    isLocalToolkit: false,
    authSchemes: ["OAUTH2"],
    composioManagedAuthSchemes: ["OAUTH2"],
    noAuth: false,
    meta: {
      description: "Team messaging.",
      categories: [{ slug: "communication", name: "Communication" }],
    },
  },
  {
    name: "Public Weather",
    slug: "public_weather",
    isLocalToolkit: false,
    authSchemes: [],
    composioManagedAuthSchemes: [],
    noAuth: true,
    meta: {
      description: "Public weather data.",
      categories: [{ slug: "weather", name: "Weather" }],
    },
  },
];
const headers = () => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

const account = {
  id: "notion-account",
  authConfig: { id: "ac_notion", isComposioManaged: true, isDisabled: false },
  toolkit: { slug: "notion" },
  status: "ACTIVE",
  isDisabled: false,
  createdAt: "2026-11-23T10:00:00.000Z",
  params: { access_token: "must-never-leave-the-server" },
  data: { refresh_token: "also-private" },
};

const fakeComposio = {
  toolkits: {
    get: async (params: unknown) => {
      catalogCalls.push(params);
      return toolkitFixtures;
    },
    authorize: async (userId: string, toolkitSlug: string) => {
      authorizeCalls.push({ userId, toolkitSlug });
      return {
        id: "managed-connection-request",
        redirectUrl: "https://connect.composio.dev/managed",
      };
    },
  },
  connectedAccounts: {
    list: async ({
      userIds = [],
      toolkitSlugs = [],
    }: {
      userIds?: string[];
      toolkitSlugs?: string[];
    }) => ({
      items:
        userIds?.[0] === accountOwners.get(account.id) &&
        (!toolkitSlugs?.length || toolkitSlugs.includes("notion"))
          ? [account]
          : [],
      totalPages: 1,
    }),
    link: async (userId: string, authConfigId: string) => {
      linkCalls.push({ userId, authConfigId });
      return { id: "connection-request", redirectUrl: "https://connect.composio.dev/fixture" };
    },
    enable: async (id: string) => {
      if (id === account.id) account.isDisabled = false;
      return { success: true };
    },
    disable: async (id: string) => {
      if (id === account.id) account.isDisabled = true;
      return { success: true };
    },
    delete: async (id: string) => {
      accountOwners.delete(id);
      return { success: true };
    },
  },
  authConfigs: {
    get: async (id: string) => ({ id, toolkit: { slug: authToolkit.get(id) ?? "unknown" } }),
  },
};

before(async () => {
  directory = await mkdtemp(join(tmpdir(), "alineo-composio-api-"));
  db = await createStore({ dataDir: join(directory, "db") });
  const config: Config = {
    mode: "sample",
    port: 8787,
    host: "127.0.0.1",
    publicUrl: "http://localhost:8787",
    dataDir: directory,
    agentBackend: "sample",
    googleRedirectUri: "http://localhost:8787/api/google/callback",
    allowedOrigins: ["http://localhost:8081"],
    composioApiKey: "synthetic-composio-key-not-a-real-credential",
    composioAuthConfigs: {
      github: "ac_github",
      notion: "ac_notion",
      linear: "ac_github",
    },
  };
  accountOwners.set(account.id, composioUserId(owner));
  server = await createApp(db, config, {
    composioFactory: (() => fakeComposio) as unknown as ComposioClientFactory,
    composioCatalogFetch,
  });
  const session = await server.app.request("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(session.status, 200);
  token = (await session.json()).token;
});

after(async () => {
  await server?.agent?.stop();
  await db?.close();
  if (directory) await rm(directory, { recursive: true, force: true });
});

test("Composio connector status requires authentication and exposes no credential fields", async () => {
  assert.equal((await server.app.request("/api/composio/connections")).status, 401);
  const response = await server.app.request("/api/composio/connections", { headers: headers() });
  assert.equal(response.status, 200, await response.clone().text());
  const body = await response.json();
  assert.equal(body.enabled, true);
  assert.equal(body.catalogMode, "live");
  assert.equal(body.totalToolkits, toolkitFixtures.length);
  assert.deepEqual(catalogCalls[0], {
    limit: 1000,
    managedBy: "all",
    sortBy: "alphabetically",
  });
  const notion = body.toolkits.find((item: { slug: string }) => item.slug === "notion");
  assert.equal(notion.authConfigured, true);
  assert.equal(notion.canConnect, true);
  assert.equal(notion.connections[0]?.id, account.id);
  assert.equal(notion.connections[0]?.status, "ACTIVE");
  const slack = body.toolkits.find((item: { slug: string }) => item.slug === "slack");
  assert.equal(slack.featured, true);
  assert.equal(slack.canConnect, true);
  assert.equal(slack.authConfigured, false);
  const publicWeather = body.toolkits.find(
    (item: { slug: string }) => item.slug === "public_weather",
  );
  assert.equal(publicWeather.noAuth, true);
  assert.equal(publicWeather.canConnect, false);
  assert.equal(JSON.stringify(body).includes("must-never-leave-the-server"), false);
  assert.equal(JSON.stringify(body).includes("also-private"), false);
});

test("dynamic Composio catalog route is authenticated, filtered, normalized and cursor-paginated", async () => {
  const previousCalls = catalogApiCalls.length;
  assert.equal((await server.app.request("/api/connectors/catalog?limit=1")).status, 401);
  assert.equal(catalogApiCalls.length, previousCalls);

  const first = await server.app.request(
    "/api/connectors/catalog?search=GitHub&category=developer-tools&limit=1&sort_by=usage",
    { headers: headers() },
  );
  assert.equal(first.status, 200, await first.clone().text());
  const firstPage = await first.json();
  assert.equal(firstPage.configured, true);
  assert.deepEqual(firstPage.items[0], {
    slug: "github",
    name: "GitHub",
    description: "Repositories and code hosting.",
    logoUrl: "https://assets.composio.dev/logos/github.png",
    appUrl: "https://github.com/",
    categories: [{ id: "developer-tools", name: "Developer tools" }],
    authSchemes: ["OAUTH2"],
    noAuth: false,
    managedAuth: true,
  });
  assert.equal(firstPage.nextCursor, "catalog-cursor-page-2");
  assert.equal(firstPage.totalItems, 2);
  assert.equal(JSON.stringify(firstPage).includes("synthetic-composio-key"), false);

  const second = await server.app.request(
    `/api/connectors/catalog?search=GitHub&category=developer-tools&limit=1&sort_by=usage&cursor=${encodeURIComponent(firstPage.nextCursor)}`,
    { headers: headers() },
  );
  assert.equal(second.status, 200, await second.clone().text());
  const secondPage = await second.json();
  assert.equal(secondPage.items[0]?.slug, "notion");
  assert.equal(secondPage.nextCursor, null);
  assert.equal(catalogApiCalls.length - previousCalls, 2);
  assert.equal(catalogApiCalls[previousCalls]?.url.searchParams.get("search"), "GitHub");
  assert.equal(catalogApiCalls[previousCalls]?.url.searchParams.get("category"), "developer-tools");
  assert.equal(catalogApiCalls[previousCalls]?.url.searchParams.get("limit"), "1");
  assert.equal(catalogApiCalls[previousCalls]?.url.searchParams.get("sort_by"), "usage");
  assert.equal(
    catalogApiCalls[previousCalls + 1]?.url.searchParams.get("cursor"),
    "catalog-cursor-page-2",
  );
  assert.ok(
    catalogApiCalls
      .slice(previousCalls)
      .every(
        (call) =>
          call.url.origin === "https://backend.composio.dev" &&
          call.url.pathname === "/api/v3.1/toolkits" &&
          call.apiKey === "synthetic-composio-key-not-a-real-credential",
      ),
  );

  const invalidLimit = await server.app.request("/api/connectors/catalog?limit=1000", {
    headers: headers(),
  });
  assert.equal(invalidLimit.status, 422);
  const invalidCursor = await server.app.request("/api/connectors/catalog?cursor=bad%0Acursor", {
    headers: headers(),
  });
  assert.equal(invalidCursor.status, 422);
  assert.equal(catalogApiCalls.length - previousCalls, 2);
});

test("Composio Connect links only matching configured toolkits to a hashed Alineo user", async () => {
  const response = await server.app.request("/api/composio/connect", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ toolkit: "github" }),
  });
  assert.equal(response.status, 200, await response.clone().text());
  assert.deepEqual(await response.json(), { url: "https://connect.composio.dev/fixture" });
  assert.deepEqual(linkCalls.at(-1), { userId: composioUserId(owner), authConfigId: "ac_github" });

  const managed = await server.app.request("/api/composio/connect", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ toolkit: "slack" }),
  });
  assert.equal(managed.status, 200, await managed.clone().text());
  assert.deepEqual(await managed.json(), { url: "https://connect.composio.dev/managed" });
  assert.deepEqual(authorizeCalls.at(-1), {
    userId: composioUserId(owner),
    toolkitSlug: "slack",
  });

  const mismatch = await server.app.request("/api/composio/connect", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ toolkit: "linear" }),
  });
  assert.equal(mismatch.status, 409);
  assert.equal(linkCalls.length, 1);

  const missing = await server.app.request("/api/composio/connect", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ toolkit: "googledrive" }),
  });
  assert.equal(missing.status, 503);

  const noAuth = await server.app.request("/api/composio/connect", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ toolkit: "public_weather" }),
  });
  assert.equal(noAuth.status, 503);
  assert.equal(authorizeCalls.length, 1);

  const unsupported = await server.app.request("/api/composio/connect", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ toolkit: "unknown-app" }),
  });
  assert.equal(unsupported.status, 422);
});

test("Composio enable and disable operations are scoped to the signed-in Alineo account", async () => {
  const disabled = await server.app.request(`/api/composio/connections/${account.id}`, {
    method: "PATCH",
    headers: headers(),
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(disabled.status, 200, await disabled.clone().text());
  assert.deepEqual(await disabled.json(), { ok: true });
  assert.equal(account.isDisabled, true);

  const forbidden = await server.composio
    .setEnabled("another-user", account.id, true)
    .catch((error) => error);
  assert.equal(forbidden.status, 404);
  assert.equal(account.isDisabled, true);
});

test("Composio disconnect checks the authenticated owner before revoking an account", async () => {
  await assert.rejects(server.composio.disconnect("another-user", account.id), /not found/);
  assert.equal(accountOwners.has(account.id), true);

  const removed = await server.app.request(`/api/composio/connections/${account.id}`, {
    method: "DELETE",
    headers: headers(),
  });
  assert.equal(removed.status, 200, await removed.clone().text());
  assert.deepEqual(await removed.json(), { ok: true });
  assert.equal(accountOwners.has(account.id), false);
});

test("Composio can report an unconfigured server without contacting the vendor", async () => {
  let clientCreated = false;
  const service = new ComposioService({}, () => {
    clientCreated = true;
    return fakeComposio as never;
  });
  const snapshot = await service.snapshot("owner");
  assert.equal(snapshot.enabled, false);
  assert.equal(snapshot.catalogMode, "unconfigured");
  assert.equal(
    snapshot.toolkits.every((item) => item.connections.length === 0),
    true,
  );
  assert.equal(clientCreated, false);
  await assert.rejects(service.connect("owner", "github"), /not configured/);
});

test("Composio uses its bounded offline catalog when the dynamic catalog is unavailable", async () => {
  const service = new ComposioService({ composioApiKey: "synthetic-key" }, (() => ({
    ...fakeComposio,
    toolkits: { get: async () => Promise.reject(new Error("fixture catalog failure")) },
  })) as unknown as ComposioClientFactory);
  const snapshot = await service.snapshot("fallback-owner");
  assert.equal(snapshot.enabled, true);
  assert.equal(snapshot.catalogMode, "fallback");
  assert.equal(snapshot.totalToolkits, 7);
  assert.equal(
    snapshot.toolkits.some((item) => item.slug === "github"),
    true,
  );
  assert.equal(
    snapshot.toolkits.some((item) => item.slug === "slack"),
    false,
  );
});

test("Composio exposes only the owner's active read-only toolkit tools to TanStack", async () => {
  const toolOwner = "tool-owner";
  const userId = composioUserId(toolOwner);
  const activeAccount = {
    id: "tool-owner-notion",
    authConfig: { id: "ac_notion", isComposioManaged: true, isDisabled: false },
    toolkit: { slug: "notion" },
    status: "ACTIVE",
    isDisabled: false,
    createdAt: "2026-11-23T10:00:00.000Z",
  };
  const inactiveAccount = {
    ...activeAccount,
    id: "tool-owner-disabled",
    isDisabled: true,
  };
  const disabledAuthConfigAccount = {
    ...activeAccount,
    id: "tool-owner-disabled-auth-config",
    authConfig: { ...activeAccount.authConfig, isDisabled: true },
  };
  const inputParameters = {
    type: "object",
    properties: { query: { type: "string" } },
    required: ["query"],
  };
  const rawTools = [
    {
      slug: "NOTION_SEARCH",
      name: "Search pages",
      description: "Find pages using a query.",
      toolkit: { slug: "notion", name: "Notion" },
      inputParameters,
      tags: ["readOnlyHint"],
    },
    {
      slug: "NOTION_CREATE_PAGE",
      name: "Create page",
      toolkit: { slug: "notion", name: "Notion" },
      inputParameters,
      tags: ["createHint"],
    },
    {
      slug: "NOTION_MIXED_ACTION",
      name: "Update page",
      toolkit: { slug: "notion", name: "Notion" },
      inputParameters,
      tags: ["readOnlyHint", "updateHint"],
    },
    {
      slug: "NOTION_OPEN_WORLD",
      name: "External search",
      toolkit: { slug: "notion", name: "Notion" },
      inputParameters,
      tags: ["readOnlyHint", "openWorldHint"],
    },
    {
      slug: "GITHUB_READ_REPO",
      name: "Read repository",
      toolkit: { slug: "github", name: "GitHub" },
      inputParameters,
      tags: ["readOnlyHint"],
    },
    {
      slug: "COMPOSIO_META_SEARCH",
      name: "Search for tools",
      inputParameters,
      tags: ["readOnlyHint"],
    },
  ];
  const sessionCalls: Array<{ userId: string; config: Record<string, unknown> }> = [];
  const executeCalls: Array<{ slug: string; arguments: Record<string, unknown> }> = [];
  let deleted = 0;
  let accountQueryUserId = "";
  const client = {
    toolkits: fakeComposio.toolkits,
    connectedAccounts: {
      list: async (params: { userIds?: string[] }) => {
        accountQueryUserId = params.userIds?.[0] ?? "";
        return {
          items:
            accountQueryUserId === userId
              ? [activeAccount, inactiveAccount, disabledAuthConfigAccount]
              : [],
          totalPages: 1,
        };
      },
    },
    sessions: {
      create: async (sessionUserId: string, config: Record<string, unknown>) => {
        sessionCalls.push({ userId: sessionUserId, config });
        return {
          sessionId: "fixture-session",
          execute: async (slug: string, args: Record<string, unknown>) => {
            executeCalls.push({ slug, arguments: args });
            return {
              data: { title: "Roadmap", access_token: "never expose this" },
              error: null,
              logId: "fixture-log",
              resultType: "completed" as const,
            };
          },
          delete: async () => {
            deleted++;
            return { sessionId: "fixture-session", deleted: true };
          },
        };
      },
    },
    tools: {
      getRawToolRouterSessionTools: async () => rawTools,
    },
  };
  const service = new ComposioService(
    {
      composioApiKey: "synthetic-key",
      composioAuthConfigs: { notion: "ac_notion", github: "ac_github" },
    },
    (() => client) as unknown as ComposioClientFactory,
  );

  const prepared = await service.prepareAgentTools(toolOwner);
  assert.equal(accountQueryUserId, userId);
  assert.equal(sessionCalls.length, 1);
  assert.equal(sessionCalls[0]?.userId, userId);
  assert.deepEqual(sessionCalls[0]?.config.toolkits, ["notion"]);
  assert.deepEqual(sessionCalls[0]?.config.connectedAccounts, { notion: [activeAccount.id] });
  assert.deepEqual(sessionCalls[0]?.config.tags, ["readOnlyHint"]);
  assert.equal(sessionCalls[0]?.config.manageConnections, false);
  assert.deepEqual(
    prepared.tools.map((tool) => tool.name),
    ["composio_notion_search"],
  );

  const result = await prepared.tools[0]?.execute({ query: "roadmap" });
  assert.deepEqual(executeCalls, [{ slug: "NOTION_SEARCH", arguments: { query: "roadmap" } }]);
  assert.deepEqual(result, { resultType: "completed", data: { title: "Roadmap" } });
  assert.equal(JSON.stringify(result).includes("never expose this"), false);

  await prepared.dispose();
  await prepared.dispose();
  assert.equal(deleted, 1);

  const otherOwner = await service.prepareAgentTools("another-owner");
  assert.equal(otherOwner.tools.length, 0);
  assert.equal(sessionCalls.length, 1);
});
