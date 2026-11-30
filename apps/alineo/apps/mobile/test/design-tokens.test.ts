import assert from "node:assert/strict";
import test from "node:test";
import { contrastRatio, focusTokens, getThemeTokens, layoutTokens } from "../src/design-tokens.ts";

function compositeForegroundOverBackground(foreground: string, background: string) {
  const rgba = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(foreground);
  if (!rgba) return foreground;
  const bg = background.replace(/^#/, "");
  const channels = [0, 2, 4].map((offset) => Number.parseInt(bg.slice(offset, offset + 2), 16));
  const alpha = Number(rgba[4]);
  return `#${[1, 2, 3]
    .map((channel, index) =>
      Math.round(Number(rgba[channel]) * alpha + channels[index] * (1 - alpha))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

test("inset layout tokens match the requested structure", () => {
  assert.equal(layoutTokens.panelRadius, 16);
  assert.equal(layoutTokens.panelGap, 10);
  assert.equal(layoutTokens.cardRadius, 14);
  assert.equal(layoutTokens.mobileNavRadius, 22);
  assert.equal(layoutTokens.mobileNavMargin, 16);
  assert.equal(layoutTokens.mobileNavBottom, 24);
  assert.equal(layoutTokens.desktopOrbSize, 68);
  assert.equal(layoutTokens.mobileOrbSize, 56);
  assert.equal(layoutTokens.mobileOrbGap, 12);
  assert.equal(layoutTokens.minTouchTarget, 48);
});

test("light and dark palettes keep body and secondary text at 4.5:1", () => {
  for (const scheme of ["light", "dark"] as const) {
    const theme = getThemeTokens({ scheme, glass: false });
    const surfaces = [
      theme.shellBg,
      theme.panelBg,
      theme.cardBg,
      theme.raised,
      theme.navActiveMobileBg,
      theme.accent,
      theme.sky,
      theme.green,
      theme.lavender,
      theme.orange,
      theme.errorSurface,
      theme.disabled,
    ];
    for (const background of surfaces) {
      assert.ok(
        contrastRatio(theme.text, background) >= 4.5,
        `${scheme} body text fails on ${background}`,
      );
      assert.ok(
        contrastRatio(theme.muted, background) >= 4.5,
        `${scheme} secondary text fails on ${background}`,
      );
    }
    for (const background of [
      theme.panelBg,
      theme.cardBg,
      theme.accent,
      theme.sky,
      theme.navActiveMobileBg,
    ])
      assert.ok(contrastRatio(theme.accentDark, background) >= 4.5);
    assert.ok(contrastRatio(theme.navActiveText, theme.navActiveBg) >= 4.5);
    for (const background of [theme.errorSurface, theme.cardBg])
      assert.ok(contrastRatio(theme.danger, background) >= 4.5);
    for (const background of [theme.panelBg, theme.cardBg, theme.orange])
      assert.ok(contrastRatio(theme.warning, background) >= 4.5);
    for (const background of [theme.panelBg, theme.cardBg]) {
      assert.ok(contrastRatio(theme.focus, background) >= 3);
      assert.ok(contrastRatio(theme.control, background) >= 3);
    }
  }
});

test("glass surfaces remain readable after compositing over both shell palettes", () => {
  for (const scheme of ["light", "dark"] as const) {
    const theme = getThemeTokens({ scheme, glass: true });
    const panel = compositeForegroundOverBackground(theme.panelBg, theme.shellBg);
    const card = compositeForegroundOverBackground(theme.cardBg, panel);
    for (const surface of [panel, card]) {
      assert.ok(
        contrastRatio(theme.text, surface) >= 4.5,
        `${scheme} glass text fails on ${surface}`,
      );
      assert.ok(
        contrastRatio(theme.muted, surface) >= 4.5,
        `${scheme} glass muted text fails on ${surface}`,
      );
      assert.ok(
        contrastRatio(theme.accentDark, surface) >= 4.5,
        `${scheme} glass accent text fails on ${surface}`,
      );
    }
    assert.ok(contrastRatio(theme.accentDark, theme.navActiveMobileBg) >= 4.5);
  }
});

test("Focus immersion tokens keep text readable over bright image crops and widget surfaces", () => {
  const modalSurface = compositeForegroundOverBackground(focusTokens.overlay, "#FFFFFF");
  const cardSurface = compositeForegroundOverBackground(focusTokens.cardOverlay, "#FFFFFF");
  for (const surface of [modalSurface, cardSurface]) {
    assert.ok(contrastRatio(focusTokens.text, surface) >= 7, `Focus title fails on ${surface}`);
    assert.ok(
      contrastRatio(focusTokens.textMuted, surface) >= 4.5,
      `Focus supporting text fails on ${surface}`,
    );
    assert.ok(
      contrastRatio(focusTokens.accent, surface) >= 4.5,
      `Focus accent fails on ${surface}`,
    );
    assert.ok(contrastRatio(focusTokens.focusRing, surface) >= 3);
  }
  for (const surface of [
    focusTokens.widgetCanvas,
    focusTokens.widgetGlow,
    focusTokens.widgetSurface,
    focusTokens.widgetTrack,
  ]) {
    for (const foreground of [
      focusTokens.widgetText,
      focusTokens.widgetMuted,
      focusTokens.widgetSubtle,
      focusTokens.widgetAccent,
    ])
      assert.ok(
        contrastRatio(foreground, surface) >= 4.5,
        `Detached Focus widget text ${foreground} fails on ${surface}`,
      );
  }
  assert.ok(contrastRatio(focusTokens.widgetAccentText, focusTokens.widgetAccent) >= 4.5);
  assert.equal(focusTokens.canvas, "#0B1110");
});
