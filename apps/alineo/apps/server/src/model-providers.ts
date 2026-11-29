import { type AnthropicChatModel, anthropicText } from "@tanstack/ai-anthropic";
import { type GeminiTextModel, geminiText } from "@tanstack/ai-gemini";
import { type OpenAIChatModel, openaiChatCompletions, openaiText } from "@tanstack/ai-openai";
import { openaiCompatibleText } from "@tanstack/ai-openai/compatible";
import {
  MODEL_PROVIDER_INFO,
  MODEL_PROVIDER_ORDER,
  type ModelProviderId,
} from "../../../packages/domain/src/model-providers.ts";
import { MODEL_MAX_RETRIES } from "./config.ts";

export type ModelEnvironment = Record<string, string | undefined>;

export interface ModelSpec {
  provider: string;
  model: string;
}

const aliases: Record<string, string> = {
  gemini: "google",
  "google-gemini": "google",
};

const apiKeys: Record<string, string> = {
  agnes: MODEL_PROVIDER_INFO.agnes.apiKeyEnv,
  openrouter: MODEL_PROVIDER_INFO.openrouter.apiKeyEnv,
  google: MODEL_PROVIDER_INFO.google.apiKeyEnv,
  groq: MODEL_PROVIDER_INFO.groq.apiKeyEnv,
  zenmux: MODEL_PROVIDER_INFO.zenmux.apiKeyEnv,
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
};

const compatibleProviders = ["agnes", "openrouter", "groq", "zenmux"] as const;
type CompatibleProvider = (typeof compatibleProviders)[number];

const defaultBaseUrls: Record<CompatibleProvider, string> = {
  agnes: MODEL_PROVIDER_INFO.agnes.baseUrl,
  openrouter: MODEL_PROVIDER_INFO.openrouter.baseUrl,
  groq: MODEL_PROVIDER_INFO.groq.baseUrl,
  zenmux: MODEL_PROVIDER_INFO.zenmux.baseUrl,
};

const baseUrlKeys: Record<CompatibleProvider, string> = {
  agnes: "AGNES_BASE_URL",
  openrouter: "OPENROUTER_BASE_URL",
  groq: "GROQ_BASE_URL",
  zenmux: "ZENMUX_BASE_URL",
};

export function canonicalProvider(provider: string) {
  const normalized = provider.trim().toLowerCase();
  return aliases[normalized] ?? normalized;
}

/** Parses `provider/model-id`, keeping any remaining slashes inside the model ID. */
export function parseModelSpec(spec?: string): ModelSpec | undefined {
  const match = spec?.trim().match(/^([^/:]+)[/:](.+)$/);
  if (!match) return undefined;
  const provider = canonicalProvider(match[1]);
  const model = match[2].trim();
  return provider && model ? { provider, model } : undefined;
}

export function modelProviderKeyEnv(provider: string) {
  return apiKeys[canonicalProvider(provider)];
}

export function modelProviderConfigured(
  spec: string | undefined,
  env: ModelEnvironment = process.env,
) {
  const parsed = parseModelSpec(spec);
  const keyName = parsed && modelProviderKeyEnv(parsed.provider);
  return Boolean(keyName && env[keyName]?.trim());
}

export interface ModelProviderSnapshot {
  order: readonly ModelProviderId[];
  active: (ModelSpec & { configured: boolean; inUse: boolean }) | null;
  providers: Array<{
    id: ModelProviderId;
    name: string;
    apiKeyEnv: string;
    baseUrl: string;
    modelExample: string;
    modelIdExample: string;
    role: string;
    configured: boolean;
    selected: boolean;
  }>;
}

/** Safe UI status only: returns names and booleans, never key values or other server secrets. */
export function modelProviderSnapshot(
  model: string | undefined,
  agentBackend: "sample" | "model" | "agui",
  env: ModelEnvironment = process.env,
): ModelProviderSnapshot {
  const parsed = parseModelSpec(model);
  const activeKey = parsed && modelProviderKeyEnv(parsed.provider);
  return {
    order: MODEL_PROVIDER_ORDER,
    active: parsed
      ? {
          ...parsed,
          configured: Boolean(activeKey && env[activeKey]?.trim()),
          inUse: agentBackend === "model",
        }
      : null,
    providers: MODEL_PROVIDER_ORDER.map((id) => {
      const info = MODEL_PROVIDER_INFO[id];
      return {
        id,
        name: info.name,
        apiKeyEnv: info.apiKeyEnv,
        baseUrl: info.baseUrl,
        modelExample: info.modelExample,
        modelIdExample: info.modelIdExample,
        role: info.role,
        configured: Boolean(env[info.apiKeyEnv]?.trim()),
        selected: parsed?.provider === id,
      };
    }),
  };
}

function requiredApiKey(provider: string, spec: string, env: ModelEnvironment) {
  const keyName = modelProviderKeyEnv(provider);
  const key = keyName ? env[keyName]?.trim() : undefined;
  if (!keyName || !key)
    throw new Error(`Provider ${provider} requires the server-side ${keyName ?? "API key"}.`);
  if (!parseModelSpec(spec)) throw new Error(`Invalid model string "${spec}".`);
  return key;
}

function compatibleAdapter(
  provider: CompatibleProvider,
  model: string,
  spec: string,
  env: ModelEnvironment,
) {
  const apiKey = requiredApiKey(provider, spec, env);
  const baseURL = env[baseUrlKeys[provider]]?.trim() || defaultBaseUrls[provider];
  return openaiCompatibleText(model, {
    name: provider,
    baseURL,
    apiKey,
    maxRetries: MODEL_MAX_RETRIES,
  });
}

/** A model adapter selected solely by the provider prefix in `MODEL`. */
export function createModelAdapter(spec: string, env: ModelEnvironment = process.env) {
  const parsed = parseModelSpec(spec);
  if (!parsed)
    throw new Error(
      `Invalid model string "${spec}". Use "agnes/agnes-3.0-flash", "google/gemini-3.8-flash", or another provider/model ID.`,
    );
  const { provider, model } = parsed;

  switch (provider) {
    case "agnes":
    case "openrouter":
    case "groq":
    case "zenmux":
      return compatibleAdapter(provider, model, spec, env);
    case "openai":
      requiredApiKey(provider, spec, env);
      if (env.OPENAI_CHAT_COMPLETIONS === "true")
        return openaiChatCompletions(model as OpenAIChatModel, {
          baseURL: env.OPENAI_BASE_URL,
          maxRetries: MODEL_MAX_RETRIES,
        });
      return openaiText(model as OpenAIChatModel, {
        baseURL: env.OPENAI_BASE_URL,
        maxRetries: MODEL_MAX_RETRIES,
      });
    case "anthropic":
      requiredApiKey(provider, spec, env);
      // The SDK adds /v1 itself; the public override accepts either form.
      return anthropicText(model as AnthropicChatModel, {
        baseURL: env.ANTHROPIC_BASE_URL?.replace(/\/v1\/?$/, ""),
        maxRetries: MODEL_MAX_RETRIES,
      });
    case "google":
      requiredApiKey(provider, spec, env);
      // The SDK adds /v1beta itself; accept a root URL or the full API URL.
      return geminiText(model as GeminiTextModel, {
        httpOptions: {
          baseUrl: env.GOOGLE_GENERATIVE_AI_BASE_URL?.replace(/\/v1beta\/?$/, ""),
          retryOptions: { attempts: MODEL_MAX_RETRIES + 1 },
        },
      });
    default:
      throw unknownProvider(provider, spec, env.OPENAI_BASE_URL);
  }
}

/** With OPENAI_BASE_URL set, a gateway ID most likely needs the `openai/` prefix. */
export function unknownProvider(
  provider: string,
  spec: string,
  baseUrl = process.env.OPENAI_BASE_URL,
) {
  const hint = baseUrl?.trim()
    ? ` For a model on your OPENAI_BASE_URL gateway, use "openai/${spec.trim()}".`
    : "";
  return new Error(
    `Unknown provider "${provider}" in "${spec}". Supported in priority order: Agnes AI (agnes), OpenRouter (openrouter), Google (google/gemini), Groq (groq), ZenMux (zenmux), plus OpenAI and Anthropic compatibility.${hint}`,
  );
}
