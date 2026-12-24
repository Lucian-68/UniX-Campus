/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 * Liquid glass navigation dock kinematics adapted from `chen08209/prism_ui` (GNU GPL-3.0).
 */

import {
  Activity,
  Compass,
  Cpu,
  FlaskConical,
  FolderKanban,
  Landmark,
  Layers,
  Plane,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import type React from 'react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { SchoolDockIcon, SchoolManifest } from '../config/schoolRegistry';
import { useActiveSchool } from '../hooks/useActiveSchool';
import { LiquidGlassDropletEngine } from '../services/liquidGlassDropletWebGL';
import { getSpecularRimForSize } from '../services/liquidGlassOptics';
import { recordTabNavigation } from '../utils/navDirection';
import {
  PRISM_SPRINGS,
  PrismSpring,
  prismRubberBand,
  prismSaturate,
} from '../utils/prismSpring';
import { triggerSensory } from '../utils/sensory';

export interface BottomDockProps {
  readonly showAiOrb?: boolean;
  readonly pendingCount?: number;
  readonly onOpenAiDrawer?: () => void;
}

function resolveCampusDockIcon(icon: SchoolDockIcon) {
  switch (icon) {
    case 'flask':
      return FlaskConical;
    case 'cpu':
      return Cpu;
    case 'landmark':
      return Landmark;
    case 'compass':
      return Compass;
    default:
      return Plane;
  }
}

function buildDockItems(school: SchoolManifest) {
  return [
    {
      to: '/',
      label: '审阅',
      ariaLabel: '待办审阅',
      testId: 'dock-tab-review',
      Icon: Layers,
      match: (p: string) => p === '/',
    },
    {
      to: '/timeline',
      label: '课表',
      ariaLabel: '今日课表',
      testId: 'dock-tab-timeline',
      Icon: Activity,
      match: (p: string) => p.startsWith('/timeline'),
    },
    {
      to: '/campus',
      label: school.dockLabel,
      ariaLabel: school.campusTitle,
      testId: 'dock-tab-campus',
      Icon: resolveCampusDockIcon(school.dockIcon),
      match: (p: string) => p.startsWith('/campus'),
    },
    {
      to: '/vault',
      label: '资料',
      ariaLabel: '课程资料',
      testId: 'dock-tab-vault',
      Icon: FolderKanban,
      match: (p: string) => p.startsWith('/vault') || p.startsWith('/reader'),
    },
    {
      to: '/portal',
      label: '导入',
      ariaLabel: '导入与助手',
      testId: 'dock-tab-portal',
      Icon: PlusCircle,
      match: (p: string) => p.startsWith('/portal'),
    },
  ] as const;
}

const DOCK_COUNT = 5;

// Generous FlClash / prism_ui droplet proportions & visibly juicy liquid-jelly elasticity
const LENS_REST_OVERLAP = 10;
const LENS_GROWTH_X = 14;
const LENS_GROWTH_Y = 8.5;
const LENS_MAGNIFY = 0.17;
const LIFT_SNAP = 0.94;
const JELLY_SPEED = 2.0;
const JELLY_STRETCH = 0.22;
const JELLY_BRAKE = 20.0;
const JELLY_SQUASH = 0.16;
const OVERDRAG_SLOTS = 0.35;
const PULL_LIMIT_RATIO = 7 / 32;
const TOUCH_SLOP_PX = 4;
const VERTICAL_CANCEL_SLOP_PX = 34;
const LAST_INDEX = DOCK_COUNT - 1;

interface VelSample {
  x: number;
  t: number;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function BottomDock({
  showAiOrb = false,
  pendingCount = 0,
  onOpenAiDrawer,
}: Readonly<BottomDockProps>) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const { school } = useActiveSchool();
  const dockItems = useMemo(() => buildDockItems(school), [school]);

  const activeIdx = Math.max(
    0,
    dockItems.findIndex((item) => item.match(pathname)),
  );

  const [glassMode, setGlassMode] = useState(() => ({
    isLight:
      typeof document !== 'undefined' &&
      document.documentElement.dataset.prismBrightness === 'light',
    isUltra:
      typeof document === 'undefined' ||
      document.documentElement.dataset.prismGlass !== 'standard',
    themeSig:
      typeof document !== 'undefined'
        ? `${document.documentElement.dataset.prismBrightness || ''}|${document.documentElement.dataset.prismSeed || ''}|${document.documentElement.dataset.prismStyle || ''}`
        : '',
  }));
  const isLightTheme = glassMode.isLight;
  const isLightRef = useRef(isLightTheme);
  isLightRef.current = isLightTheme;
  const lastLiftedRef = useRef<boolean>(false);
  const lastClockSecRef = useRef<number>(0);
  const nowClockSec = useCallback((ms?: number) => {
    const next = Math.max(lastClockSecRef.current, (ms ?? performance.now()) / 1000);
    lastClockSecRef.current = next;
    return next;
  }, []);
  const lastGlassEngineRef = useRef<string>('');
  const lastNavZeroRef = useRef<boolean>(true);
  const lastFallbackHiddenRef = useRef<boolean>(false);
  const lastMagnifyHiddenRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const sync = () => {
      const ds = document.documentElement.dataset;
      const nextLight = ds.prismBrightness === 'light';
      const nextUltra = ds.prismGlass !== 'standard';
      const nextSig = `${ds.prismBrightness || ''}|${ds.prismSeed || ''}|${ds.prismStyle || ''}`;
      isLightRef.current = nextLight;
      setGlassMode((prev) =>
        prev.isLight === nextLight && prev.isUltra === nextUltra && prev.themeSig === nextSig
          ? prev
          : { isLight: nextLight, isUltra: nextUltra, themeSig: nextSig },
      );
    };
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-prism-brightness', 'data-prism-glass', 'data-prism-seed', 'data-prism-style'],
    });
    return () => mo.disconnect();
  }, []);

  // Pure GPU compositor refs + tiny droplet-only WebGL engine (~25k px, <0.2ms/frame!)
  const navRef = useRef<HTMLElement>(null);
  const aiOrbWrapRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const baseLeftClipRef = useRef<HTMLDivElement>(null);
  const baseLeftInnerRef = useRef<HTMLDivElement>(null);
  const baseRightClipRef = useRef<HTMLDivElement>(null);
  const baseRightInnerRef = useRef<HTMLDivElement>(null);
  const platterRef = useRef<HTMLDivElement>(null);
  const lensShadowRef = useRef<HTMLDivElement>(null);
  const lensBoxRef = useRef<HTMLDivElement>(null);
  const lensBackdropRef = useRef<HTMLDivElement>(null);
  const magnifyLayerRef = useRef<HTMLDivElement>(null);
  const innerTrackRef = useRef<HTMLDivElement>(null);
  const innerItemRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const rimImgRef = useRef<HTMLImageElement>(null);
  const webglCanvasRef = useRef<HTMLCanvasElement>(null);
  const webglEngineRef = useRef<LiquidGlassDropletEngine | null>(null);
  const touchGlowRef = useRef<HTMLDivElement>(null);

  const [trackDims, setTrackDims] = useState({ width: 0, height: 54 });
  const [needsFallbackRim, setNeedsFallbackRim] = useState(false);
  const dimsRef = useRef({ width: 0, height: 54 });
  const activeIdxRef = useRef(activeIdx);
  activeIdxRef.current = activeIdx;
  const reducedMotionRef = useRef(Boolean(reducedMotion));
  reducedMotionRef.current = Boolean(reducedMotion);
  const isUltraRef = useRef(glassMode.isUltra);
  isUltraRef.current = glassMode.isUltra;

  // Analytical 2nd-order PrismSpring bank driven on ONE unified performance.now() clock
  const springsRef = useRef<{
    lens: PrismSpring;
    lift: PrismSpring;
    jelly: PrismSpring;
    stretch: PrismSpring;
    glow: PrismSpring;
    glowSpread: PrismSpring;
  } | null>(null);
  if (!springsRef.current) {
    springsRef.current = {
      lens: new PrismSpring(activeIdx, 1e-3),
      lift: new PrismSpring(0, 1e-3),
      jelly: new PrismSpring(0, 3e-3),
      stretch: new PrismSpring(0, 0.25),
      glow: new PrismSpring(0, 1e-3),
      glowSpread: new PrismSpring(0, 1e-3),
    };
  }

  const pointerRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    rectLeft: number;
    rectWidth: number;
    rectHeight: number;
    pressedIndex: number;
    dragging: boolean;
    captured: boolean;
    didTickOnMove: boolean;
    velSamples: VelSample[];
  } | null>(null);
  const droppingRef = useRef(false);
  const dragReleaseRef = useRef(false);
  const glowAtRef = useRef({ x: 0 });
  const rafIdRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);

  const setScrubbingDom = useCallback((scrubbing: boolean) => {
    if (lensBoxRef.current) {
      lensBoxRef.current.dataset.scrubbing = scrubbing ? 'true' : 'false';
    }
    if (aiOrbWrapRef.current) {
      aiOrbWrapRef.current.style.opacity = scrubbing ? '0' : '1';
      aiOrbWrapRef.current.style.pointerEvents = scrubbing ? 'none' : 'auto';
    }
  }, []);

  // Paint spring state using pure GPU transforms + real-time prism_ui GLSL droplet shader
  const applyVisualFrame = useCallback(() => {
    const s = springsRef.current;
    const { width: W, height: H } = dimsRef.current;
    if (!s || W <= 0 || H <= 0) return;

    const sw = W / DOCK_COUNT;
    const baseLensW = sw + LENS_REST_OVERLAP;
    const fullLiftedW = baseLensW + LENS_GROWTH_X * 2;
    const fullLiftedH = H + LENS_GROWTH_Y * 2;

    const pos = s.lens.value;
    const lift = Math.max(0, Math.min(1.16, s.lift.value));
    const liftClamped = Math.max(0, Math.min(1, lift));
    const jelly = Math.max(-0.22, Math.min(0.24, s.jelly.value));
    const stretchPx = s.stretch.value;

    const glassAlpha = smoothstep01(0.0, 0.22, liftClamped);
    const restAlpha = 1 - smoothstep01(0.0, 0.40, liftClamped);

    // 1. Edge rubber-band slide ONLY on overdrag
    if (navRef.current) {
      if (Math.abs(stretchPx) > 0.05) {
        lastNavZeroRef.current = false;
        navRef.current.style.transform = `translate3d(${stretchPx.toFixed(2)}px, 0, 0)`;
      } else if (!lastNavZeroRef.current) {
        lastNavZeroRef.current = true;
        navRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
      }
    }

    // 2. Exact rest-to-lifted scale + unmistakable juicy liquid stretch & deceleration squash
    const restScaleX = baseLensW / fullLiftedW;
    const restScaleY = H / fullLiftedH;
    const baseSx = restScaleX + (1 - restScaleX) * lift;
    const baseSy = restScaleY + (1 - restScaleY) * lift;
    const boxSx = Math.max(restScaleX, baseSx * (1 + jelly * 0.85));
    const boxSy = Math.max(restScaleY, baseSy * (1 - jelly * 0.65));

    const liveW = fullLiftedW * boxSx;
    const liveH = fullLiftedH * boxSy;

    const rawCenterX = (pos + 0.5) * sw;
    const restCenterX = Math.max(baseLensW * 0.5, Math.min(W - baseLensW * 0.5, rawCenterX));
    const lensCenterX = restCenterX + (rawCenterX - restCenterX) * liftClamped;

    // 3. Resting sunken glass platter
    if (platterRef.current) {
      const pTx = lensCenterX - baseLensW * 0.5;
      const pScale = 1 + 0.025 * liftClamped;
      platterRef.current.style.opacity = restAlpha.toFixed(3);
      platterRef.current.style.transform = `translate3d(${pTx.toFixed(2)}px, 0, 0) scale(${pScale.toFixed(4)})`;
    }

    // 4. ZERO-OVERLAP Dual GPU Inverse-Translated Clip Windows for outside icons!
    const liveHalfW = liveW * 0.5;
    const cutLeft = Math.max(0, Math.min(W, lensCenterX - liveHalfW + 2.0));
    const cutRight = Math.max(0, Math.min(W, lensCenterX + liveHalfW - 2.0));

    if (baseLeftClipRef.current && baseLeftInnerRef.current) {
      baseLeftClipRef.current.style.transform = `translate3d(${(cutLeft - W).toFixed(2)}px, 0, 0)`;
      baseLeftInnerRef.current.style.transform = `translate3d(${(W - cutLeft).toFixed(2)}px, 0, 0)`;
    }
    if (baseRightClipRef.current && baseRightInnerRef.current) {
      baseRightClipRef.current.style.transform = `translate3d(${cutRight.toFixed(2)}px, 0, 0)`;
      baseRightInnerRef.current.style.transform = `translate3d(${(-cutRight).toFixed(2)}px, 0, 0)`;
    }

    // 5. Continuous GPU elevation shadow pill
    const isLifted = liftClamped > 0.02;
    const boxTx = lensCenterX - fullLiftedW * 0.5;
    const boxTy = H * 0.5 - fullLiftedH * 0.5;
    const boxTransform = `translate3d(${boxTx.toFixed(2)}px, ${boxTy.toFixed(2)}px, 0) scale(${boxSx.toFixed(4)}, ${boxSy.toFixed(4)})`;

    if (lensShadowRef.current) {
      lensShadowRef.current.style.transform = boxTransform;
      lensShadowRef.current.style.opacity = glassAlpha.toFixed(3);
    }

    // 6. Overhanging droplet container (fixed CSS size -> pure GPU transform!)
    if (lensBoxRef.current) {
      lensBoxRef.current.style.transform = boxTransform;
      if (lastLiftedRef.current !== isLifted) {
        lastLiftedRef.current = isLifted;
        lensBoxRef.current.dataset.lifted = isLifted ? 'true' : 'false';
      }
    }

    const engine = webglEngineRef.current;
    const useLiveWebGL = Boolean(
      engine && engine.isReady && isUltraRef.current && !reducedMotionRef.current,
    );
    const webglAlpha = useLiveWebGL ? smoothstep01(0.02, 0.24, liftClamped) : 0;
    const itemScale = 1 + LENS_MAGNIFY * liftClamped;
    const itemLiftY = -1.0 * liftClamped;

    // 7. Native crisp Retina DOM active content (skip invisible transforms once WebGL covers 100%)
    if (!useLiveWebGL || webglAlpha < 0.995) {
      if (innerTrackRef.current) {
        const invSx = 1 / boxSx;
        const invSy = 1 / boxSy;
        const innerTx = fullLiftedW * 0.5 - lensCenterX * invSx;
        const innerTy = fullLiftedH * 0.5 - H * 0.5 * invSy;
        innerTrackRef.current.style.transform = `translate3d(${innerTx.toFixed(2)}px, ${innerTy.toFixed(2)}px, 0) scale(${invSx.toFixed(4)}, ${invSy.toFixed(4)})`;
      }
      const itemTransform =
        liftClamped > 0.004
          ? `translate3d(0, ${itemLiftY.toFixed(2)}px, 0) scale(${itemScale.toFixed(4)})`
          : 'translate3d(0, 0, 0)';
      for (let i = 0; i < DOCK_COUNT; i++) {
        const span = innerItemRefs.current[i];
        if (span) span.style.transform = itemTransform;
      }
    }

    // 8. Real-time prism_ui liquid_glass.frag WebGL Droplet Pass (10-tap mipmap LOD, 0ms when idle!)
    const gVal = Math.max(0, s.glow.value);
    const glowStrength = gVal * gVal;
    if (useLiveWebGL && engine && webglCanvasRef.current) {
      if (webglAlpha > 0.004) {
        engine.render({
          centerX: lensCenterX,
          centerY: H * 0.5,
          lensW: liveW,
          lensH: liveH,
          lift: liftClamped,
          magnify: itemScale,
          contentOffsetY: itemLiftY,
          glowX: glowAtRef.current.x,
          glowStrength,
          glowSpread: Math.max(0, s.glowSpread.value),
        });
      }
      webglCanvasRef.current.style.opacity = webglAlpha.toFixed(3);
      if (magnifyLayerRef.current) {
        const hideMag = webglAlpha >= 0.995;
        if (!hideMag || !lastMagnifyHiddenRef.current) {
          lastMagnifyHiddenRef.current = hideMag;
          magnifyLayerRef.current.style.opacity = hideMag ? '0' : (1 - webglAlpha).toFixed(3);
        }
      }
      if (!lastFallbackHiddenRef.current) {
        lastFallbackHiddenRef.current = true;
        if (lensBackdropRef.current) lensBackdropRef.current.style.opacity = '0';
        if (rimImgRef.current) rimImgRef.current.style.opacity = '0';
      }
      if (lensBoxRef.current && lastGlassEngineRef.current !== 'webgl-prism-frag') {
        lastGlassEngineRef.current = 'webgl-prism-frag';
        lensBoxRef.current.dataset.glassEngine = 'webgl-prism-frag';
      }
    } else {
      // Graceful non-WebGL fallback
      if (webglCanvasRef.current) webglCanvasRef.current.style.opacity = '0';
      if (magnifyLayerRef.current) {
        lastMagnifyHiddenRef.current = false;
        magnifyLayerRef.current.style.opacity = '1';
      }
      lastFallbackHiddenRef.current = false;
      if (lensBackdropRef.current) lensBackdropRef.current.style.opacity = glassAlpha.toFixed(3);
      if (rimImgRef.current) rimImgRef.current.style.opacity = glassAlpha.toFixed(3);
      if (lensBoxRef.current && lastGlassEngineRef.current !== 'compositor-sdf') {
        lastGlassEngineRef.current = 'compositor-sdf';
        lensBoxRef.current.dataset.glassEngine = 'compositor-sdf';
      }
    }

    // 9. Dock track subtle pointer touch-glow orb
    if (touchGlowRef.current) {
      if (glowStrength > 0.01) {
        const gScale = 0.65 + 1.35 * Math.max(0, s.glowSpread.value);
        const gx = glowAtRef.current.x - 48;
        touchGlowRef.current.style.opacity = (glowStrength * (isLightRef.current ? 0.42 : 0.30)).toFixed(3);
        touchGlowRef.current.style.transform = `translate3d(${gx.toFixed(1)}px, 0, 0) scale(${gScale.toFixed(3)})`;
      } else if (touchGlowRef.current.style.opacity !== '0') {
        touchGlowRef.current.style.opacity = '0';
      }
    }
  }, []);

  // Single unified VSync-aligned rAF loop with monotonic clock
  const startLoop = useCallback(() => {
    if (rafIdRef.current !== null) return;

    const tick = (rafMs: number) => {
      const s = springsRef.current;
      if (!s) {
        rafIdRef.current = null;
        return;
      }
      const nowSec = nowClockSec(rafMs);

      const lensActive = s.lens.step(nowSec);
      const liftActive = s.lift.step(nowSec);
      const stretchActive = s.stretch.step(nowSec);
      const glowActive = s.glow.step(nowSec);
      const glowSpreadActive = s.glowSpread.step(nowSec);

      if (!reducedMotionRef.current) {
        const vel = s.lens.velocity;
        const braking = Math.max(0, -s.lens.acceleration * Math.sign(vel));
        const jellyTarget =
          JELLY_STRETCH * prismSaturate(Math.abs(vel) / JELLY_SPEED) -
          JELLY_SQUASH * prismSaturate(braking / JELLY_BRAKE);
        if (Math.abs(jellyTarget - s.jelly.target) > 0.012) {
          s.jelly.springTo(jellyTarget, PRISM_SPRINGS.jelly, nowSec);
        }
      }
      const jellyActive = s.jelly.step(nowSec);

      const releaseThreshold = dragReleaseRef.current ? 0.28 : 0.14;
      if (
        droppingRef.current &&
        pointerRef.current === null &&
        (dragReleaseRef.current || s.lift.value >= LIFT_SNAP) &&
        Math.abs(s.lens.target - s.lens.value) <= releaseThreshold
      ) {
        droppingRef.current = false;
        dragReleaseRef.current = false;
        s.lift.springTo(0, PRISM_SPRINGS.lift, nowSec);
      }

      applyVisualFrame();

      const anyRunning =
        lensActive ||
        liftActive ||
        jellyActive ||
        stretchActive ||
        glowActive ||
        glowSpreadActive ||
        droppingRef.current;

      if (anyRunning) {
        rafIdRef.current = window.requestAnimationFrame(tick);
      } else {
        rafIdRef.current = null;
      }
    };

    rafIdRef.current = window.requestAnimationFrame(tick);
  }, [applyVisualFrame, nowClockSec]);

  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight || 54;
      if (w <= 0) return;
      if (Math.abs(w - dimsRef.current.width) < 0.25 && Math.abs(h - dimsRef.current.height) < 0.25) {
        return;
      }
      dimsRef.current = { width: w, height: h };
      setTrackDims({ width: w, height: h });
      applyVisualFrame();
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [applyVisualFrame]);

  useLayoutEffect(() => {
    applyVisualFrame();
  }, [trackDims, isLightTheme, applyVisualFrame]);

  // Initialize & pre-warm the droplet WebGL shader ONCE (0 shader compiles / 0 texture uploads during motion!)
  useEffect(() => {
    const canvas = webglCanvasRef.current;
    const sourceTrack = innerTrackRef.current;
    const { width: W, height: H } = trackDims;
    if (!canvas || !sourceTrack || W <= 0 || H <= 0) return;

    let engine = webglEngineRef.current;
    if (!engine) {
      engine = LiquidGlassDropletEngine.create(canvas, 'dock');
      webglEngineRef.current = engine;
    }
    if (!engine) {
      setNeedsFallbackRim(true);
      return;
    }
    setNeedsFallbackRim(false);

    const baseLensW = W / DOCK_COUNT + LENS_REST_OVERLAP;
    const fullLiftedW = baseLensW + LENS_GROWTH_X * 2;
    const fullLiftedH = H + LENS_GROWTH_Y * 2;
    engine.resizeDropletBuffer(fullLiftedW, fullLiftedH);

    let cancelled = false;
    const runBake = async () => {
      try {
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
      } catch {
        // Ignore font readiness errors
      }
      if (cancelled || !engine) return;
      const ok = await engine.bakeScene(sourceTrack, W, H, glassMode.isLight);
      if (!ok || cancelled) return;
      // Pre-warm GPU pipeline with 1 invisible draw so Frame 1 of lift-up has 0ms shader compile stall!
      engine.render({
        centerX: (activeIdxRef.current + 0.5) * (W / DOCK_COUNT),
        centerY: H * 0.5,
        lensW: baseLensW,
        lensH: H,
        lift: 0.01,
        magnify: 1,
        contentOffsetY: 0,
        glowX: 0,
        glowStrength: 0,
        glowSpread: 0,
      });
      applyVisualFrame();
    };
    let idleId: number | null = null;
    const timer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(() => {
          void runBake();
        }, { timeout: 500 });
      } else {
        void runBake();
      }
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [trackDims, glassMode, school.id, applyVisualFrame]);

  useEffect(() => {
    return () => {
      if (webglEngineRef.current) {
        webglEngineRef.current.dispose();
        webglEngineRef.current = null;
      }
    };
  }, []);

  // Only start external travel animation when route changed outside pointer interaction
  useEffect(() => {
    const s = springsRef.current;
    if (!s || pointerRef.current !== null) return;
    const nowSec = nowClockSec();
    if (reducedMotion) {
      s.lens.jumpTo(activeIdx);
      s.lift.jumpTo(0);
      s.jelly.jumpTo(0);
      applyVisualFrame();
      return;
    }
    if (Math.abs(s.lens.target - activeIdx) > 1e-3) {
      s.lift.springTo(1, PRISM_SPRINGS.lift, nowSec);
      s.lens.springTo(activeIdx, PRISM_SPRINGS.travel, nowSec);
      droppingRef.current = true;
      startLoop();
    }
  }, [activeIdx, reducedMotion, applyVisualFrame, nowClockSec, startLoop]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) window.cancelAnimationFrame(rafIdRef.current);
      if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    };
  }, []);

  const positionFromClientX = (clientX: number, rectLeft: number, rectWidth: number): number => {
    const sw = rectWidth / DOCK_COUNT;
    const raw = (clientX - rectLeft) / sw - 0.5;
    if (raw < 0) return prismRubberBand(raw, OVERDRAG_SLOTS);
    if (raw > LAST_INDEX) return LAST_INDEX + prismRubberBand(raw - LAST_INDEX, OVERDRAG_SLOTS);
    return raw;
  };

  const indexFromPosition = (pos: number): number =>
    Math.max(0, Math.min(LAST_INDEX, Math.round(pos)));

  const finishPointer = useCallback(
    (pointerId: number, canceled: boolean) => {
      const p = pointerRef.current;
      const s = springsRef.current;
      if (!p || !s || p.id !== pointerId) return;

      pointerRef.current = null;
      const wasDragging = p.dragging;
      let tickedInGesture = p.didTickOnMove;
      let targetIdx = canceled ? activeIdxRef.current : p.pressedIndex;

      if (p.captured) {
        try {
          if (trackRef.current?.hasPointerCapture(pointerId)) {
            trackRef.current.releasePointerCapture(pointerId);
          }
        } catch {
          // Ignore
        }
      }

      const nowSec = nowClockSec();
      if (!canceled && wasDragging && p.velSamples.length >= 2) {
        const first = p.velSamples[0];
        const last = p.velSamples[p.velSamples.length - 1];
        const dt = last.t - first.t;
        const staleGap = nowSec - last.t;
        if (staleGap < 0.085 && dt > 0.008) {
          const vxPxPerSec = (last.x - first.x) / dt;
          const sw = p.rectWidth / DOCK_COUNT;
          const rawLead = (vxPxPerSec / Math.max(sw, 1)) * 0.085;
          const clampedLead = Math.max(-2.6, Math.min(2.6, rawLead));
          const flung = Math.max(0, Math.min(LAST_INDEX, Math.round(s.lens.value + clampedLead)));
          if (flung !== targetIdx) {
            targetIdx = flung;
            tickedInGesture = true;
            triggerSensory('tick');
          }
        }
      }

      if (wasDragging) {
        setScrubbingDom(false);
      }

      if (reducedMotionRef.current) {
        s.lens.jumpTo(targetIdx);
        s.lift.jumpTo(0);
        s.stretch.jumpTo(0);
        s.glow.jumpTo(0);
        s.jelly.jumpTo(0);
        applyVisualFrame();
      } else {
        droppingRef.current = true;
        dragReleaseRef.current = wasDragging;
        if (Math.abs(s.lens.target - targetIdx) > 1e-3 || wasDragging) {
          s.lens.springTo(
            targetIdx,
            wasDragging ? PRISM_SPRINGS.release : PRISM_SPRINGS.travel,
            nowSec,
            11.5,
          );
        }
        s.stretch.springTo(0, PRISM_SPRINGS.press, nowSec);
        s.glow.springTo(0, PRISM_SPRINGS.glowOut, nowSec);
        s.glowSpread.springTo(1, PRISM_SPRINGS.glowOut, nowSec);
        applyVisualFrame();
        startLoop();
      }

      // Commit navigation IMMEDIATELY on pointerup for BOTH taps & drags
      const targetItem = dockItems[targetIdx];
      if (!canceled && targetItem) {
        suppressNextClickRef.current = true;
        if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
        suppressTimerRef.current = window.setTimeout(() => {
          suppressNextClickRef.current = false;
          suppressTimerRef.current = null;
        }, 140);

        if (targetIdx !== activeIdxRef.current) {
          recordTabNavigation(pathname, targetItem.to);
          if (!tickedInGesture) {
            triggerSensory('tick');
          }
          navigate(targetItem.to);
        }
      }
    },
    [applyVisualFrame, dockItems, navigate, nowClockSec, pathname, setScrubbingDom, startLoop],
  );

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (pointerRef.current !== null) {
      finishPointer(pointerRef.current.id, true);
    }

    suppressNextClickRef.current = false;
    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = null;
    }

    const el = trackRef.current;
    const s = springsRef.current;
    if (!el || !s) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;

    const nowSec = nowClockSec();
    const pos = positionFromClientX(e.clientX, rect.left, rect.width);
    const idx = indexFromPosition(pos);

    let capturedOnDown = false;
    try {
      el.setPointerCapture(e.pointerId);
      capturedOnDown = true;
    } catch {
      // Ignore synthetic pointers
    }

    pointerRef.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      rectLeft: rect.left,
      rectWidth: rect.width,
      rectHeight: rect.height || 54,
      pressedIndex: idx,
      dragging: false,
      captured: capturedOnDown,
      didTickOnMove: false,
      velSamples: [{ x: e.clientX, t: nowSec }],
    };

    droppingRef.current = false;
    dragReleaseRef.current = false;
    glowAtRef.current = { x: e.clientX - rect.left };

    if (!reducedMotion) {
      s.lift.springTo(1, PRISM_SPRINGS.lift, nowSec);
      s.lens.springTo(idx, PRISM_SPRINGS.travel, nowSec);
      // Visual press-squash ripple only (no initial-press haptic buzz; tick fires strictly on slot crossing or tab switch)
      s.jelly.springTo(-0.09, PRISM_SPRINGS.jelly, nowSec);
      s.glowSpread.jumpTo(0);
      s.glow.springTo(1, PRISM_SPRINGS.glowIn, nowSec);
      startLoop();
    } else {
      s.lens.jumpTo(idx);
      applyVisualFrame();
    }
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pointerRef.current;
    const s = springsRef.current;
    if (!p || !s || p.id !== e.pointerId) return;

    const nowSec = nowClockSec();
    const dx = e.clientX - p.startX;
    const dy = e.clientY - p.startY;

    glowAtRef.current = { x: e.clientX - p.rectLeft };

    const coalesced =
      typeof e.nativeEvent.getCoalescedEvents === 'function'
        ? e.nativeEvent.getCoalescedEvents()
        : null;
    if (coalesced && coalesced.length > 0) {
      for (let i = 0; i < coalesced.length; i++) {
        const ce = coalesced[i];
        const ts = ce.timeStamp ? ce.timeStamp / 1000 : nowSec;
        p.velSamples.push({ x: ce.clientX, t: Math.min(nowSec, Math.max(p.velSamples[p.velSamples.length - 1]?.t ?? ts, ts)) });
      }
    } else {
      p.velSamples.push({ x: e.clientX, t: nowSec });
    }
    while (p.velSamples.length > 2 && nowSec - p.velSamples[0].t > 0.1) {
      p.velSamples.shift();
    }

    if (!p.dragging) {
      if (Math.abs(dy) > VERTICAL_CANCEL_SLOP_PX && Math.abs(dy) > Math.abs(dx) * 1.6) {
        finishPointer(e.pointerId, true);
        return;
      }
      if (Math.abs(dx) < TOUCH_SLOP_PX) {
        return;
      }
      p.dragging = true;
      setScrubbingDom(true);
      if (!p.captured) {
        try {
          trackRef.current?.setPointerCapture(e.pointerId);
          p.captured = true;
        } catch {
          // Ignore synthetic pointers
        }
      }
    }

    const localX = e.clientX - p.rectLeft;
    const overshoot = localX - Math.max(0, Math.min(p.rectWidth, localX));
    const stretchTarget = prismRubberBand(overshoot, p.rectHeight * PULL_LIMIT_RATIO);

    const pos = positionFromClientX(e.clientX, p.rectLeft, p.rectWidth);
    const nextIdx = indexFromPosition(pos);

    if (reducedMotion) {
      s.lens.jumpTo(nextIdx);
      applyVisualFrame();
    } else {
      s.stretch.springTo(stretchTarget, PRISM_SPRINGS.track, nowSec);
      s.lens.springTo(pos, PRISM_SPRINGS.follow, nowSec);
      startLoop();
    }

    if (nextIdx !== p.pressedIndex) {
      p.pressedIndex = nextIdx;
      p.didTickOnMove = true;
      triggerSensory('tick');
    }
  };

  const hasDims = trackDims.width > 0;
  const fixedBaseLensW = hasDims ? trackDims.width / DOCK_COUNT + LENS_REST_OVERLAP : 0;
  const fixedFullLiftedW = fixedBaseLensW + LENS_GROWTH_X * 2;
  const fixedFullLiftedH = trackDims.height + LENS_GROWTH_Y * 2;

  // Non-WebGL fallback rim PNG & SVG optical filter ID (`#prism-lens-content-optics`)
  const rimSrc = useMemo(
    () =>
      hasDims && (needsFallbackRim || !glassMode.isUltra)
        ? getSpecularRimForSize(fixedFullLiftedW, fixedFullLiftedH, !isLightTheme)
        : '',
    [hasDims, needsFallbackRim, glassMode.isUltra, fixedFullLiftedW, fixedFullLiftedH, isLightTheme],
  );

  const renderBaseIconsRow = (withAriaDot: boolean) => (
    <>
      {dockItems.map(({ to, label, Icon, match }) => {
        const active = match(pathname);
        return (
          <div
            key={`base-vis-${to}`}
            className="flex min-h-[54px] flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[10.5px] font-medium"
          >
            <span className="relative flex items-center justify-center">
              <Icon className="h-[19px] w-[19px] text-on-surface-variant" strokeWidth={1.9} />
              {to === '/' && pendingCount > 0 && !active && (
                <span
                  aria-label={withAriaDot ? `${pendingCount} 项待审` : undefined}
                  aria-hidden={withAriaDot ? undefined : true}
                  className="absolute -top-0.5 -right-2 h-1.5 w-1.5 rounded-full bg-primary"
                />
              )}
            </span>
            <span className="text-on-surface-variant">{label}</span>
          </div>
        );
      })}
    </>
  );

  return (
    <div
      data-testid="bottom-dock"
      className="pointer-events-none fixed left-0 right-0 z-40 mx-auto flex w-full max-w-[390px] items-center justify-center px-4 dock-bottom-safe"
    >
      {/* Zero-overhead CSS Floating AI Orb positioned ABOVE the right end */}
      {showAiOrb && (
        <div
          ref={aiOrbWrapRef}
          className="prism-ai-orb-enter pointer-events-auto absolute -top-[54px] right-4 z-40 transition-opacity duration-150"
        >
          <button
            type="button"
            data-testid="dock-ai-orb"
            aria-label="唤起页内 AI 快捷助手"
            onClick={() => {
              triggerSensory('morph');
              if (onOpenAiDrawer) {
                onOpenAiDrawer();
              } else {
                recordTabNavigation(pathname, '/portal');
                navigate('/portal');
              }
            }}
            className="prism-elastic-glass-btn prism-ai-orb-surface relative flex h-11 w-11 items-center justify-center rounded-full text-cyan-aurora"
          >
            <Sparkles className="h-4 w-4" />
            <span
              aria-hidden="true"
              className="absolute top-0.5 right-0.5 h-2 w-2 rounded-full border border-surface bg-emerald-aurora shadow-glow-emerald"
            />
          </button>
        </div>
      )}

      {/* Overflow-visible frosted glass capsule */}
      <nav
        ref={navRef}
        aria-label="UniX 底部导航"
        className="pointer-events-auto liquid-dock-shell relative flex w-full items-center overflow-visible rounded-full p-1 will-change-transform"
      >
        {/* Clipped internal GPU touch-glow orb */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
        >
          <div
            ref={touchGlowRef}
            style={{
              background: isLightTheme
                ? 'radial-gradient(circle, rgba(255,255,255,0.58) 0%, rgba(255,255,255,0.14) 52%, transparent 72%)'
                : 'radial-gradient(circle, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.04) 52%, transparent 72%)',
            }}
            className="absolute -top-4 left-0 h-24 w-24 rounded-full opacity-0 will-change-transform"
          />
        </div>

        {/* Interactive Scrubbing Track */}
        <div
          ref={trackRef}
          data-testid="dock-scrub-track"
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={(e) => finishPointer(e.pointerId, false)}
          onPointerCancel={(e) => finishPointer(e.pointerId, true)}
          className="relative flex flex-1 select-none touch-none items-center justify-between overflow-visible"
        >
          {/* Layer 1: Resting sunken glass platter */}
          {hasDims && (
            <div
              ref={platterRef}
              aria-hidden="true"
              style={{
                width: fixedBaseLensW,
                height: trackDims.height,
                transformOrigin: 'center center',
              }}
              className="prism-dock-rest-platter pointer-events-none absolute top-0 left-0 z-0 rounded-full will-change-transform"
            />
          )}

          {/* Layer 2a: ZERO-OVERLAP Dual GPU Clipped Outside Icons */}
          {hasDims && (
            <div
              data-allow-horizontal-scroll=""
              className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-full"
            >
              <div
                ref={baseLeftClipRef}
                style={{ width: trackDims.width, height: trackDims.height }}
                className="absolute top-0 left-0 overflow-hidden will-change-transform"
              >
                <div
                  ref={baseLeftInnerRef}
                  style={{ width: trackDims.width, height: trackDims.height }}
                  className="flex items-center justify-between will-change-transform"
                >
                  {renderBaseIconsRow(true)}
                </div>
              </div>
              <div
                ref={baseRightClipRef}
                aria-hidden="true"
                style={{ width: trackDims.width, height: trackDims.height }}
                className="absolute top-0 left-0 overflow-hidden will-change-transform"
              >
                <div
                  ref={baseRightInnerRef}
                  style={{ width: trackDims.width, height: trackDims.height }}
                  className="flex items-center justify-between will-change-transform"
                >
                  {renderBaseIconsRow(false)}
                </div>
              </div>
            </div>
          )}

          {/* Layer 2b: Semantic Accessible Interactive Links */}
          <div className="relative z-10 flex flex-1 items-center justify-between">
            {dockItems.map(({ to, label, ariaLabel, testId, Icon, match }) => {
              const active = match(pathname);
              return (
                <Link
                  key={to}
                  to={to}
                  data-testid={testId}
                  aria-label={ariaLabel}
                  aria-current={active ? 'page' : undefined}
                  draggable={false}
                  onClick={(e) => {
                    if (suppressNextClickRef.current) {
                      suppressNextClickRef.current = false;
                      e.preventDefault();
                      return;
                    }
                    if (!active) {
                      e.preventDefault();
                      recordTabNavigation(pathname, to);
                      triggerSensory('tick');
                      navigate(to);
                    }
                  }}
                  className="relative flex min-h-[54px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-1.5 text-[10.5px] font-medium outline-none"
                >
                  {hasDims ? (
                    <span className="sr-only">{label}</span>
                  ) : (
                    <>
                      <span className="relative flex items-center justify-center">
                        <Icon
                          className={`h-[19px] w-[19px] ${
                            active ? 'text-prism-accent' : 'text-on-surface-variant'
                          }`}
                          strokeWidth={1.9}
                        />
                        {to === '/' && pendingCount > 0 && !active && (
                          <span
                            aria-label={`${pendingCount} 项待审`}
                            className="absolute -top-0.5 -right-2 h-1.5 w-1.5 rounded-full bg-primary"
                          />
                        )}
                      </span>
                      <span
                        className={
                          active
                            ? 'font-semibold text-prism-accent'
                            : 'text-on-surface-variant'
                        }
                      >
                        {label}
                      </span>
                    </>
                  )}
                </Link>
              );
            })}
          </div>

          {/* Layer 2.5: Static GPU Elevation Shadow Pill */}
          {hasDims && (
            <div
              ref={lensShadowRef}
              aria-hidden="true"
              style={{
                width: fixedFullLiftedW,
                height: fixedFullLiftedH,
                transformOrigin: 'center center',
                boxShadow: isLightTheme
                  ? '0 10px 26px -6px rgba(15,23,42,0.20), 0 2px 6px rgba(15,23,42,0.10)'
                  : '0 10px 30px -4px rgba(0,0,0,0.62), 0 2px 6px rgba(0,0,0,0.30)',
              }}
              className="pointer-events-none absolute top-0 left-0 z-[19] rounded-full opacity-0 will-change-transform"
            />
          )}

          {/* Layer 3: Real-Time `liquid_glass.frag` WebGL Water Droplet (+ crisp Retina resting DOM) */}
          {hasDims && (
            <div
              ref={lensBoxRef}
              data-testid="liquid-glass-lens"
              data-scrubbing="false"
              data-lifted="false"
              data-glass-engine="webgl-prism-frag"
              aria-hidden="true"
              style={{
                width: fixedFullLiftedW,
                height: fixedFullLiftedH,
                transformOrigin: 'center center',
              }}
              className="liquid-glass-droplet pointer-events-none absolute top-0 left-0 z-20 overflow-hidden rounded-full will-change-transform"
            >
              {/* 3a. Non-WebGL fallback sheen */}
              <div
                ref={lensBackdropRef}
                style={{
                  background: isLightTheme
                    ? 'linear-gradient(180deg, rgba(255,255,255,0.48) 0%, rgba(255,255,255,0.06) 38%, rgba(255,255,255,0.02) 66%, rgba(255,255,255,0.24) 100%)'
                    : 'linear-gradient(180deg, rgba(255,255,255,0.13) 0%, rgba(255,255,255,0.02) 34%, rgba(255,255,255,0.0) 64%, rgba(255,255,255,0.07) 100%)',
                }}
                className="pointer-events-none absolute inset-0 rounded-full opacity-0"
              />

              {/* 3b. Native Crisp Retina Active Content (visible at rest & source for exact WebGL texture bake) */}
              <div
                ref={magnifyLayerRef}
                data-testid="liquid-lens-magnify-layer"
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
              >
                <div
                  ref={innerTrackRef}
                  style={{
                    width: trackDims.width,
                    height: trackDims.height,
                    transformOrigin: '0 0',
                  }}
                  className="absolute top-0 left-0 flex items-center justify-between will-change-transform"
                >
                  {dockItems.map(({ to, label, Icon }, idx) => (
                    <div
                      key={`lens-item-${to}`}
                      className="flex min-h-[54px] flex-1 flex-col items-center justify-center py-1.5 text-[10.5px] font-semibold"
                    >
                      <span
                        ref={(node) => {
                          innerItemRefs.current[idx] = node;
                        }}
                        style={{ color: 'var(--prism-accent, #FF5E3A)' }}
                        className="flex flex-col items-center justify-center gap-0.5 will-change-transform"
                      >
                        <Icon className="h-[19px] w-[19px]" strokeWidth={2.25} />
                        <span>{label}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3c. Authentic prism_ui GLSL Droplet Canvas (Pass 1 Dock-Border Rainbow + Pass 2 Liquid Icon Wrap!) */}
              <canvas
                ref={webglCanvasRef}
                data-testid="liquid-lens-webgl-canvas"
                className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
              />

              {/* 3d. Non-WebGL fallback rim PNG */}
              {rimSrc && (
                <img
                  ref={rimImgRef}
                  src={rimSrc}
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
                />
              )}
            </div>
          )}
        </div>
      </nav>
    </div>
  );
}
