import assert from "node:assert/strict";
import { test } from "node:test";
import type { Workspace } from "../../../packages/domain/src/index.ts";
import { getChatSearchSources } from "../src/chat-search-sources.ts";

const emptyWorkspace: Workspace = {
  mode: "live",
  profile: { name: "Test", email: "test@example.com" },
  mail: [],
  events: [],
  files: [],
  browsers: [],
  actions: [],
  activity: [],
  connections: [
    { id: "google", name: "Google", status: "disconnected", capabilities: [] },
    { id: "browser", name: "Browser", status: "unconfigured", capabilities: [] },
  ],
  runtime: {
    provider: "model",
    agentBackend: "model",
    configured: true,
    openbotConfigured: false,
    webSearchEnabled: true,
  },
};

const source = (workspace: Workspace, id: string) => {
  const option = getChatSearchSources(workspace).find((candidate) => candidate.id === id);
  assert.ok(option, `expected source ${id}`);
  return option;
};

test("chat search exposes only sources implemented and configured by Alineo", () => {
  const sources = getChatSearchSources(emptyWorkspace);
  assert.deepEqual(
    sources.map(({ id }) => id),
    ["web", "gmail", "calendar", "browser", "books", "knowledge", "youtube"],
  );
  assert.equal(source(emptyWorkspace, "web").available, true);
  assert.equal(source(emptyWorkspace, "books").available, true);
  assert.equal(source(emptyWorkspace, "knowledge").available, false);
  assert.equal(source(emptyWorkspace, "youtube").available, true);
  assert.equal(source(emptyWorkspace, "gmail").available, false);
  assert.equal(source(emptyWorkspace, "calendar").available, false);
  assert.equal(source(emptyWorkspace, "browser").available, false);
  assert.ok(!sources.some(({ title }) => /Drive|Docs|Sheets|Slides|Notion|Slack/i.test(title)));
});

test("Google mail and calendar require their own read scopes; browser requires its worker", () => {
  const workspace: Workspace = {
    ...emptyWorkspace,
    connections: [
      {
        id: "google",
        name: "Google",
        status: "connected",
        capabilities: ["https://www.googleapis.com/auth/gmail.readonly"],
      },
      {
        id: "browser",
        name: "Browser",
        status: "connected",
        capabilities: ["Persistent sessions"],
      },
    ],
  };
  assert.equal(source(workspace, "gmail").available, true);
  assert.equal(source(workspace, "calendar").available, false);
  assert.match(source(workspace, "calendar").status, /lecture manquant/);
  assert.equal(source(workspace, "browser").available, true);
});

test("sample Google data is clearly labelled as local demonstration data", () => {
  const workspace: Workspace = {
    ...emptyWorkspace,
    mode: "sample",
    connections: [
      { id: "google", name: "Google", status: "sample", capabilities: ["Gmail", "Calendar"] },
      { id: "browser", name: "Browser", status: "unconfigured", capabilities: [] },
    ],
  };
  const gmail = source(workspace, "gmail");
  const calendar = source(workspace, "calendar");
  assert.equal(gmail.available, true);
  assert.equal(calendar.available, true);
  assert.match(gmail.title, /démonstration/);
  assert.match(calendar.title, /démonstration/);
  assert.match(gmail.status, /pas votre compte Google/);
});

test("YouTube discovery follows the server web-search switch while books remain available", () => {
  const workspace: Workspace = {
    ...emptyWorkspace,
    runtime: { ...emptyWorkspace.runtime, webSearchEnabled: false },
  };
  assert.equal(source(workspace, "web").available, false);
  assert.equal(source(workspace, "youtube").available, false);
  assert.match(source(workspace, "youtube").blockedMessage, /désactivée/);
  assert.equal(source(workspace, "books").available, true);
});

test("private-library chat search requires the server configuration and an enabled skill", () => {
  const configured: Workspace = {
    ...emptyWorkspace,
    runtime: {
      ...emptyWorkspace.runtime,
      knowledgeBaseConfigured: true,
      knowledgeSkillEnabled: true,
    },
  };
  assert.equal(source(configured, "knowledge").available, true);
  const disabled: Workspace = {
    ...configured,
    runtime: { ...configured.runtime, knowledgeSkillEnabled: false },
  };
  assert.equal(source(disabled, "knowledge").available, false);
  assert.match(source(disabled, "knowledge").blockedMessage, /Activez la compétence/);
});

test("native research controls are not advertised for sample or external AG-UI backends", () => {
  const sample: Workspace = {
    ...emptyWorkspace,
    runtime: { ...emptyWorkspace.runtime, provider: "sample", agentBackend: "sample" },
  };
  const agui: Workspace = {
    ...emptyWorkspace,
    runtime: { ...emptyWorkspace.runtime, agentBackend: "agui" },
  };
  for (const workspace of [sample, agui]) {
    assert.ok(getChatSearchSources(workspace).every(({ available }) => !available));
  }
  assert.match(source(agui, "books").blockedMessage, /AG-UI externe/);
});
