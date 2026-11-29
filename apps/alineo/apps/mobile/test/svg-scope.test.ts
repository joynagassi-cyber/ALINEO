import assert from "node:assert/strict";
import { test } from "node:test";
import { scopeSvgIds } from "../src/svg-scope";

test("inline SVG fragment IDs and references are scoped per rendered icon", () => {
  const source =
    '<svg aria-labelledby="label"><title id="label">Brand</title><defs><linearGradient id="tone"><stop stop-color="#fff"/></linearGradient><clipPath id="clip"><path d="M0 0h1v1H0z"/></clipPath></defs><path fill="url(#tone)" clip-path="url(\'#clip\')"/><use xlink:href="#label"/></svg>';
  const gmail = scopeSvgIds(source, "gmail-one");
  const drive = scopeSvgIds(source, "drive-two");

  assert.match(gmail, /id="gmail-one-label"/);
  assert.match(gmail, /aria-labelledby="gmail-one-label"/);
  assert.match(gmail, /fill="url\(#gmail-one-tone\)"/);
  assert.match(gmail, /clip-path="url\('#gmail-one-clip'\)"/);
  assert.match(gmail, /xlink:href="#gmail-one-label"/);
  assert.match(drive, /id="drive-two-label"/);
  assert.match(drive, /fill="url\(#drive-two-tone\)"/);
  assert.notEqual(gmail.match(/id="[^"]+"/)?.[0], drive.match(/id="[^"]+"/)?.[0]);
});

test("SVGs without fragment IDs are left unchanged", () => {
  const source = '<svg viewBox="0 0 24 24"><path fill="#4285f4" d="M0 0h24v24H0z"/></svg>';
  assert.equal(scopeSvgIds(source, "simple-icon"), source);
});
