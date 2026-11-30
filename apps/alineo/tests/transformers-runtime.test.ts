import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

test("Transformers and its native sharp backend load and process a local image", async () => {
  const transformers = await import("@xenova/transformers");
  assert.equal(typeof transformers.pipeline, "function");

  const requireFromTransformers = createRequire(import.meta.resolve("@xenova/transformers"));
  const sharp = requireFromTransformers("sharp");
  const image = await sharp({
    create: { width: 1, height: 1, channels: 3, background: "#123456" },
  })
    .png()
    .toBuffer();

  assert.ok(Buffer.isBuffer(image));
  assert.ok(image.length > 0);
});
