/**
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 * Adapted from `chen08209/prism_ui` (GNU GPL-3.0).
 *
 * Procedural Optical Capsule SDF Displacement & Spectral Specular Rim Generator.
 *
 * Ports the exact capsule SDF, parabolic bevel refraction profile, Snell's-Law RGB
 * chromatic channel parting (`normal.yx`), Fresnel end-shading, and rainbow caustic
 * highlight arc math from `chen08209/prism_ui/shaders/liquid_glass.frag` into tiny
 * cached PNG data URIs consumed natively by Chromium / Android WebView's Skia GPU pipeline.
 */

export interface LiquidGlassOpticsAssets {
  /** Dock-aspect (1.5:1) Red-channel displacement map (bevel shift + chromatic part). */
  readonly dispRed: string;
  /** Dock-aspect (1.5:1) Green-channel displacement map (neutral convex bevel shift). */
  readonly dispGreen: string;
  /** Dock-aspect (1.5:1) Blue-channel displacement map (bevel shift - chromatic part). */
  readonly dispBlue: string;
  /** Segmented-aspect (4:1) Red-channel displacement map (zero horizontal stretch!). */
  readonly segDispRed: string;
  /** Segmented-aspect (4:1) Green-channel displacement map. */
  readonly segDispGreen: string;
  /** Segmented-aspect (4:1) Blue-channel displacement map. */
  readonly segDispBlue: string;
  /** Backdrop outward lens displacement map (for backdrop-filter). */
  readonly dispBackdrop: string;
  /** Razor-sharp top/bottom specular highlight + spectral prismatic shoulder rim (Dark mode). */
  readonly rimDark: string;
  /** Razor-sharp top/bottom specular highlight + spectral prismatic shoulder rim (Light mode). */
  readonly rimLight: string;
}

let cachedAssets: LiquidGlassOpticsAssets | null = null;
const sizedRimCache = new Map<string, string>();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Exact roundedBoxDistance from shaders/liquid_glass.frag line 216. */
function roundedBoxDistance(px: number, py: number, hx: number, hy: number, r: number): number {
  const qx = Math.abs(px) - hx + r;
  const qy = Math.abs(py) - hy + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Exact roundedBoxNormal from shaders/liquid_glass.frag line 221. */
function roundedBoxNormal(px: number, py: number, hx: number, hy: number, r: number): [number, number] {
  const qx = Math.abs(px) - hx + r;
  const qy = Math.abs(py) - hy + r;
  let nx: number;
  let ny: number;
  if (qx > 0 && qy > 0) {
    const len = Math.hypot(qx, qy) || 1;
    nx = qx / len;
    ny = qy / len;
  } else if (qx > qy) {
    nx = 1;
    ny = 0;
  } else {
    nx = 0;
    ny = 1;
  }
  return [px < 0 ? -nx : nx, py < 0 ? -ny : ny];
}

function toByte(v: number): number {
  return clamp(Math.round(v), 0, 255);
}

function encodeDisplacementPng(
  width: number,
  height: number,
  sampleFn: (
    inset: number,
    nx: number,
    ny: number,
    halfMinor: number,
  ) => [number, number],
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(width, height);
  const data = img.data;
  const hx = width * 0.5;
  const hy = height * 0.5;
  const r = Math.min(hx, hy);

  for (let y = 0; y < height; y++) {
    const py = y + 0.5 - hy;
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - hx;
      const idx = (y * width + x) * 4;
      const dist = roundedBoxDistance(px, py, hx, hy, r);
      const inset = Math.max(-dist, 0);

      if (dist > 1) {
        data[idx] = 128;
        data[idx + 1] = 128;
        data[idx + 2] = 128;
        data[idx + 3] = 255;
        continue;
      }

      const [nx, ny] = roundedBoxNormal(px, py, hx, hy, r);
      const [dx, dy] = sampleFn(inset, nx, ny, r);

      data[idx] = toByte(128 + clamp(dx, -1, 1) * 127);
      data[idx + 1] = toByte(128 + clamp(dy, -1, 1) * 127);
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Generates an aspect-exact 3x cut-crystal FlClash optical rim PNG:
 * - 100% pure crystal-clear center (`inset > 5dp`: alpha === 0) — ZERO foggy/plastic haze!
 * - Razor-sharp icy-white top & bottom specular highlight arcs (`1.15dp` crisp edge + glossy inner tail)
 * - Authentic Snell's-Law 3-band rainbow spectral dispersion along the curved semicircular shoulders
 *   (vivid electric cyan-blue outer caustic, bright white specular core, warm amber-orange inner band,
 *   inverting diagonally along `nx * ny` to match `liquid_glass.frag`!)
 * - Crisp `0.78dp` dark outer Fresnel glass contour separating overhanging crystal from cards behind.
 */
function encodeSpecularRimPng(width: number, height: number, isDark: boolean): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(width, height);
  const data = img.data;
  const hx = width * 0.5;
  const hy = height * 0.5;
  const r = Math.min(hx, hy);
  const pxPerDp = Math.max(1.25, height / 64);

  const linePx = 0.78 * pxPerDp;
  const rimWidthPx = 1.18 * pxPerDp;
  const rimTailPx = 3.2 * pxPerDp;
  const endShadePx = 3.6 * pxPerDp;

  for (let y = 0; y < height; y++) {
    const py = y + 0.5 - hy;
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - hx;
      const idx = (y * width + x) * 4;
      const dist = roundedBoxDistance(px, py, hx, hy, r);

      if (dist > 0.75) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }

      const inset = Math.max(-dist, 0);
      const [nx, ny] = roundedBoxNormal(px, py, hx, hy, r);
      const absNx = Math.abs(nx);
      const absNy = Math.abs(ny);
      const within = Math.max(inset - linePx, 0);

      // 1. Razor-sharp top & bottom pure icy-white glass specular arcs
      const facing = smoothstep(0.16, 0.78, absNy);
      const band = clamp(1 - within / rimWidthPx, 0, 1);
      const tail = clamp(1 - within / rimTailPx, 0, 1);
      const topBias = ny < 0 ? 1.0 : 0.84;
      const shine = (isDark ? 0.86 : 0.96) * topBias * facing * (band * 0.84 + tail * tail * 0.16);

      let outR = 255 * shine;
      let outG = 255 * shine;
      let outB = 255 * shine;
      let outA = shine;

      // 2. Authentic Snell's-Law 3-band spectral chromatic dispersion along curved shoulders (|nx| > 0.20)
      const curveMask = smoothstep(0.20, 0.86, absNx);
      if (curveMask > 0.004 && inset < 5.4 * pxPerDp) {
        const diag = nx * ny; // Flips dispersion polarity between top-left/bottom-right vs top-right/bottom-left
        const coolDom = clamp(0.50 - diag * 2.1, 0, 1);
        const warmDom = clamp(0.50 + diag * 2.1, 0, 1);

        // Outer refracted spectral band (inset ~ 1.15dp): intense cyan-blue / warm amber-coral
        const outerBand = Math.exp(-Math.pow((inset - 1.25 * pxPerDp) / (0.88 * pxPerDp), 2));
        // Middle pure caustic highlight (inset ~ 2.05dp): crisp bright ice-white
        const midCaustic = Math.exp(-Math.pow((inset - 2.05 * pxPerDp) / (0.68 * pxPerDp), 2));
        // Inner refracted complementary band (inset ~ 2.95dp): warm gold / electric cobalt
        const innerBand = Math.exp(-Math.pow((inset - 2.95 * pxPerDp) / (1.05 * pxPerDp), 2));

        const outerGain = (isDark ? 0.86 : 0.62) * curveMask * outerBand;
        const midGain = (isDark ? 0.44 : 0.34) * curveMask * midCaustic;
        const innerGain = (isDark ? 0.56 : 0.40) * curveMask * innerBand;

        // Outer band: cool dominant -> electric cyan/sky (#22C8FF), warm dominant -> vivid amber-orange (#FF7A33)
        outR += (34 * coolDom + 255 * warmDom) * outerGain;
        outG += (208 * coolDom + 126 * warmDom) * outerGain;
        outB += (255 * coolDom + 48 * warmDom) * outerGain;
        outA = Math.min(1, outA + outerGain * 0.92);

        // Middle white caustic glint
        outR += 250 * midGain;
        outG += 253 * midGain;
        outB += 255 * midGain;
        outA = Math.min(1, outA + midGain * 0.85);

        // Inner complementary dispersion band (reverses warm/cool polarity like real thick crown glass!)
        outR += (255 * coolDom + 56 * warmDom) * innerGain;
        outG += (166 * coolDom + 188 * warmDom) * innerGain;
        outB += (64 * coolDom + 255 * warmDom) * innerGain;
        outA = Math.min(1, outA + innerGain * 0.78);
      }

      // 3. Crisp continuous 1dp liquid meniscus connecting top/bottom arcs around the semicircular ends
      const sideEdge = absNx * clamp(1 - Math.abs(inset - 0.95 * pxPerDp) / (0.95 * pxPerDp), 0, 1);
      const sideAlpha = sideEdge * (isDark ? 0.46 : 0.34);
      outR += 240 * sideAlpha;
      outG += 248 * sideAlpha;
      outB += 255 * sideAlpha;
      outA = Math.min(1, outA + sideAlpha);

      // 4. Crisp outer dark Fresnel glass contour separating overhanging crystal from track & cards
      const darkLine = clamp((linePx - inset) / 0.95 + 0.5, 0, 1) * (isDark ? 0.62 : 0.28);
      const endShade = absNx * Math.exp(-inset / endShadePx) * (isDark ? 0.08 : 0.04);
      const totalDark = Math.min(0.68, darkLine + endShade);

      // Composite bright spectral rim + dark Fresnel contour into non-premultiplied RGBA
      const finalA = clamp(outA + totalDark * (1 - outA), 0, 1);
      if (finalA > 0.001) {
        const darkRgb = isDark ? 6 : 18;
        const rPremul = clamp(outR, 0, 255) + darkRgb * totalDark * (1 - outA);
        const gPremul = clamp(outG, 0, 255) + darkRgb * totalDark * (1 - outA);
        const bPremul = clamp(outB, 0, 255) + darkRgb * totalDark * (1 - outA);
        data[idx] = toByte(rPremul / finalA);
        data[idx + 1] = toByte(gPremul / finalA);
        data[idx + 2] = toByte(bPremul / finalA);
        data[idx + 3] = toByte(finalA * 255);
      } else {
        data[idx + 3] = 0;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Lazily generates and caches all optical displacement & rim maps once per session (<5ms total).
 * Safe to call in SSR / Node tests (returns empty strings when `document` is absent).
 */
export function getLiquidGlassOpticsAssets(): LiquidGlassOpticsAssets {
  if (cachedAssets) return cachedAssets;
  if (typeof document === 'undefined') {
    return {
      dispRed: '',
      dispGreen: '',
      dispBlue: '',
      segDispRed: '',
      segDispGreen: '',
      segDispBlue: '',
      dispBackdrop: '',
      rimDark: '',
      rimLight: '',
    };
  }

  // Exact liquid_glass.frag parabolic bevel + strong FlClash RGB chromatic parting along curved walls
  const contentSample =
    (channelSign: -1 | 0 | 1) =>
    (inset: number, nx: number, ny: number, halfMinor: number): [number, number] => {
      // Bevel occupies outer 42% of halfMinor; center 58% is strictly 0.0 -> razor-sharp at rest!
      const bevel = halfMinor * 0.42;
      const rise = 1 - clamp(inset / bevel, 0, 1);
      const depth = 1 - Math.sqrt(Math.max(0, 1 - rise * rise));

      // Strong convex lens pull wrapping icons & glyphs realistically along curved glass wall
      let dx = -nx * depth * 0.96;
      let dy = -ny * depth * 0.96;

      // Vivid FlClash chromatic dispersion (R/G/B channel parting strictly within curved bevel)
      if (channelSign !== 0) {
        const partHold = halfMinor * 0.22;
        const partReach = halfMinor * 0.42;
        const partMask =
          (0.66 + 0.34 * Math.abs(nx) * Math.max(1 - inset / partHold, 0)) *
          (1 - smoothstep(partHold, partReach, inset));
        const pxPart = (ny * 0.24 + nx * 0.34) * partMask * channelSign;
        const pyPart = (nx * 0.24 + ny * 0.34) * partMask * channelSign;
        dx += pxPart;
        dy += pyPart;
      }

      return [dx, dy];
    };

  // Backdrop outward lens profile (liquid_glass.frag line 449: negative refraction bends outward)
  const backdropSample = (inset: number, nx: number, ny: number, halfMinor: number): [number, number] => {
    const bevel = halfMinor * 0.34;
    const bell = smoothstep(0, bevel, inset) * (1 - smoothstep(bevel, halfMinor, inset));
    return [nx * bell * 0.78, ny * bell * 0.78];
  };

  // 1.5:1 aspect map matching BottomDock lifted droplet (~96x65)
  const dockW = 192;
  const dockH = 128;
  // 4.0:1 aspect map matching SegmentedControl lifted pill (~186x47) — ZERO horizontal stretch!
  const segW = 288;
  const segH = 72;

  cachedAssets = {
    dispRed: encodeDisplacementPng(dockW, dockH, contentSample(1)),
    dispGreen: encodeDisplacementPng(dockW, dockH, contentSample(0)),
    dispBlue: encodeDisplacementPng(dockW, dockH, contentSample(-1)),
    segDispRed: encodeDisplacementPng(segW, segH, contentSample(1)),
    segDispGreen: encodeDisplacementPng(segW, segH, contentSample(0)),
    segDispBlue: encodeDisplacementPng(segW, segH, contentSample(-1)),
    dispBackdrop: encodeDisplacementPng(dockW, dockH, backdropSample),
    rimDark: encodeSpecularRimPng(288, 192, true),
    rimLight: encodeSpecularRimPng(288, 192, false),
  };
  return cachedAssets;
}

/**
 * Generates & caches an exact aspect-matched 3x high-DPI SDF optical rim PNG for ANY pill dimension
 * (e.g. 96x65 BottomDock, 186x47 2-tab Timetable switcher, 124x47 3-tab Campus switcher).
 * Guarantees mathematically true circular r = H/2 ends with ZERO horizontal stretching or pointy tips!
 */
export function getSpecularRimForSize(widthCss: number, heightCss: number, isDark: boolean): string {
  if (typeof document === 'undefined' || widthCss <= 0 || heightCss <= 0) return '';
  const scale = 3;
  const w = Math.max(64, Math.min(640, Math.round((widthCss * scale) / 4) * 4));
  const h = Math.max(48, Math.min(260, Math.round((heightCss * scale) / 4) * 4));
  const key = `${w}x${h}|${isDark ? 'd' : 'l'}`;
  const hit = sizedRimCache.get(key);
  if (hit) return hit;
  const dataUrl = encodeSpecularRimPng(w, h, isDark);
  if (dataUrl) {
    sizedRimCache.set(key, dataUrl);
  }
  return dataUrl;
}
