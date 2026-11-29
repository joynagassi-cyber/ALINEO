import assert from "node:assert/strict";
import { test } from "node:test";
import { unknownProvider } from "../apps/server/src/engine/tanstack-agent.ts";
import {
  canonicalProvider,
  createModelAdapter,
  modelProviderConfigured,
  modelProviderSnapshot,
  parseModelSpec,
} from "../apps/server/src/model-providers.ts";
import { MODEL_PROVIDER_ORDER } from "../packages/domain/src/model-providers.ts";

test("provider-prefixed model IDs keep nested slashes and normalize Google aliases", () => {
  assert.deepEqual(parseModelSpec(" ZenMux/provider/model-id "), {
    provider: "zenmux",
    model: "provider/model-id",
  });
  assert.deepEqual(parseModelSpec("openrouter/vendor/model-v2"), {
    provider: "openrouter",
    model: "vendor/model-v2",
  });
  assert.deepEqual(parseModelSpec("gemini/gemini-3.8-flash"), {
    provider: "google",
    model: "gemini-3.8-flash",
  });
  assert.equal(canonicalProvider("GOOGLE-GEMINI"), "google");
  assert.equal(parseModelSpec("missing-provider"), undefined);
  assert.equal(parseModelSpec("google/"), undefined);
});

test("compatible providers use distinct server-side keys and official API bases", () => {
  const env = {
    AGNES_API_KEY: "server-only-agnes",
    OPENROUTER_API_KEY: "server-only-openrouter",
    GROQ_API_KEY: "server-only-groq",
    ZENMUX_API_KEY: "server-only-zenmux",
  };
  const cases = [
    ["agnes/agnes-3.0-flash", "AGNES_BASE_URL", "https://apihub.agnes-ai.com/v1"],
    ["openrouter/vendor/model", "OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"],
    ["groq/catalog-model", "GROQ_BASE_URL", "https://api.groq.com/openai/v1"],
    ["zenmux/provider/model", "ZENMUX_BASE_URL", "https://zenmux.ai/api/v1"],
  ] as const;
  for (const [spec, baseEnv, baseURL] of cases) {
    const adapter = createModelAdapter(spec, env);
    assert.ok(adapter);
    assert.equal(modelProviderConfigured(spec, env), true);
    assert.equal(modelProviderConfigured(spec, { ...env, [baseEnv]: baseURL }), true);
  }
  assert.throws(() => createModelAdapter("groq/catalog-model", {}), /GROQ_API_KEY/);
  assert.equal(modelProviderConfigured("google/gemini-3.8-flash", { GOOGLE_API_KEY: " " }), false);
});

test("provider status follows the requested order and never serializes API-key values", () => {
  const snapshot = modelProviderSnapshot("zenmux/provider/model", "model", {
    AGNES_API_KEY: "secret-agnes",
    OPENROUTER_API_KEY: "secret-router",
    GOOGLE_API_KEY: "secret-google",
    GROQ_API_KEY: "secret-groq",
    ZENMUX_API_KEY: "secret-zenmux",
  });
  assert.deepEqual(snapshot.order, MODEL_PROVIDER_ORDER);
  assert.deepEqual(
    snapshot.providers.map(({ id }) => id),
    MODEL_PROVIDER_ORDER,
  );
  assert.equal(snapshot.active?.provider, "zenmux");
  assert.equal(snapshot.active?.configured, true);
  const serialized = JSON.stringify(snapshot);
  for (const secret of [
    "secret-agnes",
    "secret-router",
    "secret-google",
    "secret-groq",
    "secret-zenmux",
  ])
    assert.ok(!serialized.includes(secret));
});

const spec = "deepseek/deepseek-v4.1-flash";

test("an unknown provider suggests the openai/ prefix only when a gateway is set", () => {
  const gateway = unknownProvider("deepseek", spec, "https://gateway.test/v1");
  assert.match(
    gateway.message,
    /^Unknown provider "deepseek" in "deepseek\/deepseek-v4.1-flash"\./,
  );
  assert.match(gateway.message, /use "openai\/deepseek\/deepseek-v4.1-flash"\.$/);

  for (const baseUrl of ["", "  "])
    assert.doesNotMatch(unknownProvider("deepseek", spec, baseUrl).message, /openai\//);
});

test("the unknown provider hint reads OPENAI_BASE_URL by default", () => {
  const previous = process.env.OPENAI_BASE_URL;
  try {
    delete process.env.OPENAI_BASE_URL;
    assert.doesNotMatch(unknownProvider("deepseek", spec).message, /openai\//);
    process.env.OPENAI_BASE_URL = "https://gateway.test/v1";
    assert.match(unknownProvider("deepseek", spec).message, /use "openai\//);
  } finally {
    if (previous === undefined) delete process.env.OPENAI_BASE_URL;
    else process.env.OPENAI_BASE_URL = previous;
  }
});
