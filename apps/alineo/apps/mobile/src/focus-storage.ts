import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { type FocusTimerState, normalizeFocusTimerState } from "./focus-timer";

const STORAGE_KEY = "alineo.focus-timer.v1";
const FILE_NAME = "alineo-focus-timer.json";
let pendingWrite: Promise<void> = Promise.resolve();

export async function loadFocusTimerState(): Promise<FocusTimerState | undefined> {
  await pendingWrite.catch(() => {});
  try {
    let raw: string | null = null;
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") raw = window.localStorage.getItem(STORAGE_KEY);
    } else if (FileSystem.documentDirectory) {
      const path = `${FileSystem.documentDirectory}${FILE_NAME}`;
      if (await FileSystem.getInfoAsync(path).then((info) => info.exists)) {
        raw = await FileSystem.readAsStringAsync(path);
      }
    }
    return raw ? normalizeFocusTimerState(JSON.parse(raw) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

export function saveFocusTimerState(state: FocusTimerState): Promise<void> {
  const payload = JSON.stringify(state);
  pendingWrite = pendingWrite
    .catch(() => {})
    .then(async () => {
      if (Platform.OS === "web") {
        if (typeof window !== "undefined") window.localStorage.setItem(STORAGE_KEY, payload);
        return;
      }
      if (FileSystem.documentDirectory) {
        await FileSystem.writeAsStringAsync(`${FileSystem.documentDirectory}${FILE_NAME}`, payload);
      }
    });
  return pendingWrite;
}
