/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 * Liquid glass segmented control optics adapted from `chen08209/prism_ui` (GNU GPL-3.0).
 */

import { useReducedMotion } from 'motion/react';
import {
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { LiquidGlassDropletEngine } from '../services/liquidGlassDropletWebGL';
import { getSpecularRimForSize } from '../services/liquidGlassOptics';
import {
  PRISM_SPRINGS,
  PrismSpring,
  prismRubberBand,
  prismSaturate,
} from '../utils/prismSpring';
import { triggerSensory } from '../utils/sensory';

export interface PrismSegmentOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly testId?: string;
}

export interface PrismSegmentedControlProps<T extends string> {
  readonly options: readonly PrismSegmentOption<T>[];
  readonly value: T;
  readonly onChange: (next: T) => void;
  readonly ariaLabel: string;
  readonly testId?: string;
  readonly className?: string;
}

const SEG_LENS_GROWTH_X = 9;
const SEG_LENS_GROWTH_Y = 7;
const SEG_MAGNIFY = 0.1;
const SEG_LIFT_SNAP = 0.94;
const SEG_JELLY_SPEED = 2.1;
const SEG_JELLY_STRETCH = 0.16;
const SEG_JELLY_BRAKE = 20.0;
const SEG_JELLY_SQUASH = 0.12;
const SEG_OVERDRAG = 0.28;
const SEG_TOUCH_SLOP = 4;

interface VelSample {
  x: number;
  t: number;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Real-Time `prism_ui` GLSL Liquid Glass SegmentedControl.
 * - Zero extra inner rounded corners: exact `fixedSlotW / fixedFullW` rest match + `scale(lift)` glass formation.
 * - Zero text overlap via dual GPU inverse-translated clip windows.
 * - Authentic 2-pass WebGL droplet shader (track border rainbow refraction + velvety Vogel-disc icon dispersion).
 */
export function PrismSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  testId,
  className = '',
}: Readonly<PrismSegmentedControlProps<T>>) {
  const reducedMotion = useReducedMotion();

  const activeIdx = Math.max(
    0,
    options.findIndex((opt) => opt.value === value),
  );
  const lastIdx = Math.max(0, options.length - 1);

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
  const isUltraRef = useRef(glassMode.isUltra);
  isUltraRef.current = glassMode.isUltra;
  const lastLiftedRef = useRef<boolean>(false);
  const lastClockSecRef = useRef<number>(0);
  const nowClockSec = useCallback((ms?: number) => {
    const next = Math.max(lastClockSecRef.current, (ms ?? performance.now()) / 1000);
    lastClockSecRef.current = next;
    return next;
  }, []);
  const lastGlassEngineRef = useRef<string>('');
  const lastFallbackHiddenRef = useRef<boolean>(false);
  const lastMagnifyHiddenRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const sync = () => {
      const ds = document.documentElement.dataset;
      const nextLight = ds.prismBrightness === 'light';
      const nextUltra = ds.prismGlass !== 'standard';
      const nextSig = `${ds.prismBrightness || ''}|${ds.prismSeed || ''}|${ds.prismStyle || ''}`;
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

  const trackRef = useRef<HTMLDivElement>(null);
  const baseLeftClipRef = useRef<HTMLDivElement>(null);
  const baseLeftInnerRef = useRef<HTMLDivElement>(null);
  const baseRightClipRef = useRef<HTMLDivElement>(null);
  const baseRightInnerRef = useRef<HTMLDivElement>(null);
  const restThumbRef = useRef<HTMLDivElement>(null);
  const lensShadowRef = useRef<HTMLDivElement>(null);
  const lensBoxRef = useRef<HTMLDivElement>(null);
  const lensBackdropRef = useRef<HTMLDivElement>(null);
  const magnifyLayerRef = useRef<HTMLDivElement>(null);
  const innerTrackRef = useRef<HTMLDivElement>(null);
  const innerItemRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const rimImgRef = useRef<HTMLImageElement>(null);
  const webglCanvasRef = useRef<HTMLCanvasElement>(null);
  const webglEngineRef = useRef<LiquidGlassDropletEngine | null>(null);

  const [dims, setDims] = useState({ width: 0, height: 36 });
  const [needsFallbackRim, setNeedsFallbackRim] = useState(false);
  const dimsRef = useRef({ width: 0, height: 36 });
  const activeIdxRef = useRef(activeIdx);
  activeIdxRef.current = activeIdx;
  const lastIdxRef = useRef(lastIdx);
  lastIdxRef.current = lastIdx;
  const reducedMotionRef = useRef(Boolean(reducedMotion));
  reducedMotionRef.current = Boolean(reducedMotion);

  const springsRef = useRef<{
    pos: PrismSpring;
    lift: PrismSpring;
    jelly: PrismSpring;
  } | null>(null);
  if (!springsRef.current) {
    springsRef.current = {
      pos: new PrismSpring(activeIdx, 1e-3),
      lift: new PrismSpring(0, 1e-3),
      jelly: new PrismSpring(0, 3e-3),
    };
  }

  const pointerRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    rectLeft: number;
    rectWidth: number;
    pressedIdx: number;
    dragging: boolean;
    captured: boolean;
    didTickOnMove: boolean;
    velSamples: VelSample[];
  } | null>(null);
  const droppingRef = useRef(false);
  const dragReleaseRef = useRef(false);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);

  const applyFrame = useCallback(() => {
    const s = springsRef.current;
    const { width: W, height: H } = dimsRef.current;
    if (!s || W <= 0 || H <= 0 || options.length === 0) return;

    const sw = W / options.length;
    const fullLiftedW = sw + SEG_LENS_GROWTH_X * 2;
    const fullLiftedH = H + SEG_LENS_GROWTH_Y * 2;

    const pos = s.pos.value;
    const lift = Math.max(0, Math.min(1.15, s.lift.value));
    const liftClamped = Math.max(0, Math.min(1, lift));
    const jelly = Math.max(-0.18, Math.min(0.2, s.jelly.value));

    const centerX = (pos + 0.5) * sw;
    const isLifted = liftClamped > 0.02;

    const glassAlpha = smoothstep01(0.06, 0.30, liftClamped);
    const restAlpha = 1 - smoothstep01(0.0, 0.36, liftClamped);

    // 1. Resting thumb fades cleanly in place
    if (restThumbRef.current) {
      const rTx = centerX - sw * 0.5;
      const rScale = 1 + 0.02 * liftClamped;
      restThumbRef.current.style.opacity = restAlpha.toFixed(3);
      restThumbRef.current.style.transform = `translate3d(${rTx.toFixed(2)}px, 0, 0) scale(${rScale.toFixed(4)})`;
    }

    // 2. Exact rest-to-lifted scale matching restThumb 1:1 at rest + juicy liquid jelly stretch
    const restScaleX = sw / fullLiftedW;
    const restScaleY = H / fullLiftedH;
    const baseSx = restScaleX + (1 - restScaleX) * lift;
    const baseSy = restScaleY + (1 - restScaleY) * lift;
    const boxSx = Math.max(restScaleX, baseSx * (1 + jelly * 0.65));
    const boxSy = Math.max(restScaleY, baseSy * (1 - jelly * 0.5));
    const liveW = fullLiftedW * boxSx;
    const liveH = fullLiftedH * boxSy;

    const boxTx = centerX - fullLiftedW * 0.5;
    const boxTy = H * 0.5 - fullLiftedH * 0.5;
    const boxTransform = `translate3d(${boxTx.toFixed(2)}px, ${boxTy.toFixed(2)}px, 0) scale(${boxSx.toFixed(4)}, ${boxSy.toFixed(4)})`;

    // 3. ZERO-OVERLAP Dual GPU Clip Windows for outside labels
    const liveHalfW = liveW * 0.5;
    const cutLeft = Math.max(0, Math.min(W, centerX - liveHalfW + 2.0));
    const cutRight = Math.max(0, Math.min(W, centerX + liveHalfW - 2.0));

    if (baseLeftClipRef.current && baseLeftInnerRef.current) {
      baseLeftClipRef.current.style.transform = `translate3d(${(cutLeft - W).toFixed(2)}px, 0, 0)`;
      baseLeftInnerRef.current.style.transform = `translate3d(${(W - cutLeft).toFixed(2)}px, 0, 0)`;
    }
    if (baseRightClipRef.current && baseRightInnerRef.current) {
      baseRightClipRef.current.style.transform = `translate3d(${cutRight.toFixed(2)}px, 0, 0)`;
      baseRightInnerRef.current.style.transform = `translate3d(${(-cutRight).toFixed(2)}px, 0, 0)`;
    }

    // 4. Lifted shadow & droplet box transform
    if (lensShadowRef.current) {
      lensShadowRef.current.style.transform = boxTransform;
      lensShadowRef.current.style.opacity = glassAlpha.toFixed(3);
    }

    if (lensBoxRef.current) {
      lensBoxRef.current.style.transform = boxTransform;
      if (lastLiftedRef.current !== isLifted) {
        lastLiftedRef.current = isLifted;
        lensBoxRef.current.dataset.lifted = isLifted ? 'true' : 'false';
      }
    }

    // 5. Real-Time prism_ui WebGL Droplet Pass (10-tap mipmap LOD, 0ms when idle!)
    const engine = webglEngineRef.current;
    const useLiveWebGL = Boolean(
      engine && engine.isReady && isUltraRef.current && !reducedMotionRef.current,
    );
    const webglAlpha = useLiveWebGL ? smoothstep01(0.02, 0.24, liftClamped) : 0;
    const scale = 1 + SEG_MAGNIFY * liftClamped;

    // Native crisp Retina active DOM labels (skip invisible transforms once WebGL covers 100%)
    if (!useLiveWebGL || webglAlpha < 0.995) {
      if (innerTrackRef.current) {
        const invSx = 1 / boxSx;
        const invSy = 1 / boxSy;
        const innerTx = fullLiftedW * 0.5 - centerX * invSx;
        const innerTy = fullLiftedH * 0.5 - H * 0.5 * invSy;
        innerTrackRef.current.style.transform = `translate3d(${innerTx.toFixed(2)}px, ${innerTy.toFixed(2)}px, 0) scale(${invSx.toFixed(4)}, ${invSy.toFixed(4)})`;
      }
      const itemTf = liftClamped > 0.004 ? `scale(${scale.toFixed(4)})` : 'none';
      for (let i = 0; i < options.length; i++) {
        const node = innerItemRefs.current[i];
        if (node) node.style.transform = itemTf;
      }
    }

    if (useLiveWebGL && engine && webglCanvasRef.current) {
      if (webglAlpha > 0.004) {
        engine.render({
          centerX,
          centerY: H * 0.5,
          lensW: liveW,
          lensH: liveH,
          lift: liftClamped,
          magnify: scale,
          contentOffsetY: 0,
          glowX: centerX,
          glowStrength: 0,
          glowSpread: 0,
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
  }, [options.length]);

  const startLoop = useCallback(() => {
    if (rafIdRef.current !== null) return;
    const tick = (rafMs: number) => {
      const s = springsRef.current;
      if (!s) {
        rafIdRef.current = null;
        return;
      }
      const nowSec = nowClockSec(rafMs);
      const posActive = s.pos.step(nowSec);
      const liftActive = s.lift.step(nowSec);

      if (!reducedMotionRef.current) {
        const vel = s.pos.velocity;
        const braking = Math.max(0, -s.pos.acceleration * Math.sign(vel));
        const jellyTarget =
          SEG_JELLY_STRETCH * prismSaturate(Math.abs(vel) / SEG_JELLY_SPEED) -
          SEG_JELLY_SQUASH * prismSaturate(braking / SEG_JELLY_BRAKE);
        if (Math.abs(jellyTarget - s.jelly.target) > 0.012) {
          s.jelly.springTo(jellyTarget, PRISM_SPRINGS.jelly, nowSec);
        }
      }
      const jellyActive = s.jelly.step(nowSec);

      const releaseThreshold = dragReleaseRef.current ? 0.28 : 0.14;
      if (
        droppingRef.current &&
        pointerRef.current === null &&
        (dragReleaseRef.current || s.lift.value >= SEG_LIFT_SNAP) &&
        Math.abs(s.pos.target - s.pos.value) <= releaseThreshold
      ) {
        droppingRef.current = false;
        dragReleaseRef.current = false;
        s.lift.springTo(0, PRISM_SPRINGS.lift, nowSec);
      }

      applyFrame();

      if (posActive || liftActive || jellyActive || droppingRef.current) {
        rafIdRef.current = window.requestAnimationFrame(tick);
      } else {
        rafIdRef.current = null;
      }
    };
    rafIdRef.current = window.requestAnimationFrame(tick);
  }, [applyFrame, nowClockSec]);

  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight || 36;
      if (w <= 0) return;
      if (Math.abs(w - dimsRef.current.width) < 0.25 && Math.abs(h - dimsRef.current.height) < 0.25) {
        return;
      }
      dimsRef.current = { width: w, height: h };
      setDims({ width: w, height: h });
      applyFrame();
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [applyFrame, options.length]);

  useLayoutEffect(() => {
    applyFrame();
  }, [dims, isLightTheme, applyFrame]);

  const labelsSig = options.map((o) => o.label).join('|');

  // Pre-warm WebGL segmented droplet shader ONCE per size/theme/label change
  useEffect(() => {
    const canvas = webglCanvasRef.current;
    const sourceTrack = innerTrackRef.current;
    const { width: W, height: H } = dims;
    if (!canvas || !sourceTrack || W <= 0 || H <= 0 || options.length === 0) return;

    let engine = webglEngineRef.current;
    if (!engine) {
      engine = LiquidGlassDropletEngine.create(canvas, 'segmented');
      webglEngineRef.current = engine;
    }
    if (!engine) {
      setNeedsFallbackRim(true);
      return;
    }
    setNeedsFallbackRim(false);

    const sw = W / options.length;
    const fullW = sw + SEG_LENS_GROWTH_X * 2;
    const fullH = H + SEG_LENS_GROWTH_Y * 2;
    engine.resizeDropletBuffer(fullW, fullH);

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
      engine.render({
        centerX: (activeIdxRef.current + 0.5) * sw,
        centerY: H * 0.5,
        lensW: sw,
        lensH: H,
        lift: 0.01,
        magnify: 1,
        contentOffsetY: 0,
        glowX: 0,
        glowStrength: 0,
        glowSpread: 0,
      });
      applyFrame();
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
  }, [dims, glassMode, labelsSig, options.length, applyFrame]);

  useEffect(() => {
    return () => {
      if (webglEngineRef.current) {
        webglEngineRef.current.dispose();
        webglEngineRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const s = springsRef.current;
    if (!s || pointerRef.current !== null) return;
    const nowSec = performance.now() / 1000;
    if (reducedMotion) {
      s.pos.jumpTo(activeIdx);
      s.lift.jumpTo(0);
      s.jelly.jumpTo(0);
      applyFrame();
      return;
    }
    if (Math.abs(s.pos.target - activeIdx) > 1e-3) {
      s.lift.springTo(1, PRISM_SPRINGS.lift, nowSec);
      s.pos.springTo(activeIdx, PRISM_SPRINGS.travel, nowSec);
      droppingRef.current = true;
      startLoop();
    }
  }, [activeIdx, reducedMotion, applyFrame, startLoop]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) window.cancelAnimationFrame(rafIdRef.current);
      if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    };
  }, []);

  const commitIndex = useCallback(
    (nextIdx: number, silent = false) => {
      const clamped = Math.max(0, Math.min(options.length - 1, nextIdx));
      const chosen = options[clamped];
      if (!chosen) return;
      if (chosen.value !== value) {
        if (!silent) {
          triggerSensory('tick');
        }
        onChange(chosen.value);
      }
    },
    [onChange, options, value],
  );

  const positionFromX = (clientX: number, rectLeft: number, rectWidth: number): number => {
    const sw = rectWidth / Math.max(options.length, 1);
    const raw = (clientX - rectLeft) / sw - 0.5;
    if (raw < 0) return prismRubberBand(raw, SEG_OVERDRAG);
    if (raw > lastIdxRef.current) {
      return lastIdxRef.current + prismRubberBand(raw - lastIdxRef.current, SEG_OVERDRAG);
    }
    return raw;
  };

  const finishDrag = (pointerId: number, cancelled: boolean) => {
    const p = pointerRef.current;
    const s = springsRef.current;
    if (!p || !s || p.id !== pointerId) return;

    pointerRef.current = null;
    const wasDragging = p.dragging;
    let tickedInGesture = p.didTickOnMove;
    let finalIdx = cancelled ? activeIdxRef.current : p.pressedIdx;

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
    if (!cancelled && wasDragging && p.velSamples.length >= 2) {
      const first = p.velSamples[0];
      const last = p.velSamples[p.velSamples.length - 1];
      const dt = last.t - first.t;
      if (nowSec - last.t < 0.085 && dt > 0.008) {
        const vx = (last.x - first.x) / dt;
        const sw = p.rectWidth / Math.max(options.length, 1);
        const lead = Math.max(-2.6, Math.min(2.6, (vx / Math.max(sw, 1)) * 0.085));
        const flung = Math.max(0, Math.min(lastIdxRef.current, Math.round(s.pos.value + lead)));
        if (flung !== finalIdx) {
          finalIdx = flung;
          tickedInGesture = true;
          triggerSensory('tick');
        }
      }
    }

    if (reducedMotionRef.current) {
      s.pos.jumpTo(finalIdx);
      s.lift.jumpTo(0);
      s.jelly.jumpTo(0);
      applyFrame();
    } else {
      droppingRef.current = true;
      dragReleaseRef.current = wasDragging;
      if (Math.abs(s.pos.target - finalIdx) > 1e-3 || wasDragging) {
        s.pos.springTo(
          finalIdx,
          wasDragging ? PRISM_SPRINGS.release : PRISM_SPRINGS.travel,
          nowSec,
          11.5,
        );
      }
      applyFrame();
      startLoop();
    }

    if (!cancelled) {
      suppressClickRef.current = true;
      if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = window.setTimeout(() => {
        suppressClickRef.current = false;
        suppressTimerRef.current = null;
      }, 140);
      commitIndex(finalIdx, tickedInGesture);
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (pointerRef.current !== null) {
      finishDrag(pointerRef.current.id, true);
    }

    suppressClickRef.current = false;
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
    const pos = positionFromX(e.clientX, rect.left, rect.width);
    const idx = Math.max(0, Math.min(lastIdxRef.current, Math.round(pos)));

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
      pressedIdx: idx,
      dragging: false,
      captured: capturedOnDown,
      didTickOnMove: false,
      velSamples: [{ x: e.clientX, t: nowSec }],
    };

    droppingRef.current = false;
    dragReleaseRef.current = false;
    if (!reducedMotion) {
      s.lift.springTo(1, PRISM_SPRINGS.lift, nowSec);
      s.pos.springTo(idx, PRISM_SPRINGS.travel, nowSec);
      s.jelly.springTo(-0.07, PRISM_SPRINGS.jelly, nowSec);
      startLoop();
    } else {
      s.pos.jumpTo(idx);
      applyFrame();
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = pointerRef.current;
    const s = springsRef.current;
    if (!p || !s || p.id !== e.pointerId) return;

    const nowSec = nowClockSec();
    const dx = e.clientX - p.startX;
    const dy = e.clientY - p.startY;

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
      if (Math.abs(dy) > 28 && Math.abs(dy) > Math.abs(dx) * 1.5) {
        finishDrag(e.pointerId, true);
        return;
      }
      if (Math.abs(dx) < SEG_TOUCH_SLOP) return;
      p.dragging = true;
      if (!p.captured) {
        try {
          trackRef.current?.setPointerCapture(e.pointerId);
          p.captured = true;
        } catch {
          // Ignore synthetic pointers
        }
      }
    }

    const pos = positionFromX(e.clientX, p.rectLeft, p.rectWidth);
    const nextIdx = Math.max(0, Math.min(lastIdxRef.current, Math.round(pos)));

    if (nextIdx !== p.pressedIdx) {
      p.pressedIdx = nextIdx;
      p.didTickOnMove = true;
      triggerSensory('tick');
    }

    if (reducedMotion) {
      s.pos.jumpTo(nextIdx);
      applyFrame();
    } else {
      s.pos.springTo(pos, PRISM_SPRINGS.follow, nowSec);
      startLoop();
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      commitIndex((activeIdx + 1) % options.length);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      commitIndex((activeIdx - 1 + options.length) % options.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      commitIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      commitIndex(options.length - 1);
    }
  };

  const hasDims = dims.width > 0;
  const fixedSlotW = hasDims ? dims.width / Math.max(options.length, 1) : 0;
  const fixedFullW = fixedSlotW + SEG_LENS_GROWTH_X * 2;
  const fixedFullH = dims.height + SEG_LENS_GROWTH_Y * 2;

  const rimSrc = useMemo(
    () =>
      hasDims && (needsFallbackRim || !glassMode.isUltra)
        ? getSpecularRimForSize(fixedFullW, fixedFullH, !isLightTheme)
        : '',
    [hasDims, needsFallbackRim, glassMode.isUltra, fixedFullW, fixedFullH, isLightTheme],
  );

  const renderOutsideLabels = () => (
    <>
      {options.map((opt) => (
        <div
          key={`seg-base-vis-${opt.value}`}
          className="flex h-full min-w-0 items-center justify-center gap-1.5 px-2 text-xs font-semibold text-on-surface-variant"
        >
          {opt.icon && <span className="shrink-0">{opt.icon}</span>}
          <span className="truncate">{opt.label}</span>
        </div>
      ))}
    </>
  );

  return (
    <div
      data-testid={testId}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={`prism-segmented-track relative w-full overflow-visible select-none ${className}`}
    >
      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishDrag(e.pointerId, false)}
        onPointerCancel={(e) => finishDrag(e.pointerId, true)}
        className="relative flex h-9 w-full touch-none items-center overflow-visible"
      >
        {/* Layer 1: Single clean resting pill */}
        {hasDims && (
          <div
            ref={restThumbRef}
            aria-hidden="true"
            style={{
              width: fixedSlotW,
              height: dims.height,
              transformOrigin: 'center center',
            }}
            className="prism-segmented-thumb pointer-events-none absolute top-0 left-0 z-0 will-change-transform"
          />
        )}

        {/* Layer 2a: ZERO-OVERLAP Dual GPU Clipped Outside Labels */}
        {hasDims && (
          <div
            aria-hidden="true"
            data-allow-horizontal-scroll=""
            className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-full"
          >
            <div
              ref={baseLeftClipRef}
              style={{ width: dims.width, height: dims.height }}
              className="absolute top-0 left-0 overflow-hidden will-change-transform"
            >
              <div
                ref={baseLeftInnerRef}
                style={{
                  width: dims.width,
                  height: dims.height,
                  gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
                }}
                className="grid items-center will-change-transform"
              >
                {renderOutsideLabels()}
              </div>
            </div>
            <div
              ref={baseRightClipRef}
              style={{ width: dims.width, height: dims.height }}
              className="absolute top-0 left-0 overflow-hidden will-change-transform"
            >
              <div
                ref={baseRightInnerRef}
                style={{
                  width: dims.width,
                  height: dims.height,
                  gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
                }}
                className="grid items-center will-change-transform"
              >
                {renderOutsideLabels()}
              </div>
            </div>
          </div>
        )}

        {/* Layer 2b: Accessible Interactive Tab Buttons */}
        <div
          style={{
            gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
          }}
          className="relative z-10 grid h-full w-full items-center"
        >
          {options.map((opt, idx) => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={selected}
                data-testid={opt.testId}
                onClick={() => {
                  if (suppressClickRef.current) {
                    suppressClickRef.current = false;
                    return;
                  }
                  commitIndex(idx);
                }}
                className="relative flex h-full min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-xs font-semibold outline-none"
              >
                {hasDims ? (
                  <span className="sr-only">{opt.label}</span>
                ) : (
                  <>
                    {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                    <span
                      className={`truncate ${
                        selected ? 'text-on-surface' : 'text-on-surface-variant'
                      }`}
                    >
                      {opt.label}
                    </span>
                  </>
                )}
              </button>
            );
          })}
        </div>

        {/* Layer 2.5: Static GPU Elevation Shadow Pill */}
        {hasDims && (
          <div
            ref={lensShadowRef}
            aria-hidden="true"
            style={{
              width: fixedFullW,
              height: fixedFullH,
              transformOrigin: 'center center',
              boxShadow: isLightTheme
                ? '0 8px 22px -5px rgba(15,23,42,0.18), 0 2px 6px rgba(15,23,42,0.09)'
                : '0 8px 24px -4px rgba(0,0,0,0.58), 0 2px 6px rgba(0,0,0,0.28)',
            }}
            className="pointer-events-none absolute top-0 left-0 z-[19] rounded-full opacity-0 will-change-transform"
          />
        )}

        {/* Layer 3: Real-Time `liquid_glass.frag` WebGL Overhanging Glass Pill */}
        {hasDims && (
          <div
            ref={lensBoxRef}
            aria-hidden="true"
            data-lifted="false"
            data-glass-engine="webgl-prism-frag"
            style={{
              width: fixedFullW,
              height: fixedFullH,
              transformOrigin: 'center center',
            }}
            className="prism-segmented-lens pointer-events-none absolute top-0 left-0 z-20 overflow-hidden rounded-full will-change-transform"
          >
            <div
              ref={lensBackdropRef}
              style={{
                background: isLightTheme
                  ? 'linear-gradient(180deg, rgba(255,255,255,0.44) 0%, rgba(255,255,255,0.06) 40%, rgba(255,255,255,0.02) 68%, rgba(255,255,255,0.22) 100%)'
                  : 'linear-gradient(180deg, rgba(255,255,255,0.13) 0%, rgba(255,255,255,0.02) 36%, rgba(255,255,255,0.0) 66%, rgba(255,255,255,0.07) 100%)',
              }}
              className="pointer-events-none absolute inset-0 rounded-full opacity-0"
            />
            <div
              ref={magnifyLayerRef}
              className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
            >
              <div
                ref={innerTrackRef}
                style={{
                  width: dims.width,
                  height: dims.height,
                  transformOrigin: '0 0',
                  gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
                }}
                className="absolute top-0 left-0 grid items-center will-change-transform"
              >
                {options.map((opt, idx) => (
                  <div
                    key={`seg-lens-${opt.value}`}
                    className="flex h-full min-w-0 items-center justify-center px-2 text-xs font-bold text-on-surface"
                  >
                    <span
                      ref={(node) => {
                        innerItemRefs.current[idx] = node;
                      }}
                      className="flex min-w-0 items-center justify-center gap-1.5 will-change-transform"
                    >
                      {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                      <span className="truncate">{opt.label}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <canvas
              ref={webglCanvasRef}
              className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
            />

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
    </div>
  );
}
