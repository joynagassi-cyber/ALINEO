import assert from "node:assert/strict";
import { test } from "node:test";
import {
  agnesDarkSvg,
  agnesLightSvg,
  zenmuxDarkSvg,
  zenmuxLightSvg,
} from "../src/model-provider-logos.ts";

test("Agnes and ZenMux provider marks have theme-appropriate source variants", () => {
  for (const svg of [agnesDarkSvg, agnesLightSvg, zenmuxDarkSvg, zenmuxLightSvg]) {
    assert.match(svg, /^<svg\b/);
    assert.match(svg, /<path\b/);
  }
  assert.match(agnesDarkSvg, /fill="black"/);
  assert.match(agnesLightSvg, /fill="white"/);
  assert.match(zenmuxDarkSvg, /fill="black"/);
  assert.match(zenmuxLightSvg, /fill="white"/);
});
