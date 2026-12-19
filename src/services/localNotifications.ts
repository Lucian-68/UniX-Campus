import { Capacitor, type PermissionState, type PluginListenerHandle } from "@capacitor/core";
import {
  LocalNotifications,
  type ActionPerformed,
  type Channel,
  type PermissionStatus,
  type LocalNotificationSchema,
} from "@capacitor/local-notifications";
import {
  buildNotificationSchedule,
  type NotificationScheduleItem,
  type ScheduledCourse,
  type ScheduledTask,
  type NotificationKind,
} from "./notificationSchedule";

export const NOTIFICATION_GROUP = "unix";
export const COURSE_CHANNEL_ID = "unix-courses";
export const TASK_CHANNEL_ID = "unix-tasks";

const MANAGED_MARKER = "unix.local.v1";

export type NotificationPermission = {
  supported: boolean;
  display: PermissionState | "unsupported";
  granted: boolean;
};

export type NotificationActionPayload = {
  kind: NotificationKind;
  courseId?: string;
  occurrenceDate?: string;
  phase?: "before" | "ongoing";
  taskId?: string;
  nodeId?: string;
  actionId: string;
  notificationId: number;
};

export type NotificationSyncInput = {
  courses: ScheduledCourse[];
  tasks: ScheduledTask[];
  semesterStart: string;
  enabled?: boolean;
  now?: Date;
};

export type NotificationSyncStatus =
  | "scheduled"
  | "disabled"
  | "unsupported"
  | "denied"
  | "error";

export type NotificationSyncResult = {
  status: NotificationSyncStatus;
  supported: boolean;
  permission: NotificationPermission;
  scheduled: number;
  cancelled: number;
  error?: unknown;
};

let actionHandle: PluginListenerHandle | null = null;
let actionCallback: ((payload: NotificationActionPayload) => void) | null = null;
let actionRegistration: Promise<PluginListenerHandle | null> | null = null;
let syncQueue: Promise<NotificationSyncResult> = Promise.resolve({
  status: "unsupported",
  supported: false,
  permission: { supported: false, display: "unsupported", granted: false },
  scheduled: 0,
  cancelled: 0,
});

function isNative() {
  return Capacitor.isNativePlatform();
}

function unsupportedPermission(): NotificationPermission {
  return { supported: false, display: "unsupported", granted: false };
}

function toPermissionStatus(status: PermissionStatus): NotificationPermission {
  return {
    supported: true,
    display: status.display,
    granted: status.display === "granted",
  };
}

/** Check Android/iOS notification permission without prompting the user. */
export async function checkNotificationPermission(): Promise<NotificationPermission> {
  if (!isNative()) return unsupportedPermission();
  try {
    return toPermissionStatus(await LocalNotifications.checkPermissions());
  } catch {
    return { supported: true, display: "denied", granted: false };
  }
}

/** Request permission only after an explicit user action in the UI. */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!isNative()) return unsupportedPermission();
  try {
    return toPermissionStatus(await LocalNotifications.requestPermissions());
  } catch {
    return { supported: true, display: "denied", granted: false };
  }
}

/**
 * The Local Notifications plugin intentionally does not expose the Android
 * application notification-settings intent. Keep this helper safe for web and
 * older plugin versions; the profile UI can fall back to its own instructions
 * when it returns false.
 */
export async function openNotificationSettings(): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const open = (globalThis as { open?: (url?: string, target?: string) => unknown }).open;
    if (typeof open === "function") {
      open("app-settings:", "_system");
      return true;
    }
  } catch {
    // The browser/WebView may reject non-http schemes. This is best effort.
  }
  return false;
}

const notificationChannels: Channel[] = [
  {
    id: COURSE_CHANNEL_ID,
    name: "UniX 课程",
    description: "课程开始前和上课中的提醒",
    // Importance 4 provides Android heads-up presentation. Sound and vibration
    // are deliberately omitted/disabled so these reminders stay silent.
    importance: 4,
    visibility: 1,
    vibration: false,
    lights: false,
  },
  {
    id: TASK_CHANNEL_ID,
    name: "UniX 待处理事项",
    description: "待处理事项节点截止提醒",
    importance: 4,
    visibility: 1,
    vibration: false,
    lights: false,
  },
];

export async function ensureNotificationChannels(): Promise<boolean> {
  if (!isNative()) return false;
  try {
    for (const channel of notificationChannels) {
      await LocalNotifications.createChannel(channel);
    }
    return true;
  } catch {
    return false;
  }
}

function isManaged(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  return (value as { managed?: unknown }).managed === MANAGED_MARKER;
}

async function findManagedIds(): Promise<number[]> {
  const ids = new Set<number>();
  try {
    const all = await LocalNotifications.getAll();
    for (const notification of all.notifications) {
      if (isManaged(notification.extra)) ids.add(notification.id);
    }
    return [...ids];
  } catch {
    // Older plugin versions expose separate methods; fall back gracefully.
  }
  try {
    const [pending, delivered] = await Promise.all([
      LocalNotifications.getPending(),
      LocalNotifications.getDeliveredNotifications(),
    ]);
    for (const notification of pending.notifications) {
      if (isManaged(notification.extra)) ids.add(notification.id);
    }
    for (const notification of delivered.notifications) {
      if (isManaged(notification.extra)) ids.add(notification.id);
    }
  } catch {
    // No notification state is available; the next schedule can still proceed.
  }
  return [...ids];
}

async function cancelManagedNotifications(options: { removeDelivered?: boolean } = {}): Promise<number> {
  if (!isNative()) return 0;
  const removeDelivered = options.removeDelivered ?? true;
  const ids = await findManagedIds();
  if (!ids.length) return 0;
  const descriptors = ids.map((id) => ({ id }));
  try {
    await LocalNotifications.cancel({ notifications: descriptors });
  } catch {
    // Delivered notifications may not be cancellable on older plugin versions.
  }
  if (removeDelivered) {
    try {
      await LocalNotifications.removeDeliveredNotificationsById({ ids });
    } catch {
      try {
        const delivered = await LocalNotifications.getDeliveredNotifications();
        const matching = delivered.notifications.filter((notification) => ids.includes(notification.id));
        if (matching.length) {
          await LocalNotifications.removeDeliveredNotifications({ notifications: matching });
        }
      } catch {
        // Best effort; stale delivered entries are harmless and are reconciled on resume.
      }
    }
  }
  return ids.length;
}

function toNotification(item: NotificationScheduleItem): LocalNotificationSchema {
  const extra =
    item.kind === "course"
      ? {
          managed: MANAGED_MARKER,
          kind: "course" as const,
          courseId: item.courseId,
          occurrenceDate: item.occurrenceDate,
          phase: item.phase,
        }
      : {
          managed: MANAGED_MARKER,
          kind: "task" as const,
          taskId: item.taskId,
          nodeId: item.nodeId,
        };
  const channelId = item.kind === "course" ? COURSE_CHANNEL_ID : TASK_CHANNEL_ID;
  const notification: LocalNotificationSchema = {
    id: item.id,
    title: item.title,
    body: item.body,
    largeBody: item.kind === "task" ? item.inboxList.join("\n") : item.body,
    summaryText: "UniX",
    group: NOTIFICATION_GROUP,
    channelId,
    extra,
    inboxList: item.kind === "task" ? item.inboxList : undefined,
    autoCancel: false,
    ongoing: false,
    foreground: true,
    // Keep Android scheduling inexact so we never trigger the exact-alarm flow.
    isExactNotification: false,
    schedule: { at: item.at },
  };
  return notification;
}

async function syncNativeNotificationsNow(input: NotificationSyncInput): Promise<NotificationSyncResult> {
  const permission = await checkNotificationPermission();
  if (!permission.supported) {
    return {
      status: "unsupported",
      supported: false,
      permission,
      scheduled: 0,
      cancelled: 0,
    };
  }

  const cancelled = await cancelManagedNotifications({ removeDelivered: !input.enabled });
  if (!input.enabled) {
    return {
      status: "disabled",
      supported: true,
      permission,
      scheduled: 0,
      cancelled,
    };
  }
  if (!permission.granted) {
    return {
      status: "denied",
      supported: true,
      permission,
      scheduled: 0,
      cancelled,
    };
  }

  try {
    await ensureNotificationChannels();
    const items = buildNotificationSchedule(
      input.courses,
      input.tasks,
      input.semesterStart,
      input.now ?? new Date(),
    );
    if (!items.length) {
      return {
        status: "scheduled",
        supported: true,
        permission,
        scheduled: 0,
        cancelled,
      };
    }
    await LocalNotifications.schedule({ notifications: items.map(toNotification) });
    return {
      status: "scheduled",
      supported: true,
      permission,
      scheduled: items.length,
      cancelled,
    };
  } catch (error) {
    return {
      status: "error",
      supported: true,
      permission,
      scheduled: 0,
      cancelled,
      error,
    };
  }
}

/**
 * Reconcile all managed notifications. Calls are serialized so a rapid edit
 * cannot let an older schedule finish after the newest one.
 */
export function syncNativeNotifications(input: NotificationSyncInput): Promise<NotificationSyncResult> {
  syncQueue = syncQueue
    .catch(() => ({
      status: "error" as const,
      supported: isNative(),
      permission: isNative()
        ? { supported: true, display: "denied" as PermissionState, granted: false }
        : unsupportedPermission(),
      scheduled: 0,
      cancelled: 0,
    }))
    .then(() => syncNativeNotificationsNow(input));
  return syncQueue;
}

/** Cancel only notifications owned by UniX; does not touch other app alerts. */
export async function cancelManagedNativeNotifications(): Promise<number> {
  return cancelManagedNotifications();
}

function parseAction(action: ActionPerformed): NotificationActionPayload | null {
  const extra = action.notification.extra;
  if (!isManaged(extra) || !extra || typeof extra !== "object") return null;
  const data = extra as Record<string, unknown>;
  if (data.kind !== "course" && data.kind !== "task") return null;
  return {
    kind: data.kind,
    courseId: typeof data.courseId === "string" ? data.courseId : undefined,
    occurrenceDate: typeof data.occurrenceDate === "string" ? data.occurrenceDate : undefined,
    phase: data.phase === "before" || data.phase === "ongoing" ? data.phase : undefined,
    taskId: typeof data.taskId === "string" ? data.taskId : undefined,
    nodeId: typeof data.nodeId === "string" ? data.nodeId : undefined,
    actionId: action.actionId,
    notificationId: action.notification.id,
  };
}

/** Register one app-level callback for native notification taps. */
export async function registerNotificationActionListener(
  callback: (payload: NotificationActionPayload) => void,
): Promise<() => Promise<void>> {
  actionCallback = callback;
  if (!isNative()) return async () => undefined;
  if (!actionRegistration) {
    actionRegistration = LocalNotifications.addListener(
      "localNotificationActionPerformed",
      (action) => {
        const payload = parseAction(action);
        if (payload) actionCallback?.(payload);
      },
    )
      .then((handle) => {
        actionHandle = handle;
        return handle;
      })
      .catch((error) => {
        actionRegistration = null;
        throw error;
      });
  }
  await actionRegistration;
  return async () => {
    actionCallback = null;
  };
}

export async function removeNotificationActionListener(): Promise<void> {
  actionCallback = null;
  if (actionHandle) {
    await actionHandle.remove();
  }
  actionHandle = null;
  actionRegistration = null;
}

// Alias with a shorter name for call sites that prefer an add/remove pattern.
export const addNotificationActionListener = registerNotificationActionListener;

