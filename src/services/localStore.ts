/**
 * Small, versioned persistence layer for durable workspace data.
 *
 * The UI owns the actual domain types, so this module intentionally keeps the
 * four collection types generic. That lets the store validate the envelope
 * without importing React components or creating a second domain model.
 */

// v2: first-run workspaces no longer start from demo seed data. Stored v1
// workspaces are migrated instead of discarded so user-added courses survive.
export const WORKSPACE_STORAGE_VERSION = 2 as const;

/** IDs that only ever existed in the removed demo seed data. */
const LEGACY_SEED_IDS = new Set([
  "course-1", "course-2", "course-3", "course-4",
  "material-1", "material-2", "material-3", "material-4",
  "folder-course", "folder-notice", "folder-personal",
  "task-1", "task-2", "task-3",
]);

export type WorkspaceData<
  Course = unknown,
  Material = unknown,
  Folder = unknown,
  Task = unknown,
> = {
  courses: Course[];
  materials: Material[];
  folders: Folder[];
  tasks: Task[];
  semesterStart: string;
  notificationOn: boolean;
};

export type WorkspaceEnvelope<T extends WorkspaceData = WorkspaceData> = {
  version: typeof WORKSPACE_STORAGE_VERSION;
  userId: string;
  savedAt: string;
  hydrated: true;
  data: T;
};

const STORAGE_PREFIX = "unix.local.v1:";

function storageKey(userId: string) {
  // encodeURIComponent keeps account ids from colliding with the key prefix.
  return `${STORAGE_PREFIX}${encodeURIComponent(String(userId).trim())}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isWorkspaceData(value: unknown): value is WorkspaceData {
  if (!isRecord(value)) return false;
  return (
    Array.isArray(value.courses) &&
    Array.isArray(value.materials) &&
    Array.isArray(value.folders) &&
    Array.isArray(value.tasks) &&
    typeof value.semesterStart === "string" &&
    typeof value.notificationOn === "boolean"
  );
}

function withoutSeedData<T extends WorkspaceData>(data: T): T {
  const keep = <V extends { id?: unknown }>(items: V[]) =>
    items.filter((item) => !LEGACY_SEED_IDS.has(String(item?.id)));
  return {
    ...data,
    courses: keep(data.courses as { id?: unknown }[]),
    materials: keep(data.materials as { id?: unknown }[]),
    folders: keep(data.folders as { id?: unknown }[]),
    tasks: keep(data.tasks as { id?: unknown }[]),
  } as T;
}

function readEnvelope<T extends WorkspaceData>(
  userId: string,
): WorkspaceEnvelope<T> | null {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (
      parsed.userId !== String(userId).trim() ||
      parsed.hydrated !== true ||
      !isWorkspaceData(parsed.data)
    ) {
      return null;
    }
    if (parsed.version === WORKSPACE_STORAGE_VERSION) {
      return parsed as unknown as WorkspaceEnvelope<T>;
    }
    if (parsed.version === 1) {
      // v1 shipped demo seed data. Drop only those known IDs so courses the
      // user added themselves are preserved across the upgrade.
      return {
        ...(parsed as unknown as WorkspaceEnvelope<T>),
        version: WORKSPACE_STORAGE_VERSION,
        data: withoutSeedData(parsed.data as T),
      };
    }
    return null;
  } catch {
    // A malformed value or disabled storage should never block app startup.
    return null;
  }
}

/**
 * Load one account's workspace, falling back to a caller-provided seed.
 * Arrays are copied so callers cannot mutate the stored seed by reference.
 */
export function loadUserWorkspace<T extends WorkspaceData>(
  userId: string | number,
  defaults: T,
): T {
  const envelope = readEnvelope<T>(String(userId));
  const data = envelope?.data ?? defaults;
  return {
    ...data,
    courses: [...data.courses],
    materials: [...data.materials],
    folders: [...data.folders],
    tasks: [...data.tasks],
  };
}

/**
 * Persist durable workspace state for one account.
 * Returns false when browser storage is unavailable or quota is exhausted.
 */
export function saveUserWorkspace<T extends WorkspaceData>(
  userId: string | number,
  data: T,
): boolean {
  if (typeof window === "undefined" || !window.localStorage) return false;
  const normalizedUserId = String(userId).trim();
  if (!normalizedUserId || !isWorkspaceData(data)) return false;
  const envelope: WorkspaceEnvelope<T> = {
    version: WORKSPACE_STORAGE_VERSION,
    userId: normalizedUserId,
    savedAt: new Date().toISOString(),
    hydrated: true,
    data: {
      ...data,
      courses: [...data.courses],
      materials: [...data.materials],
      folders: [...data.folders],
      tasks: [...data.tasks],
    },
  };
  try {
    window.localStorage.setItem(storageKey(normalizedUserId), JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

/** Remove only the current account's local workspace. */
export function clearUserWorkspace(userId: string | number): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.removeItem(storageKey(String(userId)));
  } catch {
    // Storage can be unavailable in private browsing; clearing is best effort.
  }
}

export function hasUserWorkspace(userId: string | number): boolean {
  return readEnvelope<WorkspaceData>(String(userId)) !== null;
}
