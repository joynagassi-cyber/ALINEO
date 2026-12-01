import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { type FocusTimerState, normalizeFocusTimerState } from "./focus-timer";

const STORAGE_KEY_PREFIX = "alineo.focus-timer.v1";
const LEGACY_FILE_NAME = "alineo-focus-timer.json";
let pendingWrite: Promise<void> = Promise.resolve();

function sanitizeScope(scope: string): string {
  const normalized = scope
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return normalized || "default";
}

export function focusStorageKey(scope: string): string {
  return `${STORAGE_KEY_PREFIX}.${sanitizeScope(scope)}`;
}

function focusFileName(scope: string): string {
  return `alineo-focus-timer-${sanitizeScope(scope)}.json`;
}

export async function loadFocusTimerState(scope = "default"): Promise<FocusTimerState | undefined> {
  await pendingWrite.catch(() => {});
  const key = focusStorageKey(scope);
  try {
    let raw: string | null = null;
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") raw = window.localStorage.getItem(key);
    } else if (FileSystem.documentDirectory) {
      const path = `${FileSystem.documentDirectory}${focusFileName(scope)}`;
      if (await FileSystem.getInfoAsync(path).then((info) => info.exists)) {
        raw = await FileSystem.readAsStringAsync(path);
      }
    }
    return raw ? normalizeFocusTimerState(JSON.parse(raw) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

export function saveFocusTimerState(state: FocusTimerState, scope = "default"): Promise<void> {
  const key = focusStorageKey(scope);
  const fileName = focusFileName(scope);
  const payload = JSON.stringify(state);
  pendingWrite = pendingWrite
    .catch(() => {})
    .then(async () => {
      if (Platform.OS === "web") {
        if (typeof window !== "undefined") window.localStorage.setItem(key, payload);
        return;
      }
      if (FileSystem.documentDirectory) {
        await FileSystem.writeAsStringAsync(`${FileSystem.documentDirectory}${fileName}`, payload);
      }
    });
  return pendingWrite;
}

/** Checks whether pre-scoping legacy Focus data exists on this device without attributing it to any account. */
export async function hasLegacyFocusTimerState(): Promise<boolean> {
  try {
    if (Platform.OS === "web") {
      return (
        typeof window !== "undefined" && Boolean(window.localStorage.getItem(STORAGE_KEY_PREFIX))
      );
    }
    if (FileSystem.documentDirectory) {
      const info = await FileSystem.getInfoAsync(
        `${FileSystem.documentDirectory}${LEGACY_FILE_NAME}`,
      );
      return info.exists;
    }
    return false;
  } catch {
    return false;
  }
}

/** Explicitly imports legacy Focus data into the chosen account scope and removes the legacy key. */
export async function importLegacyFocusTimerState(
  scope: string,
): Promise<FocusTimerState | undefined> {
  try {
    let raw: string | null = null;
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") raw = window.localStorage.getItem(STORAGE_KEY_PREFIX);
    } else if (FileSystem.documentDirectory) {
      const legacyPath = `${FileSystem.documentDirectory}${LEGACY_FILE_NAME}`;
      if (await FileSystem.getInfoAsync(legacyPath).then((info) => info.exists)) {
        raw = await FileSystem.readAsStringAsync(legacyPath);
      }
    }
    if (!raw) return undefined;
    const restored = normalizeFocusTimerState(JSON.parse(raw) as unknown);
    await saveFocusTimerState(restored, scope);
    await discardLegacyFocusTimerState();
    return restored;
  } catch {
    return undefined;
  }
}

/** Discards unowned legacy Focus data without attributing it to any account. */
export async function discardLegacyFocusTimerState(): Promise<void> {
  try {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") window.localStorage.removeItem(STORAGE_KEY_PREFIX);
      return;
    }
    if (FileSystem.documentDirectory) {
      await FileSystem.deleteAsync(`${FileSystem.documentDirectory}${LEGACY_FILE_NAME}`, {
        idempotent: true,
      });
    }
  } catch {
    // Ignore storage cleanup errors.
  }
}
