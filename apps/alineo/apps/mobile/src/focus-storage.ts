import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { type FocusTimerState, normalizeFocusTimerState } from "./focus-timer";

const STORAGE_KEY_PREFIX = "alineo.focus-timer.v1";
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
