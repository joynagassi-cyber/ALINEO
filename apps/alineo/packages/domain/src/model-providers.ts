export const MODEL_PROVIDER_ORDER = ["agnes", "openrouter", "google", "groq", "zenmux"] as const;

export type ModelProviderId = (typeof MODEL_PROVIDER_ORDER)[number];

/** Public provider metadata; API keys remain server-only. The order is the requested Alineo preference. */
export const MODEL_PROVIDER_INFO = {
  agnes: {
    name: "Agnes AI",
    apiKeyEnv: "AGNES_API_KEY",
    baseUrl: "https://apihub.agnes-ai.com/v1",
    modelIdExample: "agnes-3.0-flash",
    modelExample: "agnes/agnes-3.0-flash",
    role: "Fournisseur principal",
  },
  openrouter: {
    name: "OpenRouter",
    apiKeyEnv: "OPENROUTER_API_KEY",
    baseUrl: "https://openrouter.ai/api/v1",
    modelIdExample: "organisation/modele",
    modelExample: "openrouter/organisation/modele",
    role: "Catalogue multi-fournisseurs",
  },
  google: {
    name: "Google Gemini",
    apiKeyEnv: "GOOGLE_API_KEY",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    modelIdExample: "gemini-3.8-flash",
    modelExample: "google/gemini-3.8-flash",
    role: "Modèles Gemini · conditions Free Tier variables",
  },
  groq: {
    name: "Groq",
    apiKeyEnv: "GROQ_API_KEY",
    baseUrl: "https://api.groq.com/openai/v1",
    modelIdExample: "identifiant-du-catalogue",
    modelExample: "groq/identifiant-du-catalogue",
    role: "Inférence rapide · catalogue à vérifier",
  },
  zenmux: {
    name: "ZenMux",
    apiKeyEnv: "ZENMUX_API_KEY",
    baseUrl: "https://zenmux.ai/api/v1",
    modelIdExample: "fournisseur/modele",
    modelExample: "zenmux/fournisseur/modele",
    role: "Routage multi-modèles · catalogue à vérifier",
  },
} as const satisfies Record<
  ModelProviderId,
  {
    name: string;
    apiKeyEnv: string;
    baseUrl: string;
    modelIdExample: string;
    modelExample: string;
    role: string;
  }
>;

/** Snapshot of Google's public pricing page checked on 23 November 2026. No quota is asserted. */
export const GOOGLE_FREE_MODELS_CHECKED_AT = "2026-11-23";
export const GOOGLE_FREE_MODELS_PRICING_URL = "https://aistudio.google.com/docs/pricing";
export const GOOGLE_FREE_MODELS = [
  {
    id: "gemini-3.8-flash",
    name: "Gemini 3.8 Flash",
    status: "Recommandé · stable",
  },
  {
    id: "gemini-3.6-flash",
    name: "Gemini 3.6 Flash",
    status: "Stable",
  },
  {
    id: "gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash-Lite",
    status: "Stable · léger",
  },
  {
    id: "gemini-3.1-flash-lite",
    name: "Gemini 3.1 Flash-Lite",
    status: "Stable · léger",
  },
  {
    id: "gemini-3-flash-preview",
    name: "Gemini 3 Flash Preview",
    status: "Aperçu",
  },
] as const;
