import { createHash } from "node:crypto";
import type { Config } from "./config.ts";
import { AppError } from "./errors.ts";

const COMPOSIO_API_ORIGIN = "https://backend.composio.dev";
const COMPOSIO_TOOLKITS_PATH = "/api/v3.1/toolkits";
const COMPOSIO_LOGO_HOSTS = new Set(["assets.composio.dev"]);
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_CACHE_ENTRIES = 256;
const DEFAULT_CACHE_TTL_MS = 60_000;
const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;

export interface ComposioCatalogCategory {
  id: string | null;
  name: string | null;
}

/** Client-safe toolkit metadata only. Authentication credentials never enter this shape. */
export interface ComposioCatalogToolkit {
  slug: string;
  name: string;
  description: string | null;
  logoUrl: string | null;
  appUrl: string | null;
  categories: ComposioCatalogCategory[] | null;
  authSchemes: string[] | null;
  noAuth: boolean | null;
  managedAuth: boolean | null;
}

export interface ComposioCatalogPage {
  configured: boolean;
  items: ComposioCatalogToolkit[];
  nextCursor: string | null;
  totalItems: number | null;
}

export interface ComposioCatalogQuery {
  search?: string;
  category?: string;
  cursor?: string;
  limit: number;
  sortBy: "usage" | "alphabetically";
}

interface ComposioCatalogCacheEntry {
  expiresAt: number;
  page: ComposioCatalogPage;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedString(value: unknown, maximum: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maximum) : null;
}

function optionalHttpsUrl(value: unknown, allowedHosts?: ReadonlySet<string>): string | null {
  const raw = boundedString(value, 2048);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      (allowedHosts && !allowedHosts.has(url.hostname.toLowerCase()))
    )
      return null;
    return url.toString();
  } catch {
    return null;
  }
}

function normalizeStringList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 32);
}

function normalizeCategories(value: unknown): ComposioCatalogCategory[] | null {
  if (!Array.isArray(value)) return null;
  return value.slice(0, 24).flatMap((item) => {
    if (!isRecord(item)) return [];
    const id = boundedString(item.id, 100) ?? boundedString(item.slug, 100);
    const name = boundedString(item.name, 100);
    if (!id && !name) return [];
    return [{ id, name }];
  });
}

function normalizeCursor(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string")
    throw new AppError("Le catalogue Composio a renvoyé un curseur invalide.", 502);
  if (!value.trim()) return null;
  if (
    value.length > 2048 ||
    value.split("").some((character) => {
      const code = character.charCodeAt(0);
      return code < 0x20 || code === 0x7f;
    })
  )
    throw new AppError("Le catalogue Composio a renvoyé un curseur invalide.", 502);
  return value;
}

/** Normalize v3/v3.1 toolkit field variants without inventing absent metadata. */
export function normalizeComposioToolkit(value: unknown): ComposioCatalogToolkit {
  if (!isRecord(value))
    throw new AppError("Le catalogue Composio a renvoyé un élément invalide.", 502);
  const slugValue = boundedString(value.slug, 80)?.toLowerCase() ?? null;
  const name = boundedString(value.name, 120);
  if (!slugValue || !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(slugValue) || !name)
    throw new AppError("Le catalogue Composio a renvoyé un élément incomplet.", 502);

  const meta = isRecord(value.meta) ? value.meta : {};
  const description = boundedString(meta.description ?? value.description, 600);
  const logoUrl = optionalHttpsUrl(
    meta.logo ?? meta.logoUrl ?? value.logoUrl ?? value.logo_url,
    COMPOSIO_LOGO_HOSTS,
  );
  const appUrl = optionalHttpsUrl(meta.appUrl ?? meta.app_url ?? value.appUrl ?? value.app_url);
  const categories = normalizeCategories(meta.categories ?? value.categories);
  const authSchemes = normalizeStringList(value.auth_schemes ?? value.authSchemes);
  const managedSchemes = normalizeStringList(
    value.composio_managed_auth_schemes ?? value.composioManagedAuthSchemes,
  );
  const noAuthValue = value.no_auth ?? value.noAuth;

  return {
    slug: slugValue,
    name,
    description,
    logoUrl,
    appUrl,
    categories,
    authSchemes,
    noAuth: typeof noAuthValue === "boolean" ? noAuthValue : null,
    managedAuth: managedSchemes === null ? null : managedSchemes.length > 0,
  };
}

/** Accept the paginated API envelope and the older SDK's bare-array response. */
export function normalizeComposioCatalogResponse(
  value: unknown,
): Omit<ComposioCatalogPage, "configured"> {
  const envelope = isRecord(value) ? value : null;
  const rows = Array.isArray(value) ? value : envelope?.items;
  if (!Array.isArray(rows))
    throw new AppError("Le catalogue Composio a renvoyé une réponse invalide.", 502);

  const rawCursor = envelope?.next_cursor ?? envelope?.nextCursor;
  const rawTotal = envelope?.total_items ?? envelope?.totalItems;
  return {
    items: rows.map(normalizeComposioToolkit),
    nextCursor: normalizeCursor(rawCursor),
    totalItems:
      typeof rawTotal === "number" && Number.isSafeInteger(rawTotal) && rawTotal >= 0
        ? rawTotal
        : null,
  };
}

async function readBoundedJson(response: Response): Promise<unknown> {
  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_RESPONSE_BYTES)
    throw new AppError("La réponse du catalogue Composio est trop volumineuse.", 502);
  if (!response.body) throw new AppError("La réponse du catalogue Composio est vide.", 502);

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new AppError("La réponse du catalogue Composio est trop volumineuse.", 502);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch {
    throw new AppError("La réponse du catalogue Composio n’est pas un JSON valide.", 502);
  }
}

function safeUpstreamStatus(status: number): AppError {
  if (status === 429 || status >= 500)
    return new AppError("Le catalogue Composio est temporairement indisponible.", 503);
  return new AppError("Composio a refusé la requête du catalogue.", 502);
}

function clonePage(page: ComposioCatalogPage): ComposioCatalogPage {
  return {
    ...page,
    items: page.items.map((item) => ({
      ...item,
      categories: item.categories?.map((category) => ({ ...category })) ?? null,
      authSchemes: item.authSchemes ? [...item.authSchemes] : null,
    })),
  };
}

export class ComposioCatalogService {
  private readonly cache = new Map<string, ComposioCatalogCacheEntry>();
  private readonly inFlight = new Map<string, Promise<ComposioCatalogPage>>();

  constructor(
    private readonly config: Pick<Config, "composioApiKey">,
    private readonly request: typeof fetch = globalThis.fetch,
    private readonly options: { cacheTtlMs?: number; now?: () => number } = {},
  ) {}

  async list(query: ComposioCatalogQuery): Promise<ComposioCatalogPage> {
    const apiKey = this.config.composioApiKey?.trim();
    if (!apiKey) return { configured: false, items: [], nextCursor: null, totalItems: null };

    const cacheKey = createHash("sha256")
      .update(apiKey)
      .update("\0")
      .update(JSON.stringify(query))
      .digest("hex");
    const now = this.options.now?.() ?? Date.now();
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, cached);
      return clonePage(cached.page);
    }
    if (cached) this.cache.delete(cacheKey);

    const pending = this.inFlight.get(cacheKey);
    if (pending) return clonePage(await pending);

    const request = this.fetchPage(apiKey, query);
    this.inFlight.set(cacheKey, request);
    try {
      const page = await request;
      const ttl = this.options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
      if (ttl > 0) {
        while (this.cache.size >= MAX_CACHE_ENTRIES) {
          const oldest = this.cache.keys().next().value;
          if (oldest === undefined) break;
          this.cache.delete(oldest);
        }
        this.cache.set(cacheKey, {
          expiresAt: (this.options.now?.() ?? Date.now()) + ttl,
          page,
        });
      }
      return clonePage(page);
    } finally {
      if (this.inFlight.get(cacheKey) === request) this.inFlight.delete(cacheKey);
    }
  }

  private async fetchPage(
    apiKey: string,
    query: ComposioCatalogQuery,
  ): Promise<ComposioCatalogPage> {
    const url = new URL(COMPOSIO_TOOLKITS_PATH, COMPOSIO_API_ORIGIN);
    url.searchParams.set("managed_by", "all");
    url.searchParams.set("sort_by", query.sortBy);
    const requestedLimit = Number.isSafeInteger(query.limit) ? query.limit : DEFAULT_LIMIT;
    url.searchParams.set("limit", String(Math.max(1, Math.min(MAX_LIMIT, requestedLimit))));
    if (query.search) url.searchParams.set("search", query.search);
    if (query.category) url.searchParams.set("category", query.category);
    if (query.cursor) url.searchParams.set("cursor", query.cursor);

    let response: Response;
    try {
      response = await this.request(url, {
        method: "GET",
        headers: { accept: "application/json", "x-api-key": apiKey },
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AppError("Le catalogue Composio est temporairement indisponible.", 503);
    }
    if (!response.ok) throw safeUpstreamStatus(response.status);

    let payload: unknown;
    try {
      payload = await readBoundedJson(response);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError("La réponse du catalogue Composio ne peut pas être lue.", 502);
    }
    return { configured: true, ...normalizeComposioCatalogResponse(payload) };
  }
}

export const composioCatalogLimits = Object.freeze({
  default: DEFAULT_LIMIT,
  maximum: MAX_LIMIT,
});
