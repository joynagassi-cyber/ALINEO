import assert from "node:assert/strict";
import test from "node:test";
import {
  isCommandPaletteShortcut,
  isEditableTarget,
  isShortcutHelpShortcut,
} from "../src/keyboard-shortcuts.ts";

test("global shortcuts are recognized with their expected modifiers", () => {
  assert.equal(isCommandPaletteShortcut({ key: "k", ctrlKey: true }), true);
  assert.equal(isCommandPaletteShortcut({ key: "K", metaKey: true }), true);
  assert.equal(isCommandPaletteShortcut({ key: "k", ctrlKey: true, altKey: true }), false);
  assert.equal(isCommandPaletteShortcut({ key: "k" }), false);
  assert.equal(isShortcutHelpShortcut({ key: "?" }), true);
  assert.equal(isShortcutHelpShortcut({ key: "?", ctrlKey: true }), false);
});

test("shortcuts are suppressed in editable browser targets", () => {
  assert.equal(isEditableTarget({ tagName: "INPUT" }), true);
  assert.equal(isEditableTarget({ tagName: "TEXTAREA" }), true);
  assert.equal(isEditableTarget({ tagName: "SELECT" }), true);
  assert.equal(isEditableTarget({ isContentEditable: true }), true);
  assert.equal(
    isEditableTarget({ getAttribute: (name: string) => (name === "role" ? "textbox" : null) }),
    true,
  );
  assert.equal(isEditableTarget({ tagName: "BUTTON" }), false);
  assert.equal(isEditableTarget(null), false);
});
