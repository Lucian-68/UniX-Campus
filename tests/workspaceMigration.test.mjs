import assert from "node:assert/strict";
import test from "node:test";

// The store reads `window.localStorage` at call time, so a minimal fake is
// enough to exercise the v1 → v2 migration without a browser.
const storage = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  },
};

const { loadUserWorkspace, saveUserWorkspace, WORKSPACE_STORAGE_VERSION } =
  await import("../src/services/localStore.ts");

const defaults = {
  courses: [],
  materials: [],
  folders: [],
  tasks: [],
  semesterStart: "2026-09-07",
  notificationOn: true,
};

test("a v1 workspace drops demo seed rows but keeps user data", () => {
  storage.clear();
  const key = `unix.local.v1:${encodeURIComponent("42")}`;
  storage.set(
    key,
    JSON.stringify({
      version: 1,
      userId: "42",
      savedAt: "2026-10-19T00:00:00.000Z",
      hydrated: true,
      data: {
        courses: [
          { id: "course-1", title: "软件工程" },
          { id: "course-1729000000000", title: "我添加的课" },
        ],
        materials: [{ id: "material-2", title: "示例通知" }],
        folders: [{ id: "folder-notice", name: "示例文件夹" }],
        tasks: [{ id: "task-1", title: "示例事项" }],
        semesterStart: "2026-09-07",
        notificationOn: false,
      },
    }),
  );

  const workspace = loadUserWorkspace("42", defaults);
  assert.deepEqual(workspace.courses.map((course) => course.id), ["course-1729000000000"]);
  assert.deepEqual(workspace.materials, []);
  assert.deepEqual(workspace.folders, []);
  assert.deepEqual(workspace.tasks, []);
  assert.equal(workspace.notificationOn, false);
});

test("a v2 workspace is returned unchanged", () => {
  storage.clear();
  saveUserWorkspace("7", {
    ...defaults,
    courses: [{ id: "course-abc", title: "高等数学" }],
  });
  const workspace = loadUserWorkspace("7", defaults);
  assert.equal(workspace.courses.length, 1);
  assert.equal(workspace.courses[0].title, "高等数学");
  const raw = JSON.parse(storage.get(`unix.local.v1:${encodeURIComponent("7")}`));
  assert.equal(raw.version, WORKSPACE_STORAGE_VERSION);
});

test("a workspace belonging to another account is ignored", () => {
  storage.clear();
  storage.set(
    `unix.local.v1:${encodeURIComponent("8")}`,
    JSON.stringify({
      version: WORKSPACE_STORAGE_VERSION,
      userId: "someone-else",
      savedAt: "2026-10-19T00:00:00.000Z",
      hydrated: true,
      data: { ...defaults, courses: [{ id: "x", title: "不该出现" }] },
    }),
  );
  assert.deepEqual(loadUserWorkspace("8", defaults).courses, []);
});

test("an unknown future version falls back to defaults", () => {
  storage.clear();
  storage.set(
    `unix.local.v1:${encodeURIComponent("9")}`,
    JSON.stringify({
      version: 99,
      userId: "9",
      savedAt: "2026-10-19T00:00:00.000Z",
      hydrated: true,
      data: { ...defaults, courses: [{ id: "x", title: "未来版本" }] },
    }),
  );
  assert.deepEqual(loadUserWorkspace("9", defaults).courses, []);
});
