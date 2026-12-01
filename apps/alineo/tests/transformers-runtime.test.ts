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

test("onnx-proto and onnxruntime-web execute a 384-dim ONNX inference under protobufjs 7", async () => {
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

  const dims = 384;
  const FLOAT_TENSOR_TYPE = 1;
  const tensorType = {
    tensorType: {
      elemType: FLOAT_TENSOR_TYPE,
      shape: { dim: [{ dimValue: 1 }, { dimValue: dims }] },
    },
  };
  const model = onnx.ModelProto.create({
    irVersion: 7,
    opsetImport: [{ domain: "", version: 13 }],
    producerName: "alineo-test",
    graph: {
      name: "embedding-identity",
      input: [{ name: "x", type: tensorType }],
      output: [{ name: "y", type: tensorType }],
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
  assert.equal(decoded.graph?.node?.[0]?.opType, "Identity");

  const ort = (await import(ortWebPath)) as {
    InferenceSession: {
      create: (
        buffer: Uint8Array,
        options?: { executionProviders?: string[] },
      ) => Promise<{
        run: (feeds: Record<string, unknown>) => Promise<Record<string, { data: Float32Array }>>;
      }>;
    };
    Tensor: new (type: string, data: Float32Array, dims: number[]) => unknown;
  };
  const session = await ort.InferenceSession.create(encoded, { executionProviders: ["wasm"] });
  const inputData = Float32Array.from({ length: dims }, (_, i) => (i + 1) / dims);
  const outputs = await session.run({ x: new ort.Tensor("float32", inputData, [1, dims]) });
  const embedding = outputs.y?.data;
  assert.ok(embedding instanceof Float32Array);
  assert.equal(embedding.length, dims);
  assert.ok(embedding.every((value) => Number.isFinite(value)));
  assert.ok(Math.abs((embedding[0] ?? 0) - 1 / dims) < 1e-6);
});
