import assert from "node:assert/strict";
import test from "node:test";
import { fetchApiResponse, readApiPayload } from "../src/api-response.ts";

test("JSON responses pass through and common server errors are localized", async () => {
  assert.deepEqual(
    await readApiPayload(new Response(JSON.stringify({ mode: "sample" }), { status: 200 })),
    { mode: "sample" },
  );
  await assert.rejects(
    readApiPayload(
      new Response(
        JSON.stringify({ error: "Access key is incorrect", code: "AUTHENTICATION_REQUIRED" }),
        { status: 401 },
      ),
    ),
    /clé d’accès est incorrecte/i,
  );
  await assert.rejects(
    readApiPayload(
      new Response(JSON.stringify({ error: "Google is disconnected", code: "STATE_CONFLICT" }), {
        status: 409,
      }),
    ),
    /Google n’est plus connecté/i,
  );
  await assert.rejects(
    readApiPayload(
      new Response(
        JSON.stringify({ error: "PDFs must be 10 MB or smaller", code: "PAYLOAD_TOO_LARGE" }),
        {
          status: 413,
        },
      ),
    ),
    /PDF doit peser 10 Mo ou moins/i,
  );
  await assert.rejects(
    readApiPayload(new Response(JSON.stringify({ error: "Choose a PDF file" }), { status: 400 })),
    /Choisissez un fichier PDF/i,
  );
  await assert.rejects(
    readApiPayload(
      new Response(
        JSON.stringify({
          error: "Configure a model and provider API key, or a valid AG-UI endpoint, to start chat",
          code: "SERVICE_UNAVAILABLE",
        }),
        { status: 503 },
      ),
    ),
    /Vérifiez le fournisseur et sa configuration dans Applications/i,
  );
});

test("plain-text and HTML failures stay readable instead of a JSON parse error", async () => {
  for (const [status, body] of [
    [404, "404 Not Found"],
    [502, "<html><body>Bad Gateway</body></html>"],
  ] as const) {
    const error = await readApiPayload(new Response(body, { status })).catch((e: unknown) => e);
    assert.ok(error instanceof Error);
    assert.equal(
      error.message,
      status === 404
        ? "L’élément demandé est introuvable. Actualisez la page puis réessayez."
        : "Un service externe n’a pas répondu correctement. Vérifiez la connexion puis réessayez.",
    );
    assert.equal(error instanceof SyntaxError, false);
    assert.doesNotMatch(error.message, /Unexpected|JSON/i);
  }
});

test("a caller fallback covers error bodies without a message", async () => {
  await assert.rejects(
    readApiPayload(
      new Response(JSON.stringify({}), { status: 500 }),
      "Could not open your workspace.",
    ),
    /Could not open your workspace\./,
  );
  await assert.rejects(
    readApiPayload(
      new Response("<html>down</html>", { status: 503 }),
      "Could not open your workspace.",
    ),
    /Could not open your workspace\./,
  );
});

test("successful responses without a readable body fail clearly", async () => {
  await assert.rejects(
    readApiPayload(new Response(null, { status: 204 })),
    /réponse illisible \(204\)/,
  );
  await assert.rejects(readApiPayload(new Response("OK", { status: 200 })), /réponse illisible/);
});

test("network failures are localized while intentional aborts remain aborts", async () => {
  await assert.rejects(
    fetchApiResponse("/api/workspace", undefined, async () => {
      throw new TypeError("Failed to fetch");
    }),
    /Impossible de contacter le serveur Alineo/i,
  );
  const aborted = new Error("Request was aborted");
  aborted.name = "AbortError";
  await assert.rejects(
    fetchApiResponse("/api/workspace", undefined, async () => {
      throw aborted;
    }),
    (error: unknown) => error === aborted,
  );
});
