import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { type TestContext, test } from "node:test";
import { EventType, type RunAgentInput } from "@ag-ui/core";
import { buildGenerativeUIEnvelope } from "@copilotkit/core/generative-ui";
import { lastValueFrom, toArray } from "rxjs";
import { createApp } from "../apps/server/src/app.ts";
import { ConversationAgent } from "../apps/server/src/engine/conversation.ts";
import { browserFixture } from "./helpers/browser.ts";
import { modelFixture } from "./helpers/model.ts";

const clientTools = [
  {
    name: "render_ui",
    description: "Render a component from the supplied A2UI catalog.",
    parameters: { type: "object", properties: {}, additionalProperties: true },
  },
  {
    name: "open_workspace",
    description: "Open an Alineo workspace section.",
    parameters: { type: "object", properties: { section: { type: "string" } } },
  },
  {
    name: "unapproved_client_tool",
    description: "Must not be forwarded to the model.",
    parameters: { type: "object", properties: {} },
  },
] satisfies RunAgentInput["tools"];

async function runWithSearchSetting(
  enabled: boolean,
  t: TestContext,
  modelRequests: { path: string; body: string }[],
  librarySkillEnabled = true,
) {
  const fixture = await browserFixture(t, () => {
    throw new Error("Research tool registration must not contact a browser worker");
  });
  const config = {
    ...fixture.config,
    agentBackend: "model",
    model: "openai/fixture",
    webSearchEnabled: enabled,
    supabaseUrl: "https://private-project.supabase.co",
    supabaseServiceRoleKey: "fixture-service-role-key-never-a-real-credential",
    workerUrl: undefined,
    workerToken: undefined,
  } as const;
  const app = await createApp(fixture.db, config);
  t.after(() => app.agent.stop());
  if (!librarySkillEnabled) await app.agent.knowledge.setSkillEnabled("research-user", false);
  const input: RunAgentInput = {
    threadId: `research-${enabled}-${randomUUID()}`,
    runId: randomUUID(),
    messages: [{ id: randomUUID(), role: "user", content: "Show a concise source card." }],
    state: {},
    tools: clientTools,
    context: [],
    forwardedProps: {},
  };
  await new Promise<void>((resolve, reject) => {
    new ConversationAgent(config, app.agent, "research-user")
      .run(input)
      .subscribe({ error: reject, complete: resolve });
  });
  const request = modelRequests.at(-1);
  assert.ok(request, "the model fixture should receive the run");
  return JSON.parse(request.body) as { tools: { name: string }[] };
}

test("research tools follow Alineo capabilities and native render_ui survives client-tool filtering", async (t) => {
  const { requests } = await modelFixture(t, () => undefined);
  const enabled = await runWithSearchSetting(true, t, requests);
  const enabledNames = enabled.tools.map(({ name }) => name);
  for (const tool of [
    "search_books",
    "search_knowledge_base",
    "read_youtube_video",
    "search_youtube",
    "search_web",
    "search_mail",
    "read_mail_thread",
    "read_calendar",
    "render_ui",
    "open_workspace",
  ])
    assert.ok(enabledNames.includes(tool), `${tool} should be available`);
  assert.ok(!enabledNames.includes("unapproved_client_tool"));

  const disabled = await runWithSearchSetting(false, t, requests);
  const disabledNames = disabled.tools.map(({ name }) => name);
  assert.ok(disabledNames.includes("search_books"));
  assert.ok(disabledNames.includes("read_youtube_video"));
  assert.ok(disabledNames.includes("render_ui"));
  assert.ok(!disabledNames.includes("search_web"));
  assert.ok(!disabledNames.includes("search_youtube"));
  assert.ok(!disabledNames.includes("unapproved_client_tool"));

  const libraryDisabled = await runWithSearchSetting(true, t, requests, false);
  const libraryDisabledNames = libraryDisabled.tools.map(({ name }) => name);
  assert.ok(!libraryDisabledNames.includes("search_knowledge_base"));
  assert.ok(libraryDisabledNames.includes("search_web"));
});

test("Copilot runtime turns a client A2UI catalog into a rendered activity on the real chat route", async (t) => {
  const surfaceId = "research-card";
  const threadId = `a2ui-${randomUUID()}`;
  const { requests } = await modelFixture(t, (index) =>
    index === 0
      ? {
          name: "render_ui",
          arguments: {
            target: "chat",
            operations: [
              { version: "1.0", createSurface: { surfaceId } },
              {
                version: "1.0",
                updateComponents: {
                  surfaceId,
                  components: [
                    {
                      id: "root",
                      component: "ResearchCard",
                      title: "Public result",
                      summary: "A verified summary.",
                      source: "Example source",
                      url: "https://example.org/research",
                    },
                  ],
                },
              },
            ],
          },
        }
      : undefined,
  );
  const fixture = await browserFixture(t, () => {
    throw new Error("A2UI rendering must not contact a browser worker");
  });
  const config = {
    ...fixture.config,
    agentBackend: "model" as const,
    model: "openai/fixture",
    intelligenceApiKey: undefined,
    webSearchEnabled: false,
    workerUrl: undefined,
    workerToken: undefined,
  };
  const server = await createApp(fixture.db, config);
  t.after(() => server.agent.stop());
  const session = await server.app.request("/api/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(session.status, 200);
  const { token } = (await session.json()) as { token: string };
  const ui = {
    id: "alineo/chat-research@1",
    manifestComponents: {
      ResearchCard: {
        description: "A read-only public research card.",
        props: {
          type: "object",
          properties: {
            title: { type: "string" },
            summary: { type: "string" },
            source: { type: "string" },
            url: { type: "string", format: "uri" },
          },
          required: ["title", "summary"],
          additionalProperties: false,
        },
      },
    },
    functions: new Map(),
  };
  const clientGenerativeUI = {
    ui,
    manager: { getMountedTargets: () => [], describeSurfaces: () => ({}) },
    dispatcher: { listExposed: () => ({}) },
  } as unknown as Parameters<typeof buildGenerativeUIEnvelope>[0];
  const envelope = buildGenerativeUIEnvelope(clientGenerativeUI, threadId, {
    transport: "tool",
    includeCatalog: true,
    contextSent: false,
  });
  const response = await server.app.request("/api/copilotkit/agent/default/run", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      threadId,
      runId: randomUUID(),
      messages: [{ id: randomUUID(), role: "user", content: "Show a source card." }],
      state: {},
      tools: clientTools,
      context: [],
      forwardedProps: { copilotkit: { ui: envelope } },
    } satisfies RunAgentInput),
  });
  assert.equal(response.status, 200, await response.clone().text());
  const stream = await response.text();
  const events = stream
    .split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => line.slice(6))
    .filter((line) => line !== "[DONE]")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
  const surface = events.find(
    (event) => event.type === "ACTIVITY_SNAPSHOT" && event.activityType === "generative-ui-surface",
  );
  assert.ok(surface, `expected an A2UI surface activity in the SSE stream:\n${stream}`);
  assert.equal((surface.content as { surfaceId: string }).surfaceId, surfaceId);
  assert.ok(
    events.some(
      (event) =>
        event.type === "ACTIVITY_DELTA" &&
        event.activityType === "generative-ui-surface" &&
        JSON.stringify(event.patch).includes('"component":"ResearchCard"'),
    ),
    "the catalog's component should be committed as an A2UI activity delta",
  );
  const firstModelRequest = requests[0];
  assert.ok(firstModelRequest);
  assert.ok(
    (JSON.parse(firstModelRequest.body) as { tools: { name: string }[] }).tools.some(
      (tool) => tool.name === "render_ui",
    ),
    "the model should receive render_ui from the runtime middleware",
  );
});

test("YouTube captions accept a supplied HTTPS video URL when discovery is disabled", async (t) => {
  const videoId = "abcdefghijk";
  const { requests } = await modelFixture(t, (index) =>
    index === 0
      ? {
          name: "read_youtube_video",
          arguments: { url: `https://www.youtube.com/watch?v=${videoId}` },
        }
      : undefined,
  );
  const fetch = globalThis.fetch;
  const playerResponse = {
    playabilityStatus: { status: "OK" },
    videoDetails: { videoId, title: "Public video", author: "Example channel" },
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [
          {
            baseUrl: "https://www.youtube.com/api/timedtext?lang=en",
            languageCode: "en",
            name: { simpleText: "English" },
          },
        ],
      },
    },
  };
  t.mock.method(globalThis, "fetch", (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.hostname === "www.youtube.com" && url.pathname === "/watch")
      return Promise.resolve(
        new Response(`ytInitialPlayerResponse = ${JSON.stringify(playerResponse)};`, {
          headers: { "Content-Type": "text/html" },
        }),
      );
    if (url.hostname === "www.youtube.com" && url.pathname === "/api/timedtext")
      return Promise.resolve(
        new Response(
          JSON.stringify({ events: [{ segs: [{ utf8: "Verified public transcript." }] }] }),
          {
            headers: { "Content-Type": "application/json" },
          },
        ),
      );
    return fetch(input, init);
  });
  const fixture = await browserFixture(t, () => {
    throw new Error("Reading YouTube captions must not use the browser worker");
  });
  const config = {
    ...fixture.config,
    agentBackend: "model" as const,
    model: "openai/fixture",
    webSearchEnabled: false,
    workerUrl: undefined,
    workerToken: undefined,
  };
  const server = await createApp(fixture.db, config);
  t.after(() => server.agent.stop());
  const events = await lastValueFrom(
    new ConversationAgent(config, server.agent, "research-user")
      .run({
        threadId: `youtube-${randomUUID()}`,
        runId: randomUUID(),
        messages: [{ id: randomUUID(), role: "user", content: "Read this YouTube video." }],
        state: {},
        tools: [],
        context: [],
        forwardedProps: {},
      })
      .pipe(toArray()),
  );
  const result = events.find((event) => event.type === EventType.TOOL_CALL_RESULT);
  assert.ok(result && result.type === EventType.TOOL_CALL_RESULT);
  assert.ok(typeof result.content === "string");
  const transcript = JSON.parse(result.content) as {
    videoId: string;
    title: string;
    transcript: string;
  };
  assert.equal(transcript.videoId, videoId);
  assert.equal(transcript.title, "Public video");
  assert.equal(transcript.transcript, "Verified public transcript.");
  const firstModelRequest = requests[0];
  assert.ok(firstModelRequest);
  const requestBody = JSON.parse(firstModelRequest.body) as {
    tools: { name: string }[];
  };
  assert.ok(requestBody.tools.some((tool) => tool.name === "read_youtube_video"));
  assert.ok(!requestBody.tools.some((tool) => tool.name === "search_youtube"));
  assert.ok(
    firstModelRequest.body.includes("Public YouTube search is not configured"),
    "the prompt should distinguish disabled discovery from user-supplied caption reading",
  );
});
