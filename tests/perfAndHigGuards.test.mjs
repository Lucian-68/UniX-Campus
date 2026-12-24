import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSrc = (rel) => readFile(new URL(`../${rel}`, import.meta.url), "utf8");

test("Performance guards: fine-grained Aura contexts isolate toast from keep-alive pages", async () => {
  const [storeTsx, deckTsx, timelineTsx, vaultTsx, portalTsx, topBarTsx, toastTsx] =
    await Promise.all([
      readSrc("src/state/useAuraStore.tsx"),
      readSrc("src/pages/DeckReviewPage.tsx"),
      readSrc("src/pages/MeridianTimelinePage.tsx"),
      readSrc("src/pages/WalletVaultPage.tsx"),
      readSrc("src/pages/PortalAuditPage.tsx"),
      readSrc("src/components/SpatialTopBar.tsx"),
      readSrc("src/components/QuickToast.tsx"),
    ]);

  assert.match(storeTsx, /export function useAuraAuth\(/);
  assert.match(storeTsx, /export function useAuraActions\(/);
  assert.match(storeTsx, /export function useAuraWorkspace\(/);
  assert.doesNotMatch(storeTsx, /setLastSavedAt\(/, "Must not trigger redundant whole-tree rerender via setLastSavedAt");

  for (const [name, src] of [
    ["DeckReviewPage", deckTsx],
    ["MeridianTimelinePage", timelineTsx],
    ["WalletVaultPage", vaultTsx],
    ["PortalAuditPage", portalTsx],
    ["SpatialTopBar", topBarTsx],
    ["QuickToast", toastTsx],
  ]) {
    assert.doesNotMatch(src, /useAuraStore\(/, `${name} should use fine-grained Aura hooks instead of full useAuraStore()`);
  }
});

test("Performance & HIG guards: ErrorBoundary, no infinite JS motion loops, no scrollable liquid-glass abuse", async () => {
  const [appTsx, errorBoundaryTsx, spineTsx, indexCss, profileTsx, buctTsx] = await Promise.all([
    readSrc("src/App.tsx"),
    readSrc("src/components/ErrorBoundary.tsx"),
    readSrc("src/components/MeridianSpine.tsx"),
    readSrc("src/index.css"),
    readSrc("src/components/ProfileSheet.tsx"),
    readSrc("src/pages/BuctCampusPage.tsx"),
  ]);

  assert.match(appTsx, /<ErrorBoundary\b/);
  assert.match(errorBoundaryTsx, /getDerivedStateFromError/);
  assert.doesNotMatch(spineTsx, /repeat:\s*Infinity/, "MeridianSpine must not run infinite JS motion loops");
  assert.match(indexCss, /content-visibility:\s*hidden/);
  assert.match(indexCss, /:root\[data-prism-brightness='light'\]\s+\.ring-surface/);
  assert.match(profileTsx, /关闭触觉反馈/, "Haptic off button must have distinct accessible label");
  assert.match(buctTsx, /!document\.hidden/, "BuctCampusPage interval must pause when document is hidden");
});
