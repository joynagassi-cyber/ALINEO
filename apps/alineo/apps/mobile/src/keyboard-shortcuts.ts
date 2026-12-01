export interface ShortcutEventLike {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
}

export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  const tagName = element.tagName?.toLowerCase();
  if (tagName === "input" || tagName === "textarea" || tagName === "select") return true;
  if (element.isContentEditable) return true;
  if (element.getAttribute?.("role") === "textbox") return true;
  return Boolean(element.closest?.('[contenteditable="true"], [role="textbox"]'));
}

export function isCommandPaletteShortcut(event: ShortcutEventLike): boolean {
  return (
    (event.metaKey || event.ctrlKey) === true && !event.altKey && event.key.toLowerCase() === "k"
  );
}

export function isShortcutHelpShortcut(event: ShortcutEventLike): boolean {
  return event.key === "?" && !event.metaKey && !event.ctrlKey && !event.altKey;
}
