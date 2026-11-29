import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { VisionRoutine } from "../../../packages/domain/src";
import {
  buildVisionReminderPlan,
  maxScheduledVisionReminders,
  reconcileVisionReminders,
  visionReminderIdentifierPrefix,
} from "./vision-reminders";

export interface VisionNotificationSyncResult {
  supported: boolean;
  permission: "granted" | "denied" | "undetermined" | "unsupported";
  scheduled: number;
  total: number;
  deferred: number;
  failed: number;
}

const androidChannelId = "vision-reminders";
let notificationQueue: Promise<void> = Promise.resolve();

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/** Reconcile local reminders with the user's current Vision routines and device permission. */
export function synchronizeVisionNotifications(
  routines: VisionRoutine[],
): Promise<VisionNotificationSyncResult> {
  return enqueue(() => synchronize(routines, false));
}

/** Ask only after an explicit user action, then reconcile reminders if permission is granted. */
export function requestVisionNotificationPermission(
  routines: VisionRoutine[],
): Promise<VisionNotificationSyncResult> {
  return enqueue(() => synchronize(routines, true));
}

function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = notificationQueue.catch(() => undefined).then(operation);
  notificationQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function synchronize(
  routines: VisionRoutine[],
  requestPermission: boolean,
): Promise<VisionNotificationSyncResult> {
  if (Platform.OS === "web") {
    return {
      supported: false,
      permission: "unsupported",
      scheduled: 0,
      total: 0,
      deferred: 0,
      failed: 0,
    };
  }

  const permission = requestPermission
    ? await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: false, allowSound: true },
        android: {},
      })
    : await Notifications.getPermissionsAsync();
  const granted =
    permission.granted ||
    permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  const permissionState = granted
    ? "granted"
    : permission.status === "undetermined" || permission.canAskAgain
      ? "undetermined"
      : "denied";
  const plan = buildVisionReminderPlan(routines, new Date(), maxScheduledVisionReminders);
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const existing = scheduled
    .filter((notification) => notification.identifier.startsWith(visionReminderIdentifierPrefix))
    .map((notification) => ({
      identifier: notification.identifier,
      fingerprint:
        typeof notification.content.data?.fingerprint === "string"
          ? notification.content.data.fingerprint
          : undefined,
    }));
  const reconciliation = reconcileVisionReminders(existing, granted ? plan.reminders : []);
  for (const identifier of reconciliation.cancel) {
    await Notifications.cancelScheduledNotificationAsync(identifier);
  }

  let failed = 0;
  const kept = granted ? plan.reminders.length - reconciliation.schedule.length : 0;
  if (granted && reconciliation.schedule.length > 0) {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(androidChannelId, {
        name: "Alineo · Vision",
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 180, 100, 180],
        lightColor: "#0B6B57",
      });
    }
    for (const reminder of reconciliation.schedule) {
      try {
        const trigger: Notifications.WeeklyTriggerInput = {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: reminder.weekday,
          hour: reminder.hour,
          minute: reminder.minute,
          ...(Platform.OS === "android" ? { channelId: androidChannelId } : {}),
        };
        await Notifications.scheduleNotificationAsync({
          identifier: reminder.identifier,
          content: {
            title: reminder.title,
            body: reminder.body,
            data: {
              scope: "vision",
              routineId: reminder.routineId,
              fingerprint: reminder.fingerprint,
            },
            sound: "default",
            color: "#0B6B57",
          },
          trigger,
        });
      } catch {
        failed += 1;
      }
    }
  }

  return {
    supported: true,
    permission: permissionState,
    scheduled: kept + reconciliation.schedule.length - failed,
    total: plan.total,
    deferred: plan.deferred,
    failed,
  };
}
