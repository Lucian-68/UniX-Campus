import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const readSrc = (rel) => readFile(new URL(`../${rel}`, import.meta.url), "utf8");

const [
  indexHtml,
  mainTsx,
  appTsx,
  indexCss,
  tailwindConfig,
  auraStoreTsx,
  deckPage,
  timelinePage,
  vaultPage,
  darkroomPage,
  portalPage,
  ambientAurora,
  spatialTopBar,
  bottomDock,
  profileSheet,
  swipeDeck3D,
  scheduleModals,
  darkroomSheet,
] = await Promise.all([
  readSrc("index.html"),
  readSrc("src/main.tsx"),
  readSrc("src/App.tsx"),
  readSrc("src/index.css"),
  readSrc("tailwind.config.js"),
  readSrc("src/state/useAuraStore.tsx"),
  readSrc("src/pages/DeckReviewPage.tsx"),
  readSrc("src/pages/MeridianTimelinePage.tsx"),
  readSrc("src/pages/WalletVaultPage.tsx"),
  readSrc("src/pages/DarkroomReaderPage.tsx"),
  readSrc("src/pages/PortalAuditPage.tsx"),
  readSrc("src/components/AmbientAurora.tsx"),
  readSrc("src/components/SpatialTopBar.tsx"),
  readSrc("src/components/BottomDock.tsx"),
  readSrc("src/components/ProfileSheet.tsx"),
  readSrc("src/components/SwipeDeck3D.tsx"),
  readSrc("src/components/ScheduleModals.tsx"),
  readSrc("src/components/DarkroomPaperSheet.tsx"),
]);

test("entry main.tsx mounts App with AURA V2 obsidian index.css and no legacy light-theme css", () => {
  assert.match(mainTsx, /import\s+\{\s*App\s*\}\s+from\s+["']\.\/App["']/);
  assert.match(mainTsx, /import\s+["']\.\/index\.css["']/);
  assert.doesNotMatch(mainTsx, /\.\/styles\.css|waves-background\.css/);
  assert.doesNotMatch(mainTsx, /本地原型\s*·\s*所有数据仅用于交互演示/);
  assert.match(indexHtml, /<html[^>]*class="dark"/);
  assert.match(indexHtml, /name="theme-color"\s+content="#07090F"/);
});

test("App.tsx wires HashRouter, MotionConfig, AuraStoreProvider, shell overlays, and all 5 spatial routes", () => {
  assert.match(appTsx, /<MotionConfig\s+reducedMotion="user">/);
  assert.match(appTsx, /<AuraStoreProvider>/);
  assert.match(appTsx, /<HashRouter>/);
  assert.match(appTsx, /<AmbientAurora\s+mood=\{mood\}\s*\/>/);
  assert.match(appTsx, /<QuickToast\s+toast=\{workspace\.toast\}\s+onClear=\{actions\.clearToast\}\s*\/>/);
  assert.match(appTsx, /<SplashScreen\s+visible=\{splashVisible\}\s+onSkip=\{dismissSplash\}\s*\/>/);
  assert.match(appTsx, /<AuthGateModal[\s\S]*canClose=\{auth\.status !== ['"]anonymous['"]\}/);
  assert.match(appTsx, /<ProfileSheet[\s\S]*open=\{profileOpen\}/);

  for (const routePattern of [
    /renderPanel\('\/',\s*<MemoDeckReviewPage\s*\/>\)/,
    /renderPanel\('\/timeline',\s*<MemoMeridianTimelinePage\s*\/>\)/,
    /renderPanel\('\/vault',\s*<MemoWalletVaultPage\s*\/>\)/,
    /renderPanel\('\/portal',\s*<MemoPortalAuditPage\s*\/>\)/,
    /<Route\s+path="\/reader\/:id"\s+element=\{<DarkroomReaderPage\s*\/>\}\s*\/>/,
    /<Route\s+path="\*"\s+element=\{<Navigate\s+to="\/"\s+replace\s*\/>\}\s*\/>/,
  ]) {
    assert.match(appTsx, routePattern);
  }

  // Dock-free darkroom enforcement: BottomDock and SpatialTopBar are gated by !isReader
  assert.match(appTsx, /const\s+isReader\s*=\s*location\.pathname\.startsWith\(['"]\/reader\/['"]\)/);
  assert.match(appTsx, /\{!isReader\s*&&\s*\(\s*<SpatialTopBar/);
  assert.match(
    appTsx,
    /\{!isReader\s*&&\s*\(\s*<BottomDock[\s\S]*pendingCount=\{workspace\.unresolvedCount\}[\s\S]*showAiOrb=\{location\.pathname === ['"]\/timeline['"] \|\| location\.pathname === ['"]\/vault['"]\}/,
  );
  assert.doesNotMatch(deckPage, /<BottomDock/);
  assert.doesNotMatch(timelinePage, /<BottomDock/);
  assert.doesNotMatch(vaultPage, /<BottomDock/);
  assert.doesNotMatch(portalPage, /<BottomDock/);
  assert.doesNotMatch(darkroomPage, /<BottomDock/);
});

test("AURA V2 CSS defines #07090F obsidian surface, clamped liquid-glass blur, safe-area helpers, and 6 GPU micro-motions", () => {
  assert.match(tailwindConfig, /surface:\s*['"]#07090F['"]/);
  assert.match(tailwindConfig, /'ivory-sheet':\s*['"]#FAF8F4['"]/);
  assert.match(indexCss, /background-color:\s*#07090F/);
  assert.match(indexCss, /min-height:\s*100dvh/);

  const blurMatches = [...indexCss.matchAll(/backdrop-filter:\s*blur\((\d+)px\)/g)].map((m) => Number(m[1]));
  assert.ok(blurMatches.length >= 2, "Expected liquid-glass backdrop-filter declarations");
  for (const px of blurMatches) {
    assert.ok(px <= 20, `Blur radius ${px}px exceeds 20px Android WebView 60fps cap`);
  }

  for (const helper of [".pt-safe", ".pb-safe", ".pb-dock-safe", ".dock-bottom-safe", ".toast-top-safe"]) {
    assert.ok(indexCss.includes(helper), `Missing safe-area helper ${helper}`);
  }

  for (const motionClass of [
    ".specular-sweep",
    ".photon-beam",
    ".laser-sweep",
    ".radar-spin",
    ".eq-bar",
    ".marching-dash",
  ]) {
    assert.ok(indexCss.includes(motionClass), `Missing GPU micro-motion class ${motionClass}`);
  }

  assert.match(
    indexCss,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*animation-play-state:\s*paused\s*!important/,
  );
});

test("all 5 spatial pages and shell components use motion/react (no framer-motion) and expose required testids", () => {
  for (const [name, src] of [
    ["App", appTsx],
    ["AmbientAurora", ambientAurora],
    ["BottomDock", bottomDock],
    ["ProfileSheet", profileSheet],
    ["DeckReviewPage", deckPage],
    ["MeridianTimelinePage", timelinePage],
    ["WalletVaultPage", vaultPage],
    ["DarkroomReaderPage", darkroomPage],
    ["PortalAuditPage", portalPage],
    ["SwipeDeck3D", swipeDeck3D],
    ["DarkroomPaperSheet", darkroomSheet],
  ]) {
    assert.doesNotMatch(src, /from\s+['"]framer-motion['"]/, `${name} must import from motion/react`);
  }

  assert.match(ambientAurora, /data-testid="ambient-aurora"/);
  assert.match(spatialTopBar, /data-testid="spatial-topbar"/);
  assert.match(spatialTopBar, /data-testid="profile-trigger-btn"/);
  assert.match(bottomDock, /data-testid="bottom-dock"/);
  assert.match(bottomDock, /data-testid="dock-ai-orb"/);
  assert.match(swipeDeck3D, /data-testid="swipe-deck-3d"/);
  assert.match(swipeDeck3D, /data-testid=\{isPresent \? ['"]front-review-card['"] : ['"]exiting-review-card['"]\}/);
  assert.match(swipeDeck3D, /data-testid="solar-orbit-telemetry"/);
  assert.match(timelinePage, /data-testid="course-load-ribbon"/);
  assert.match(vaultPage, /data-testid="vault-search-input"/);
  assert.match(vaultPage, /data-testid="constellation-map"/);
  assert.match(vaultPage, /data-testid="ocr-quick-jump"/);
  assert.match(darkroomSheet, /data-testid="darkroom-sheet"/);
  assert.match(darkroomSheet, /data-testid="darkroom-highlight"/);
  assert.match(darkroomSheet, /bg-ivory-sheet/);
});

test("folder deletion unfiles materials instead of deleting them, and M2/M3 hardening guards are present", () => {
  assert.match(vaultPage, /<FolderDeleteModal/);
  assert.match(auraStoreTsx, /m\.folderId === folderId \? \{ \.\.\.m, folderId: null \} : m/);

  // M2 Challenger hardening: anonymous ProfileSheet fallback & avatar onError recovery
  assert.match(profileSheet, /\{!editing && !user && \(/);
  assert.match(profileSheet, /onError=\{\(\) => setAvatarError\(true\)\}/);
  assert.match(profileSheet, /onError=\{\(\) => setDraftAvatarError\(true\)\}/);
  assert.match(spatialTopBar, /onError=\{\(\) => setAvatarError\(true\)\}/);

  // M3 Reviewer hardening: effectiveEndMins clamp, abort-guarded finally, NotificationFeed open dep
  assert.match(swipeDeck3D, /const\s+effectiveEndMins\s*=\s*Math\.max\(newStartMins \+ 45,\s*newEndMins\)/);
  assert.match(swipeDeck3D, /slot\.startMins < effectiveEndMins/);
  assert.match(scheduleModals, /if\s*\(!controller\.signal\.aborted\)\s*\{\s*setImporting\(false\);/);
  assert.match(scheduleModals, /\[courses,\s*dismissedIds,\s*open,\s*semesterStart,\s*tasks\]/);
});
