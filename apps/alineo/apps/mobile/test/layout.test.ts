import assert from "node:assert/strict";
import test from "node:test";
import { getLayoutMode } from "../src/layout-mode.ts";

test("getLayoutMode respects all requested breakpoint edges", () => {
  assert.equal(getLayoutMode(639), "phone");
  assert.equal(getLayoutMode(640), "tablet");
  assert.equal(getLayoutMode(1023), "tablet");
  assert.equal(getLayoutMode(1024), "desktop");
  assert.equal(getLayoutMode(1439), "desktop");
  assert.equal(getLayoutMode(1440), "wide");
});

test("getLayoutMode safely handles invalid and extreme widths", () => {
  assert.equal(getLayoutMode(0), "phone");
  assert.equal(getLayoutMode(-1), "phone");
  assert.equal(getLayoutMode(Number.NaN), "phone");
  assert.equal(getLayoutMode(Number.POSITIVE_INFINITY), "phone");
  assert.equal(getLayoutMode(Number.MAX_SAFE_INTEGER), "wide");
});
