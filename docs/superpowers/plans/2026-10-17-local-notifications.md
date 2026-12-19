# Local Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add reliable, silent, grouped Android reminders for courses and pending task nodes, with a matching in-app notification center and per-user persistence.

**Architecture:** Keep React as the source of current UI state, persist durable business state in a versioned per-user local store, and isolate Capacitor calls in a native-only notification adapter. A reconciliation pass runs after hydration, on app resume, and after every relevant mutation; the web preview uses the existing in-app feed as a no-op fallback.

**Tech Stack:** React 19, TypeScript, Vite, Capacitor 8, `@capacitor/local-notifications`, Motion, Lucide, Android SDK 35.

---

### Task 1: Add local persistence and shared scheduling utilities

**Files:**
- Create: `src/services/localStore.ts`
- Create: `src/services/notificationSchedule.ts`
- Modify: `src/main.tsx` to export or reuse the existing Course/Task-compatible types and date helpers without changing visible behavior.

- [ ] **Step 1: Define a versioned, per-user storage envelope**

  Use `localStorage` under `unix.local.v1:<userId>`, validate arrays before use, and expose `loadUserWorkspace(userId, defaults)` and `saveUserWorkspace(userId, data)`. Include courses, materials, folders, tasks, semesterStart, notificationOn, and a `hydrated` marker. Never store overlay or selected-item state.

- [ ] **Step 2: Implement robust local date parsing**

  Add helpers for `YYYY-MM-DD`, local ISO date-times, `HH:mm`, course week ranges, and a `nextIncompleteTaskNode` sorter that compares parsed timestamps rather than strings.

- [ ] **Step 3: Run the type checker**

  Run `npm run build`. Expected: the new modules compile even before they are wired into `App`.

### Task 2: Add native notification adapter

**Files:**
- Modify: `package.json` and `package-lock.json` to add `@capacitor/local-notifications@^8.3.1`.
- Create: `src/services/localNotifications.ts`
- Modify: `capacitor.config.ts` to configure the status-bar small icon and notification defaults.
- Create: `android/app/src/main/res/drawable/ic_stat_unix.xml` as a monochrome U-shaped notification icon.

- [ ] **Step 1: Add the plugin dependency**

  Run `npm install @capacitor/local-notifications@^8.3.1` with npm cache on `D:\\unix-apk-build-current4\\npm-cache`.

- [ ] **Step 2: Implement permission and channel helpers**

  Guard all plugin calls with `Capacitor.isNativePlatform()`. Expose `checkNotificationPermission`, `requestNotificationPermission`, `openNotificationSettings`, and `ensureNotificationChannels`. Create two high-importance, no-sound/no-vibration channels and avoid exact-alarm scheduling.

- [ ] **Step 3: Implement stable ids and reconciliation**

  Convert course occurrence + phase and task id into signed 32-bit ids. `syncNativeNotifications({courses,tasks,semesterStart,enabled})` cancels managed ids, schedules future course phase reminders and one task reminder per eligible task, then removes stale delivered ids. Return a structured unsupported/denied/error status for web and permission failures.

- [ ] **Step 4: Implement action routing**

  Register `localNotificationActionPerformed` once and expose a callback payload `{kind, courseId, occurrenceDate, taskId}` for App navigation. Use `extra`, `group`, `inboxList`, `autoCancel:false`, `ongoing:false`, `foreground:true`, and `isExact:false`.

### Task 3: Build the in-app notification list

**Files:**
- Create: `src/components/ui/notification-list.tsx`
- Modify: `src/styles.css` for compact stacked cards, 44px touch targets, reduced-motion behavior, and mobile overflow isolation.
- Modify: `src/main.tsx` to derive notification items from courses/tasks rather than a hard-coded task entry.

- [ ] **Step 1: Define app notification item types**

  Use `course`, `task`, and `summary` kinds with id, title, body, time, accent, unread, and optional actions. Keep the external component’s stack/expand pattern but remove demo-only data and hover-only behavior.

- [ ] **Step 2: Implement accessible stacked feed**

  Render collapsed cards, expand on tap, unread count, “查看详情”, and clear controls. Add `aria-label`, visible focus states, reduced-motion fallback, and no horizontal overflow. Reuse the existing U-shaped product icon rather than a new logo.

- [ ] **Step 3: Verify responsive layout**

  Start the Vite preview, inspect desktop and 375px mobile widths, and confirm the bottom navigation remains fixed and the feed does not widen the page.

### Task 4: Wire hydration, mutations, permission UX, and navigation

**Files:**
- Modify: `src/main.tsx` around `App`, mutation handlers, home page, pending page, profile page, and bottom navigation.
- Modify: `src/styles.css` for permission sheet and profile notification settings.

- [ ] **Step 1: Hydrate only after authenticated user is known**

  Add `dataHydrated` and load the user namespace after `authStatus === "authenticated"`; do not schedule seed data before hydration. On logout, clear current user workspace from memory and cancel managed native notifications.

- [ ] **Step 2: Centralize durable mutation sync**

  Persist after course/task/material/folder/semester/notification toggle changes, then debounce native reconciliation. Toggle-off cancels managed notifications; toggle-on requests permission only from the explicit user action and rebuilds schedules.

- [ ] **Step 3: Add first-entry permission sheet and profile re-enable action**

  Show the explanation once per user, keep it concise, use one primary action, provide “稍后开启”, and never block app navigation. Profile settings show current permission status and a button that opens system settings when permission was denied.

- [ ] **Step 4: Route notification actions**

  Course action opens schedule and stores a focused occurrence; task action opens pending/task detail and highlights the earliest incomplete node. Clear/dismiss only changes notification UI state.

### Task 5: Sync Android, build, and verify

**Files:**
- Modify generated Android project through `npx cap sync android` only; inspect `AndroidManifest.xml` and merged manifest.
- Create: `docs/superpowers/verification/2026-10-17-local-notifications.md` with build and manual test evidence.

- [ ] **Step 1: Build web output and sync Capacitor**

  Run `npm run build` then `npx cap sync android`. Expected: plugin appears in `android/app/src/main/assets/capacitor.plugins.json` and notification permissions are merged.

- [ ] **Step 2: Build debug APK with the D: drive Gradle cache**

  Set `GRADLE_USER_HOME=D:\\unix-gradle-home`, run `android\\gradlew.bat assembleDebug --no-daemon`, and verify SDK 35 remains in use.

- [ ] **Step 3: Perform static verification**

  Inspect APK badging for package/version, verify the U-shaped status icon resource is packaged, calculate SHA256, and inspect merged manifest for notification permissions/receivers.

- [ ] **Step 4: Run code review and UI review**

  Review the diff against the approved spec for correctness, standards, security, and performance. Check touch targets, contrast, focus, reduced motion, and mobile overflow. Fix findings before delivery.

- [ ] **Step 5: Record evidence**

  Save build commands, APK path, hash, and any emulator/device limitations in the verification document.
