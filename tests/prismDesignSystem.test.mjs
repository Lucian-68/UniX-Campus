import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  contrastRatio,
  createDefaultPrismAppearance,
  PRISM_SEED_PRESETS,
  relativeLuminance,
  resolvePrismTokens,
} from "../src/services/prismTheme.ts";
import {
  PRISM_SPRINGS,
  PrismSpring,
  prismRubberBand,
} from "../src/utils/prismSpring.ts";

const readSrc = (rel) => readFile(new URL(`../${rel}`, import.meta.url), "utf8");

test("Prism theme engine satisfies WCAG AA contrast & monotonic surface ladder across all 60 combinations", () => {
  const brightnesses = ["dark", "light", "oled"];
  const styles = ["vivid", "tinted", "soft", "monochrome"];

  for (const brightness of brightnesses) {
    for (const style of styles) {
      for (const seed of PRISM_SEED_PRESETS) {
        const tokens = resolvePrismTokens(
          { brightness, style, seedId: seed.id, glassQuality: "ultra" },
          seed.id === "cyan",
        );

        // Primary ink must exceed WCAG AAA (>= 7:1) on both page & card
        const primaryOnCard = contrastRatio(tokens.inkPrimary, tokens.card);
        const primaryOnPage = contrastRatio(tokens.inkPrimary, tokens.page);
        assert.ok(
          primaryOnCard >= 7.0,
          `${brightness}/${style}/${seed.id}: primaryOnCard=${primaryOnCard} < 7.0`,
        );
        assert.ok(
          primaryOnPage >= 7.0,
          `${brightness}/${style}/${seed.id}: primaryOnPage=${primaryOnPage} < 7.0`,
        );

        // Secondary ink must satisfy WCAG AA (>= 4.5:1) on card
        const secondaryOnCard = contrastRatio(tokens.inkSecondary, tokens.card);
        assert.ok(
          secondaryOnCard >= 4.5,
          `${brightness}/${style}/${seed.id}: secondaryOnCard=${secondaryOnCard} < 4.5`,
        );

        // prism_ui SurfaceLevel invariant: dark & OLED surfaces step monotonically upward
        if (brightness === "dark" || brightness === "oled") {
          const lp = relativeLuminance(tokens.page);
          const lc = relativeLuminance(tokens.card);
          const lb = relativeLuminance(tokens.block);
          const li = relativeLuminance(tokens.inset);
          assert.ok(
            lp < lc && lc < lb && lb < li,
            `${brightness}/${style}/${seed.id}: expected monotonic dark surface ladder`,
          );
        } else {
          // Light mode: card is the brightest primary sheet over grouped canvas
          assert.ok(
            relativeLuminance(tokens.card) > relativeLuminance(tokens.page),
            `light/${style}/${seed.id}: card must be brighter than page`,
          );
        }

        if (brightness === "oled" && style !== "tinted") {
          assert.equal(tokens.page, "#000000");
        }
      }
    }
  }

  const nwpuDef = createDefaultPrismAppearance(false);
  const buctDef = createDefaultPrismAppearance(true);
  assert.equal(nwpuDef.brightness, "dark");
  assert.equal(nwpuDef.seedId, "solar");
  assert.equal(buctDef.seedId, "cyan");
});

test("Prism × Apple HIG CSS tokens, Liquid Glass lens clip-tint, and SegmentedControl accessibility contracts hold", async () => {
  const [indexCss, dockTsx, segTsx, topBarTsx, profileTsx, appTsx] = await Promise.all([
    readSrc("src/index.css"),
    readSrc("src/components/BottomDock.tsx"),
    readSrc("src/components/PrismSegmentedControl.tsx"),
    readSrc("src/components/SpatialTopBar.tsx"),
    readSrc("src/components/ProfileSheet.tsx"),
    readSrc("src/App.tsx"),
  ]);

  // Modern Web Guidance & Prism CSS tokens
  assert.match(indexCss, /color-mix\(in oklab/);
  assert.match(indexCss, /corner-shape:\s*squircle/);
  assert.match(indexCss, /--hig-tap-min:\s*44px/);
  assert.match(indexCss, /--hig-dock-height:\s*62px/);
  assert.match(indexCss, /:focus-visible/);
  assert.match(indexCss, /:root\[data-prism-brightness='light'\]/);
  assert.match(indexCss, /:root\[data-prism-brightness='oled'\]/);
  assert.match(dockTsx, /#prism-lens-content-optics/);
  // Zero-layout & zero-paint rAF guards: NEVER mutate width/height or per-frame maskImage/gradient in rAF
  assert.doesNotMatch(dockTsx, /lensBoxRef\.current\.style\.(width|height)\s*=/);
  assert.doesNotMatch(dockTsx, /platterRef\.current\.style\.(width|height)\s*=/);
  assert.doesNotMatch(segTsx, /lensBoxRef\.current\.style\.(width|height)\s*=/);
  assert.doesNotMatch(dockTsx, /style\.maskImage\s*=/, "Must not trigger per-frame Blink maskImage paint");
  assert.doesNotMatch(segTsx, /style\.maskImage\s*=/, "SegmentedControl must not trigger per-frame maskImage paint");
  assert.doesNotMatch(dockTsx, /startTransition\(\(\)\s*=>\s*\{[\s\S]*navigate\(/, "Tab navigation must be urgent (never deferred by startTransition)");
  assert.match(dockTsx, /getSpecularRimForSize/);
  assert.match(segTsx, /getSpecularRimForSize/);
  assert.match(appTsx, /KeepAlivePrimaryTabs/);
  assert.match(appTsx, /prism-tab-pane-active/);
  assert.doesNotMatch(appTsx, /display:\s*isActive\s*\?\s*'flex'\s*:\s*'none'/);

  // BottomDock crystal-clear compositor optical lens & analytical PrismSpring
  assert.match(dockTsx, /data-testid="liquid-lens-magnify-layer"/);
  assert.match(dockTsx, /touch-none/, "BottomDock uses touch-none to avoid WebView vertical-scroll lag during horizontal drag");
  assert.match(dockTsx, /getCoalescedEvents/);
  assert.match(dockTsx, /PrismSpring/);
  assert.match(dockTsx, /#prism-lens-content-optics/);
  assert.doesNotMatch(dockTsx, /mask:\s*`url\(#/, "Must not use SVG fragment mask on HTML (breaks Chromium < 120 Android WebView)");
  assert.doesNotMatch(segTsx, /mask:\s*`url\(#/, "SegmentedControl must not use SVG fragment mask on HTML");

  // Branchless 10-tap WebGL droplet shader (no mipmaps -> zero black dashed ring on Adreno/Mali) & haptics cache
  const [webglTs, hapticsJavaCheck] = await Promise.all([
    readSrc("src/services/liquidGlassDropletWebGL.ts"),
    readSrc("android/app/src/main/java/com/zhixiaoyuan/stage3/UniXHapticsPlugin.java"),
  ]);
  assert.doesNotMatch(webglTs, /LINEAR_MIPMAP_LINEAR/);
  assert.doesNotMatch(webglTs, /generateMipmap/);
  assert.doesNotMatch(webglTs, /if\s*\(\s*partLen\s*<=/);
  assert.match(webglTs, /gl\.LINEAR/);
  assert.match(hapticsJavaCheck, /lastHapticPrefCheckMs/);

  // Verify release spring velocity clamp prevents forceful-flick whiplash
  const flickSpring = new PrismSpring(2, 1e-3);
  flickSpring.springTo(4, PRISM_SPRINGS.release, 0, 11.5);
  assert.ok(Math.abs(flickSpring.velocity) <= 11.5, "springTo must clamp extreme initial velocity");
  flickSpring.step(0.9);
  assert.equal(flickSpring.value, 4, "release spring must settle cleanly onto target");

  // Verify PrismSpring analytical ODE convergence & velocity-preserving mid-flight retargeting
  const spring = new PrismSpring(0, 1e-3);
  spring.springTo(2, PRISM_SPRINGS.travel, 0);
  spring.step(0.08);
  assert.ok(spring.value > 0 && spring.velocity > 0, "travel spring must advance with positive velocity");
  const midVel = spring.velocity;
  spring.springTo(3, PRISM_SPRINGS.follow, 0.08);
  assert.ok(Math.abs(spring.velocity - midVel) < 1e-6, "retargeting mid-flight must preserve velocity");
  spring.step(1.2);
  assert.equal(spring.value, 3, "follow spring must settle cleanly onto target");
  assert.ok(prismRubberBand(10, 1) > 0 && prismRubberBand(10, 1) < 1, "rubberBand must stay asymptotically bounded");

  // PrismSegmentedControl WAI-ARIA + keyboard navigation
  assert.match(segTsx, /role="tablist"/);
  assert.match(segTsx, /role="tab"/);
  assert.match(segTsx, /ArrowRight/);
  assert.match(segTsx, /ArrowLeft/);

  // SpatialTopBar single semantic h1 + quick brightness switch
  assert.match(topBarTsx, /<h1[\s>]/);
  assert.match(topBarTsx, /data-testid="quick-theme-toggle-btn"/);

  // ProfileSheet Prism Appearance Studio (uses aria-pressed, keeping notification role="switch" unique)
  assert.match(profileTsx, /data-testid="prism-appearance-studio"/);
  assert.match(profileTsx, /UniX v1\.1\.0/);
  assert.match(profileTsx, /data-testid="profile-copyright-notice"[\s\S]*?bg-surface\/55/);
  assert.match(indexCss, /:root\[data-prism-brightness='light'\]\s+\.bg-surface\\\/40/);
  assert.match(indexCss, /\.timetable-grid-surface\s*\{/);
  const switchMatches = profileTsx.replace(/\/\*[\s\S]*?\*\//g, "").match(/role="switch"/g) ?? [];
  assert.equal(switchMatches.length, 1, "ProfileSheet must preserve exactly one role='switch'");

  // App mounts global LiquidGlassFilterDefs and hydrates Prism theme
  assert.match(appTsx, /<LiquidGlassFilterDefs\s*\/>/);
  assert.match(appTsx, /applyPrismThemeToDocument/);
});

test("Native UniXHaptics plugin uses Capacitor registerPlugin and fires strictly on slot crossing (no initial press buzz)", async () => {
  const [sensoryTs, hapticsJava, mainActivityJava, dockTsx, segTsx] = await Promise.all([
    readFile(new URL("../src/utils/sensory.ts", import.meta.url), "utf8"),
    readFile(new URL("../android/app/src/main/java/com/zhixiaoyuan/stage3/UniXHapticsPlugin.java", import.meta.url), "utf8"),
    readFile(new URL("../android/app/src/main/java/com/zhixiaoyuan/stage3/MainActivity.java", import.meta.url), "utf8"),
    readFile(new URL("../src/components/BottomDock.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/PrismSegmentedControl.tsx", import.meta.url), "utf8"),
  ]);

  // Capacitor 8 requires registerPlugin() so native Java plugin is bound
  assert.match(sensoryTs, /registerPlugin<UniXHapticsPluginInterface>\(\s*'UniXHaptics'\s*\)/);
  assert.match(sensoryTs, /Capacitor\.isNativePlatform\(\)/);
  assert.match(mainActivityJava, /registerPlugin\(UniXHapticsPlugin\.class\)/);

  // FlClash-exact DecorView performHapticFeedback (KEYBOARD_TAP / CLOCK_TICK) + unblocked Vibrator fallback (no USAGE_TOUCH drop)
  assert.match(hapticsJava, /@CapacitorPlugin\(name = "UniXHaptics"\)/);
  assert.match(hapticsJava, /getDecorView\(\)/);
  assert.match(hapticsJava, /performHapticFeedback\(/);
  assert.match(hapticsJava, /KEYBOARD_TAP/);
  assert.match(hapticsJava, /CLOCK_TICK/);
  assert.match(hapticsJava, /EFFECT_CLICK/);
  const hapticsCodeOnly = hapticsJava.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
  assert.doesNotMatch(hapticsCodeOnly, /VibrationAttributes\.USAGE_TOUCH/, "Must not pass USAGE_TOUCH to direct Vibrator fallback (silently dropped on HyperOS/ColorOS)");

  // No initial press haptic in handleTrackPointerDown / handlePointerDown
  const dockDown = dockTsx.match(/const handleTrackPointerDown = [\s\S]*?const handleTrackPointerMove =/)?.[0] ?? "";
  assert.ok(dockDown.length > 0, "handleTrackPointerDown must exist");
  assert.doesNotMatch(dockDown, /triggerSensory\(/, "BottomDock must NOT vibrate on initial pointerdown");

  const segDown = segTsx.match(/const handlePointerDown = [\s\S]*?const handlePointerMove =/)?.[0] ?? "";
  assert.ok(segDown.length > 0, "handlePointerDown must exist");
  assert.doesNotMatch(segDown, /triggerSensory\(/, "PrismSegmentedControl must NOT vibrate on initial pointerdown");

  // Crossing into a new tab/segment fires tick
  assert.match(dockTsx, /if \(nextIdx !== p\.pressedIndex\) \{[\s\S]*?triggerSensory\('tick'\)/);
  assert.match(segTsx, /if \(nextIdx !== p\.pressedIdx\) \{[\s\S]*?triggerSensory\('tick'\)/);
});
