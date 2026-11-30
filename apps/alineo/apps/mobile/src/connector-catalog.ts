export interface ConnectorCatalogCategory {
  id: string | null;
  name: string | null;
}

export interface ConnectorCatalogToolkit {
  slug: string;
  name: string;
  description: string | null;
  logoUrl: string | null;
  appUrl: string | null;
  categories: ConnectorCatalogCategory[] | null;
  authSchemes: string[] | null;
  noAuth: boolean | null;
  managedAuth: boolean | null;
}

export interface ConnectorCatalogPage {
  configured: boolean;
  items: ConnectorCatalogToolkit[];
  nextCursor: string | null;
  totalItems: number | null;
}

export interface ConnectorCategoryOption {
  id: string;
  name: string;
}

export function isSafeComposioLogoUrl(value: string | null) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname.toLowerCase() === "assets.composio.dev" &&
      !url.username &&
      !url.password &&
      !url.port
    );
  } catch {
    return false;
  }
}

/** Pure presentation decision, also used to verify the broken-image fallback without a renderer. */
export function connectorLogoPresentation(
  name: string,
  logoUrl: string | null,
  imageFailed: boolean,
) {
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase("fr-FR") || "?";
  return { showImage: Boolean(logoUrl && !imageFailed), initial };
}

export function mergeConnectorCatalogItems(
  current: ConnectorCatalogToolkit[],
  incoming: ConnectorCatalogToolkit[],
) {
  const bySlug = new Map(current.map((toolkit) => [toolkit.slug, toolkit]));
  for (const toolkit of incoming) {
    if (!bySlug.has(toolkit.slug)) bySlug.set(toolkit.slug, toolkit);
  }
  return [...bySlug.values()];
}

export function mergeConnectorCategories(
  current: ConnectorCategoryOption[],
  items: ConnectorCatalogToolkit[],
) {
  const byId = new Map(current.map((category) => [category.id, category]));
  for (const category of items.flatMap((toolkit) => toolkit.categories ?? [])) {
    if (!category.id) continue;
    const name = category.name?.trim() || category.id;
    const existing = byId.get(category.id);
    if (!existing || existing.name === existing.id)
      byId.set(category.id, { id: category.id, name });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));
}
