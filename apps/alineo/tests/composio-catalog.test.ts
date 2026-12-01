import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type ComposioCatalogQuery,
  ComposioCatalogService,
  normalizeComposioCatalogResponse,
  normalizeComposioToolkit,
} from "../apps/server/src/composio-catalog.ts";
import { AppError } from "../apps/server/src/errors.ts";

const query: ComposioCatalogQuery = { limit: 20, sortBy: "alphabetically" };
const page = (items: unknown[], nextCursor: string | null = null, totalItems = items.length) =>
  new Response(JSON.stringify({ items, next_cursor: nextCursor, total_items: totalItems }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const githubToolkit = {
  slug: "GitHub",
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
};

test("Composio catalog normalization keeps known toolkit metadata and safe logo URLs", () => {
  assert.deepEqual(normalizeComposioToolkit(githubToolkit), {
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
});

test("missing optional Composio metadata becomes null rather than fabricated values", () => {
  assert.deepEqual(normalizeComposioToolkit({ slug: "notion", name: "Notion" }), {
    slug: "notion",
    name: "Notion",
    description: null,
    logoUrl: null,
    appUrl: null,
    categories: null,
    authSchemes: null,
    noAuth: null,
    managedAuth: null,
  });
  assert.equal(
    normalizeComposioToolkit({
      slug: "public_weather",
      name: "Public Weather",
      auth_schemes: [],
      composio_managed_auth_schemes: [],
      no_auth: true,
      meta: { categories: [{ slug: "weather", name: "Weather" }] },
    }).managedAuth,
    false,
  );
});

test("untrusted, non-HTTPS, credentialed, and non-Composio logo URLs are discarded", () => {
  for (const logo of [
    "http://assets.composio.dev/logos/github.png",
    "https://evil.example/logos/github.png",
    "https://assets.composio.dev.evil.example/logos/github.png",
    "https://user:password@assets.composio.dev/logos/github.png",
    "https://assets.composio.dev:444/logos/github.png",
    "data:image/png;base64,AAAA",
  ]) {
    assert.equal(
      normalizeComposioToolkit({
        slug: "github",
        name: "GitHub",
        meta: { logo },
      }).logoUrl,
      null,
    );
  }
});

test("malformed toolkit entries and page envelopes fail without exposing vendor content", () => {
  assert.throws(
    () => normalizeComposioToolkit({ slug: "not a slug", name: "Bad", access_token: "secret" }),
    (error: unknown) =>
      error instanceof AppError && error.status === 502 && !error.message.includes("secret"),
  );
  assert.throws(
    () => normalizeComposioCatalogResponse({ message: "vendor secret response" }),
    (error: unknown) =>
      error instanceof AppError && error.status === 502 && !error.message.includes("vendor"),
  );
  assert.deepEqual(normalizeComposioCatalogResponse([githubToolkit]).nextCursor, null);
  for (const cursor of ["invalid\ncursor", "x".repeat(2049), 42]) {
    assert.throws(
      () => normalizeComposioCatalogResponse({ items: [], next_cursor: cursor }),
      (error: unknown) => error instanceof AppError && error.status === 502,
    );
  }
});

test("catalog forwards filters and opaque cursors to the fixed Composio endpoint", async () => {
  const requests: Array<{ url: URL; headers: Headers; redirect: RequestRedirect | undefined }> = [];
  const responses = [
    page([githubToolkit], "next-cursor-2", 2),
    page([{ slug: "notion", name: "Notion" }], null, 2),
  ];
  const service = new ComposioCatalogService(
    { composioApiKey: "synthetic-catalog-key" },
    async (input, init) => {
      requests.push({
        url: new URL(input instanceof Request ? input.url : String(input)),
        headers: new Headers(init?.headers),
        redirect: init?.redirect,
      });
      const response = responses.shift();
      assert.ok(response);
      return response;
    },
  );
  const first = await service.list({
    search: "GitHub",
    category: "developer-tools",
    limit: 2,
    sortBy: "usage",
  });
  assert.equal(first.configured, true);
  assert.equal(first.items[0]?.slug, "github");
  assert.equal(first.nextCursor, "next-cursor-2");
  assert.equal(first.totalItems, 2);

  const second = await service.list({
    search: "GitHub",
    category: "developer-tools",
    cursor: first.nextCursor ?? undefined,
    limit: 2,
    sortBy: "usage",
  });
  assert.equal(second.items[0]?.slug, "notion");
  assert.equal(second.nextCursor, null);
  assert.equal(requests.length, 2);
  assert.equal(requests[0]?.url.origin, "https://backend.composio.dev");
  assert.equal(requests[0]?.url.pathname, "/api/v3.1/toolkits");
  assert.equal(requests[0]?.url.searchParams.get("managed_by"), "all");
  assert.equal(requests[0]?.url.searchParams.get("search"), "GitHub");
  assert.equal(requests[0]?.url.searchParams.get("category"), "developer-tools");
  assert.equal(requests[0]?.url.searchParams.get("sort_by"), "usage");
  assert.equal(requests[0]?.url.searchParams.get("limit"), "2");
  assert.equal(requests[0]?.url.searchParams.has("cursor"), false);
  assert.equal(requests[1]?.url.searchParams.get("cursor"), "next-cursor-2");
  assert.equal(requests[0]?.headers.get("x-api-key"), "synthetic-catalog-key");
  assert.equal(requests[0]?.redirect, "error");
});

test("unconfigured Composio returns an explicit empty state and makes no request", async () => {
  let calls = 0;
  const service = new ComposioCatalogService({}, async () => {
    calls += 1;
    return page([githubToolkit]);
  });
  assert.deepEqual(await service.list(query), {
    configured: false,
    items: [],
    nextCursor: null,
    totalItems: null,
  });
  assert.equal(calls, 0);
});

test("catalog cache coalesces requests, avoids mutable shared results, and expires", async () => {
  let now = 10;
  let calls = 0;
  const service = new ComposioCatalogService(
    { composioApiKey: "synthetic-catalog-key" },
    async () => {
      calls += 1;
      return page([githubToolkit]);
    },
    { cacheTtlMs: 50, now: () => now },
  );
  const first = await service.list(query);
  const firstCategory = first.items[0]?.categories?.[0];
  assert.ok(firstCategory);
  firstCategory.name = "mutated by caller";
  const cached = await service.list(query);
  assert.equal(calls, 1);
  assert.equal(cached.items[0]?.categories?.[0]?.name, "Developer tools");
  now = 61;
  await service.list(query);
  assert.equal(calls, 2);
});

test("same-query concurrent catalogue reads share one upstream request", async () => {
  let calls = 0;
  let release: (() => void) | undefined;
  let markStarted: (() => void) | undefined;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const service = new ComposioCatalogService(
    { composioApiKey: "synthetic-catalog-key" },
    async () => {
      calls += 1;
      markStarted?.();
      await gate;
      return page([githubToolkit]);
    },
  );
  const first = service.list(query);
  await started;
  const second = service.list(query);
  release?.();
  await Promise.all([first, second]);
  assert.equal(calls, 1);
});

test("upstream 4xx and 5xx errors are mapped safely without echoing vendor bodies", async () => {
  for (const [status, expected] of [
    [401, 502],
    [429, 503],
    [503, 503],
  ] as const) {
    const service = new ComposioCatalogService(
      { composioApiKey: "synthetic-catalog-key" },
      async () => new Response('{"message":"sensitive vendor response"}', { status }),
    );
    await assert.rejects(
      service.list(query),
      (error: unknown) =>
        error instanceof AppError &&
        error.status === expected &&
        !error.message.includes("sensitive vendor response"),
    );
  }
});

test("malformed upstream JSON is rejected as a safe gateway error", async () => {
  const service = new ComposioCatalogService(
    { composioApiKey: "synthetic-catalog-key" },
    async () => new Response("not-json", { status: 200 }),
  );
  await assert.rejects(
    service.list(query),
    (error: unknown) => error instanceof AppError && error.status === 502,
  );
});
