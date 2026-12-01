import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type ConnectorCatalogToolkit,
  connectorLogoPresentation,
  isSafeComposioLogoUrl,
  mergeConnectorCatalogItems,
  mergeConnectorCategories,
} from "../src/connector-catalog.ts";

const github: ConnectorCatalogToolkit = {
  slug: "github",
  name: "GitHub",
  description: "Repositories and code hosting.",
  logoUrl: "https://assets.composio.dev/logos/github.png",
  appUrl: "https://github.com/",
  categories: [{ id: "developer-tools", name: "Developer tools" }],
  authSchemes: ["OAUTH2"],
  noAuth: false,
  managedAuth: true,
};

test("a failed or missing connector logo displays the service initial", () => {
  assert.deepEqual(connectorLogoPresentation("GitHub", github.logoUrl, false), {
    showImage: true,
    initial: "G",
  });
  assert.deepEqual(connectorLogoPresentation("GitHub", github.logoUrl, true), {
    showImage: false,
    initial: "G",
  });
  assert.deepEqual(connectorLogoPresentation("  Éclair  ", null, false), {
    showImage: false,
    initial: "É",
  });
  assert.deepEqual(connectorLogoPresentation("", null, true), {
    showImage: false,
    initial: "?",
  });
});

test("connector logos are restricted to the expected HTTPS asset host", () => {
  assert.equal(isSafeComposioLogoUrl("https://assets.composio.dev/logos/github.png"), true);
  for (const value of [
    null,
    "http://assets.composio.dev/logos/github.png",
    "https://assets.composio.dev.evil.example/logos/github.png",
    "https://user:pass@assets.composio.dev/logos/github.png",
    "https://assets.composio.dev:444/logos/github.png",
  ]) {
    assert.equal(isSafeComposioLogoUrl(value), false);
  }
});

test("catalog pagination merges toolkit pages without duplicate slugs", () => {
  const secondPage: ConnectorCatalogToolkit[] = [
    { ...github, name: "Stale duplicate" },
    { ...github, slug: "notion", name: "Notion", logoUrl: null },
  ];
  assert.deepEqual(
    mergeConnectorCatalogItems([github], secondPage).map((toolkit) => toolkit.slug),
    ["github", "notion"],
  );
  assert.equal(mergeConnectorCatalogItems([github], secondPage)[0]?.name, "GitHub");
});

test("category filters use Composio IDs and retain only observed categories", () => {
  const categories = mergeConnectorCategories([], [github]);
  assert.deepEqual(categories, [{ id: "developer-tools", name: "Developer tools" }]);
  assert.deepEqual(
    mergeConnectorCategories(categories, [
      {
        ...github,
        slug: "notion",
        name: "Notion",
        categories: [
          { id: "developer-tools", name: null },
          { id: "knowledge", name: "Knowledge" },
          { id: null, name: "No identifier" },
        ],
      },
    ]),
    [
      { id: "developer-tools", name: "Developer tools" },
      { id: "knowledge", name: "Knowledge" },
    ],
  );
});
