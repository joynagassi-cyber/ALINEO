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

test("onnx-proto encodes and decodes an ONNX ModelProto under protobufjs 7", async () => {
  const requireFromTransformers = createRequire(import.meta.resolve("@xenova/transformers"));
  const ortWebPath = requireFromTransformers.resolve("onnxruntime-web");
  const requireFromOrt = createRequire(ortWebPath);
  const { onnx } = requireFromOrt("onnx-proto") as {
    onnx: {
      ModelProto: {
        create: (props: Record<string, unknown>) => unknown;
        encode: (message: unknown) => { finish: () => Uint8Array };
        decode: (bytes: Uint8Array) => {
          irVersion: number | { toNumber: () => number };
          producerName: string;
          graph?: { name: string; node?: Array<{ opType: string; name: string }> };
        };
      };
    };
  };

  const model = onnx.ModelProto.create({
    irVersion: 7,
    producerName: "alineo-test",
    graph: {
      name: "identity-graph",
      node: [{ opType: "Identity", name: "id_0", input: ["x"], output: ["y"] }],
    },
  });
  const encoded = onnx.ModelProto.encode(model).finish();
  assert.ok(encoded instanceof Uint8Array && encoded.byteLength > 0);

  const decoded = onnx.ModelProto.decode(encoded);
  const irVersion =
    typeof decoded.irVersion === "number" ? decoded.irVersion : decoded.irVersion.toNumber();
  assert.equal(irVersion, 7);
  assert.equal(decoded.producerName, "alineo-test");
  assert.equal(decoded.graph?.name, "identity-graph");
  assert.equal(decoded.graph?.node?.[0]?.opType, "Identity");
});
