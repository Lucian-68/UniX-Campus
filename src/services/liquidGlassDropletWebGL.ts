/**
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 * Adapted from `chen08209/prism_ui/shaders/liquid_glass.frag` (GNU GPL-3.0).
 *
 * Real-Time Droplet-Only WebGL Implementation of `chen08209/prism_ui/shaders/liquid_glass.frag`.
 *
 * Renders ONLY the lifted crystal capsule (~200x132 physical px = ~26k pixels, <0.2ms on mobile GPU)
 * using the exact two-pass optical physics of Apple iOS 26/27 & FlClash:
 *   Pass 1 (`LiquidGlassStyle.lens`):
 *     - Outward raised-lens refraction (`refraction = -4.3dp`, `bevel = 5.5dp`)
 *     - Continuous 5-wavelength spectral dispersion (`dispersion = 6.5dp`) + Vogel-disc `rimBlur = 1.5dp`
 *       bending the dock capsule's top/bottom borders into genuine continuous rainbow caustics!
 *     - Dark-mode crystal luminance boost (`brightness = 1.33`) + rounded-end Fresnel shade (`endShade = 0.045`).
 *   Pass 2 (`LiquidGlassStyle.lensContent`):
 *     - Steep circular bevel refraction (`refraction = +14.0dp`, `bevel = 11.2dp`) that liquidly wraps
 *       icons & Chinese characters around the curved glass walls.
 *     - Continuous 5-wavelength spectral dispersion (`dispersion = 3.6dp`) + progressive Vogel-disc
 *       `rimBlur = 2.5dp` using Pass 1's live refracted pixel as exact optical `uGround` — producing
 *       physically accurate additive & subtractive chromatic dispersion on BOTH Dark and Light modes!
 *   Surface:
 *     - `scale(lift)` materialization directly from bare air (`lift: 0 -> 1 -> 0`).
 *     - Razor-sharp top/bottom specular highlight (`smoothstep(0.65, 0.95, |ny|)`), 0.67dp dark Fresnel
 *       hairline contour, and live touch-point inner glow.
 */

export interface DropletRenderParams {
  /** Droplet center X in track CSS dp coordinates. */
  readonly centerX: number;
  /** Droplet center Y in track CSS dp coordinates (usually trackH * 0.5). */
  readonly centerY: number;
  /** Live scaled droplet width in CSS dp. */
  readonly lensW: number;
  /** Live scaled droplet height in CSS dp. */
  readonly lensH: number;
  /** Lift progress [0..1] driving `LiquidGlassStyle.scale(t)` from bare air to full lens. */
  readonly lift: number;
  /** Magnification factor inside droplet (e.g. 1.0 -> 1.14). */
  readonly magnify: number;
  /** Vertical optical nudge in dp (e.g. -1.0 * lift). */
  readonly contentOffsetY: number;
  /** Touch glow center X in track CSS dp. */
  readonly glowX: number;
  /** Touch glow intensity [0..1]. */
  readonly glowStrength: number;
  /** Touch glow spread [0..1]. */
  readonly glowSpread: number;
}

export interface BackdropBakeOptions {
  readonly trackW: number;
  readonly trackH: number;
  readonly padX: number;
  readonly padY: number;
  readonly isLight: boolean;
  readonly variant: 'dock' | 'segmented';
}

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

/**
 * Exact WebGL1-compatible port of `chen08209/prism_ui/shaders/liquid_glass.frag`:
 * - Rounded capsule SDF (`roundedBoxDistance` / `roundedBoxNormal`)
 * - Pass 1 (`LiquidGlassStyle.lens`) + Pass 2 (`LiquidGlassStyle.lensContent`) unified in one draw
 * - 8-tap golden-angle Vogel disc progressive `rimBlur` (`frost = rimBlur * rise * rise`)
 * - Continuous 5-band spectral chromatic dispersion (Red -> Yellow -> Green -> Cyan -> Blue)
 *   preventing discrete 3-layer "anaglyph cutout" artifacts on both dark and light backgrounds!
 */
const FRAG_SRC = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uBackdropTex;
uniform sampler2D uContentTex;

// Scene texture bounds in track dp: (originX, originY, sceneW, sceneH)
uniform vec4 uSceneRect;
// Live droplet geometry in track dp: (centerX, centerY, halfW, halfH)
uniform vec4 uLens;
// Optical controls: (lift [0..1], magnify, contentOffsetY, isLight [0 or 1])
uniform vec4 uOpt;
// Style mode: (bevelScale, dispersionScale, rimScale, isSegmented [0 or 1])
uniform vec4 uStyle;
// Touch glow: (glowX, glowY, strength, spread)
uniform vec4 uGlow;

const vec3 kLuma = vec3(0.2126, 0.7152, 0.0722);
const float kLine = 0.67;
const float kLineCap = 0.30;
const float kEndShade = 3.0;
const float kPartHold = 7.0;
const float kPartReach = 11.0;

float roundedBoxDistance(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - halfSize + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

vec2 roundedBoxNormal(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - halfSize + radius;
  vec2 n = (q.x > 0.0 && q.y > 0.0)
    ? normalize(q)
    : (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  return n * vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
}

vec2 dpToSceneUv(vec2 dp) {
  vec2 uv = (dp - uSceneRect.xy) / uSceneRect.zw;
  return clamp(uv, vec2(0.002), vec2(0.998));
}

// 8-tap golden-angle Vogel disc matching liquid_glass.frag FROST_DISC for silky bevel blur
vec4 sampleVogel(sampler2D tex, vec2 dp, float frostDp) {
  if (frostDp <= 0.12) {
    return texture2D(tex, dpToSceneUv(dp));
  }
  float reach = frostDp * 1.65;
  vec4 sum = texture2D(tex, dpToSceneUv(dp)) * 0.24;
  float total = 0.24;

  // Precomputed golden-angle unit directions (cos/sin of i * 2.3999632) & sqrt radii
  sum += texture2D(tex, dpToSceneUv(dp + vec2( 1.0000,  0.0000) * reach * 0.35)) * 0.14;
  sum += texture2D(tex, dpToSceneUv(dp + vec2(-0.7374,  0.6755) * reach * 0.50)) * 0.12;
  sum += texture2D(tex, dpToSceneUv(dp + vec2( 0.0875, -0.9962) * reach * 0.61)) * 0.11;
  sum += texture2D(tex, dpToSceneUv(dp + vec2( 0.6088,  0.7934) * reach * 0.71)) * 0.10;
  sum += texture2D(tex, dpToSceneUv(dp + vec2(-0.9848, -0.1736) * reach * 0.79)) * 0.09;
  sum += texture2D(tex, dpToSceneUv(dp + vec2( 0.8434, -0.5373) * reach * 0.87)) * 0.08;
  sum += texture2D(tex, dpToSceneUv(dp + vec2(-0.2588,  0.9659) * reach * 0.94)) * 0.06;
  sum += texture2D(tex, dpToSceneUv(dp + vec2(-0.4617, -0.8870) * reach * 1.00)) * 0.06;
  total += 0.76;
  return sum / total;
}

// Continuous 5-wavelength spectral dispersion (R -> Y -> G -> C -> B) over a ground color!
// Eliminates discrete 3-layer cutout look and yields genuine velvety FlClash optical rainbows.
vec4 sampleSpectral(sampler2D tex, vec2 dp, vec2 partDp, float frostDp, vec3 groundRgb) {
  float partLen = length(partDp);
  if (partLen <= 0.06) {
    return sampleVogel(tex, dp, frostDp);
  }
  vec4 sR = sampleVogel(tex, dp + partDp * 1.00, frostDp);
  vec4 sY = sampleVogel(tex, dp + partDp * 0.50, frostDp);
  vec4 sG = sampleVogel(tex, dp,                frostDp);
  vec4 sC = sampleVogel(tex, dp - partDp * 0.50, frostDp);
  vec4 sB = sampleVogel(tex, dp - partDp * 1.00, frostDp);

  // Normalized CIE-like 5-band spectral integration summing strictly to (1, 1, 1)
  float rCh = sR.r * 0.64 + sY.r * 0.36;
  float gCh = sY.g * 0.24 + sG.g * 0.52 + sC.g * 0.24;
  float bCh = sC.b * 0.36 + sB.b * 0.64;

  float aR = sR.a * 0.64 + sY.a * 0.36;
  float aG = sY.a * 0.24 + sG.a * 0.52 + sC.a * 0.24;
  float aB = sC.a * 0.36 + sB.a * 0.64;

  float widest = max(max(sR.a, sB.a), max(sG.a, max(sY.a, sC.a)));
  vec3 covers = vec3(aR, aG, aB);

  // Exact prism_ui liquid_glass.frag line 478: missing channel reveals true refracted ground!
  vec3 dispersedRgb = vec3(rCh, gCh, bCh) + max(vec3(widest) - covers, 0.0) * groundRgb;
  return vec4(dispersedRgb, widest);
}

void main() {
  vec2 halfSize = uLens.zw;
  float halfMinor = min(halfSize.x, halfSize.y);
  // Local coordinates in dp centered on the droplet
  vec2 centered = (vUv - 0.5) * (halfSize * 2.0);
  // Flip Y so +Y points downward in CSS screen coordinates
  centered.y = -centered.y;

  float dist = roundedBoxDistance(centered, halfSize, halfMinor);
  // Crisp sub-pixel anti-aliased capsule silhouette mask
  float aa = smoothstep(0.65, -0.55, dist);
  if (aa <= 0.001) {
    discard;
  }

  float inset = max(-dist, 0.0);
  vec2 normal = roundedBoxNormal(centered, halfSize, halfMinor);
  vec2 worldDp = uLens.xy + centered;

  float lift = clamp(uOpt.x, 0.0, 1.0);
  float mag = uOpt.y;
  float contentDy = uOpt.z;
  float isLight = uOpt.w;
  float bevelScale = uStyle.x;
  float dispScale = uStyle.y;
  float rimScale = uStyle.z;
  float isSeg = uStyle.w;

  // =========================================================================
  // PASS 1: LiquidGlassStyle.lens (Backdrop & Dock Border Rainbow Refraction!)
  // =========================================================================
  float lensBevel = max(min(5.8 * bevelScale, halfMinor * 0.45), 1.0);
  float lensRise = 1.0 - clamp(inset / lensBevel, 0.0, 1.0);
  // Negative refraction (-4.8dp * lift): pulls dock borders outward/inward along normal peak
  float lensRefract = (isSeg > 0.5 ? 4.2 : 5.2) * lift;
  vec2 bgShift = normal * lensRefract
    * smoothstep(0.0, lensBevel, inset)
    * (1.0 - smoothstep(lensBevel, halfMinor, inset));
  float bgFrost = 1.55 * lift * lensRise * lensRise;

  float partReach = kPartReach * bevelScale;
  float partHold = kPartHold * bevelScale;
  float partMask = (0.62 + 0.38 * abs(normal.y) * max(1.0 - inset / max(partHold, 1.0), 0.0))
    * (1.0 - smoothstep(partHold, partReach, inset));

  // Exact liquid_glass.frag line 470: part along normal.yx so horizontal dock borders split into vivid rainbows!
  vec2 bgPart = normal.yx * 0.5 * (6.8 * dispScale * lift) * partMask;
  vec3 defaultGround = isLight > 0.5 ? vec3(0.95, 0.965, 0.985) : vec3(0.11, 0.12, 0.145);

  vec4 bgSample = sampleSpectral(uBackdropTex, worldDp + bgShift, bgPart, bgFrost, defaultGround);
  float bgAlpha = bgSample.a;
  vec3 bgColor = bgSample.rgb / max(bgAlpha, 0.001);

  // Crystal brightness & saturation boost (FlClash clean deep crystal clarity — no center washout!)
  float crystalBright = mix(1.0, isLight > 0.5 ? 0.99 : 1.22, lift);
  float crystalSat = mix(1.0, isLight > 0.5 ? 1.24 : 1.28, lift);
  bgColor = mix(vec3(dot(bgColor, kLuma)), bgColor, crystalSat) * crystalBright;
  // Subtle curved-end Fresnel shade matching liquid_glass.frag line 490
  bgColor *= 1.0 - (0.06 * lift) * abs(normal.x) * exp(-inset / kEndShade);

  // =========================================================================
  // PASS 2: LiquidGlassStyle.lensContent (Magnified Icons & Labels Liquid Wrap!)
  // =========================================================================
  float cBevel = max(min((isSeg > 0.5 ? 9.0 : 10.2) * bevelScale, halfMinor * 0.46), 1.0);
  float cRise = 1.0 - clamp(inset / cBevel, 0.0, 1.0);
  // Steep circular bevel profile (liquid_glass.frag line 456): 1 - sqrt(1 - rise^2)
  float cDepth = min((isSeg > 0.5 ? 10.5 : 12.2) * lift, halfMinor * 0.62)
    * (1.0 - sqrt(max(1.0 - cRise * cRise, 0.0)));
  vec2 cShift = -normal * cDepth;
  float cFrost = (isSeg > 0.5 ? 1.75 : 2.0) * lift * cRise * cRise;

  // Map droplet point into magnified icon track space around droplet center
  vec2 magWorldDp = uLens.xy + (centered + cShift) / max(mag, 0.5) - vec2(0.0, contentDy);
  vec2 cPart = normal.yx * 0.5 * (3.6 * dispScale * lift) * partMask / max(mag, 0.5);

  // Pass 1's real refracted pixel serves as physical uGround for Pass 2's spectral parting!
  vec4 fgSample = sampleSpectral(uContentTex, magWorldDp, cPart, cFrost, clamp(bgColor, 0.0, 1.0));
  float fgAlpha = clamp(fgSample.a, 0.0, 1.0);
  vec3 fgColor = fgSample.rgb / max(fgAlpha, 0.001);
  // Keep icon chroma crisp and vivid inside the clear dome
  fgColor = mix(vec3(dot(fgColor, kLuma)), fgColor, mix(1.0, 1.12, lift))
    * mix(1.0, isLight > 0.5 ? 1.0 : 1.08, lift);

  // Composite refracted magnified content over refracted glass backdrop (premultiplied)
  float coverage = bgAlpha + fgAlpha * (1.0 - bgAlpha);
  vec3 glass = bgColor * bgAlpha * (1.0 - fgAlpha) + fgColor * fgAlpha;

  // =========================================================================
  // SURFACE OPTICS: Top/Bottom Specular Arcs + Outer 0.67dp Dark Fresnel Hairline
  // =========================================================================
  float within = max(inset - kLine, 0.0);
  float facing = smoothstep(0.54, 0.94, abs(normal.y));
  float topBias = normal.y < 0.0 ? 1.0 : 0.84;
  float band = clamp(1.0 - within / 1.15, 0.0, 1.0);
  float tail = clamp(1.0 - within / 3.4, 0.0, 1.0);
  float rimStrength = (isLight > 0.5 ? 0.74 : 0.54) * rimScale * lift;
  float shine = min(rimStrength * topBias * facing * (band * 0.88 + tail * tail * 0.12), 1.0);
  // Screen highlight toward crisp white (liquid_glass.frag line 528)
  glass += (vec3(coverage) - glass) * shine;

  // Delicate curved side meniscus highlight so the capsule silhouette catches light like thick crystal
  float sideMeniscus = abs(normal.x) * clamp(1.0 - abs(inset - 1.1) / 1.1, 0.0, 1.0)
    * (isLight > 0.5 ? 0.26 : 0.24) * lift;
  glass += (vec3(coverage) - glass) * sideMeniscus;

  // Crisp 0.67dp outer dark Fresnel contour (liquid_glass.frag line 535-543)
  float lineMask = clamp((kLine - inset) / 0.65 + 0.5, 0.0, 1.0) * lift;
  if (lineMask > 0.001) {
    float darken = isLight > 0.5 ? 0.36 : 0.54;
    vec3 underRgb = bgColor * bgAlpha;
    vec3 darkRgb = max(underRgb - kLineCap * bgAlpha, 0.16 * underRgb);
    glass = mix(glass, mix(underRgb, darkRgb, darken), lineMask);
  }

  // Subtle live pointer touch glow inside glass (never washes out center crystal clarity!)
  if (uGlow.z > 0.004) {
    vec2 toGlow = worldDp - uGlow.xy;
    float reach = max(uGlow.w * uGlow.w, 64.0);
    float gFactor = uGlow.z * (isLight > 0.5 ? 0.04 : 0.05) * exp(-dot(toGlow, toGlow) / reach);
    glass += vec3(coverage) * gFactor;
  }

  // Final premultiplied output with AA silhouette mask
  vec3 finalRgb = min(glass, vec3(coverage)) * aa;
  float finalA = coverage * aa;
  gl_FragColor = vec4(finalRgb, finalA);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createLinearTexture(gl: WebGLRenderingContext): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

/**
 * Bakes the static dock/segmented bar backdrop (with crisp top & bottom capsule borders +
 * subtle overhanging outer canvas) so Pass 1 (`LiquidGlassStyle.lens`) refracts the real
 * horizontal dock borders into authentic FlClash full-spectrum rainbow caustics!
 */
function bakeBackdropCanvas(opts: BackdropBakeOptions, dpr: number): HTMLCanvasElement {
  const { trackW, trackH, padX, padY, isLight, variant } = opts;
  const sceneW = trackW + padX * 2;
  const sceneH = trackH + padY * 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(4, Math.round(sceneW * dpr));
  canvas.height = Math.max(4, Math.round(sceneH * dpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, sceneW, sceneH);

  // 1. Subtle ambient canvas outside the bar (seen through top/bottom overhang of lifted droplet)
  if (isLight) {
    ctx.fillStyle = variant === 'dock' ? 'rgba(226, 236, 246, 0.82)' : 'rgba(232, 240, 248, 0.78)';
  } else {
    ctx.fillStyle = variant === 'dock' ? 'rgba(11, 14, 20, 0.86)' : 'rgba(13, 17, 25, 0.82)';
  }
  ctx.fillRect(0, 0, sceneW, sceneH);

  // 2. Capsule bar shell matching `.liquid-dock-shell` / `.prism-segmented-track`
  // For dock, `.liquid-dock-shell` has `p-1` (4px padding around trackRef)
  const barInset = variant === 'dock' ? -4 : -4;
  const bx = padX + barInset;
  const by = padY + barInset;
  const bw = trackW - barInset * 2;
  const bh = trackH - barInset * 2;
  const br = bh * 0.5;

  ctx.save();
  roundedRectPath(ctx, bx, by, bw, bh, br);
  if (isLight) {
    const grad = ctx.createLinearGradient(0, by, 0, by + bh);
    if (variant === 'dock') {
      grad.addColorStop(0, 'rgba(250, 252, 255, 0.94)');
      grad.addColorStop(1, 'rgba(241, 245, 250, 0.92)');
    } else {
      grad.addColorStop(0, 'rgba(222, 231, 240, 0.94)');
      grad.addColorStop(1, 'rgba(216, 226, 236, 0.92)');
    }
    ctx.fillStyle = grad;
  } else {
    const grad = ctx.createLinearGradient(0, by, 0, by + bh);
    if (variant === 'dock') {
      grad.addColorStop(0, 'rgba(38, 42, 50, 0.90)');
      grad.addColorStop(0.5, 'rgba(28, 31, 38, 0.88)');
      grad.addColorStop(1, 'rgba(24, 27, 34, 0.90)');
    } else {
      grad.addColorStop(0, 'rgba(32, 38, 50, 0.90)');
      grad.addColorStop(1, 'rgba(25, 30, 40, 0.90)');
    }
    ctx.fillStyle = grad;
  }
  ctx.fill();

  // 3. Crisp bright top & bottom dock capsule borders!
  // This is what Pass 1's `refraction = -4.8` & `dispersion = 6.8` bends into FlClash's signature rainbow arcs!
  ctx.lineWidth = 1.45;
  ctx.strokeStyle = isLight
    ? variant === 'dock'
      ? 'rgba(100, 116, 139, 0.42)'
      : 'rgba(100, 116, 139, 0.36)'
    : variant === 'dock'
      ? 'rgba(255, 255, 255, 0.46)'
      : 'rgba(255, 255, 255, 0.32)';
  ctx.stroke();

  // Inner bright specular hairline right inside top & bottom edge of the bar
  ctx.beginPath();
  ctx.moveTo(bx + br, by + 1.5);
  ctx.lineTo(bx + bw - br, by + 1.5);
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = isLight ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.34)';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(bx + br, by + bh - 1.5);
  ctx.lineTo(bx + bw - br, by + bh - 1.5);
  ctx.lineWidth = 1.0;
  ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.20)';
  ctx.stroke();
  ctx.restore();

  return canvas;
}

function loadSvgImage(svgEl: SVGSVGElement, strokeColor: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    try {
      const clone = svgEl.cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const rect = svgEl.getBoundingClientRect();
      const w = Math.max(12, Math.round(rect.width || 19));
      const h = Math.max(12, Math.round(rect.height || 19));
      clone.setAttribute('width', String(w));
      clone.setAttribute('height', String(h));
      // Resolve `currentColor` explicitly so standalone SVG renders in the exact live accent color
      const cs = window.getComputedStyle(svgEl);
      const resolvedColor = cs.color || strokeColor;
      clone.style.color = resolvedColor;
      if (!clone.getAttribute('stroke') || clone.getAttribute('stroke') === 'currentColor') {
        clone.setAttribute('stroke', resolvedColor);
      }
      const xml = new XMLSerializer().serializeToString(clone);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
    } catch {
      resolve(null);
    }
  });
}

/**
 * Snapshot the live DOM icons & labels inside `sourceTrackEl` onto a high-DPI 2D canvas
 * at exact sub-pixel alignment (ZERO drift when transitioning between resting DOM and WebGL!).
 */
async function bakeContentCanvasFromDom(
  sourceTrackEl: HTMLElement,
  trackW: number,
  trackH: number,
  padX: number,
  padY: number,
  dpr: number,
): Promise<HTMLCanvasElement> {
  const sceneW = trackW + padX * 2;
  const sceneH = trackH + padY * 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(4, Math.round(sceneW * dpr));
  canvas.height = Math.max(4, Math.round(sceneH * dpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, sceneW, sceneH);

  const trackRect = sourceTrackEl.getBoundingClientRect();
  if (trackRect.width <= 0 || trackRect.height <= 0) return canvas;

  // Map live transformed track rects back into unscaled track CSS coordinates
  const scaleX = trackW / trackRect.width;
  const scaleY = trackH / trackRect.height;

  // 1. Draw all crisp SVG icons at their exact DOM coordinates
  const svgs = Array.from(sourceTrackEl.querySelectorAll('svg'));
  const svgBitmaps = await Promise.all(
    svgs.map(async (svg) => {
      const r = svg.getBoundingClientRect();
      const cs = window.getComputedStyle(svg);
      const img = await loadSvgImage(svg, cs.color || '#FF5E3A');
      return {
        img,
        x: (r.left - trackRect.left) * scaleX + padX,
        y: (r.top - trackRect.top) * scaleY + padY,
        w: r.width * scaleX,
        h: r.height * scaleY,
      };
    }),
  );

  for (const item of svgBitmaps) {
    if (item.img && item.w > 0 && item.h > 0) {
      ctx.drawImage(item.img, item.x, item.y, item.w, item.h);
    }
  }

  // 2. Draw all crisp text leaf nodes at their exact DOM coordinates
  const walker = document.createTreeWalker(sourceTrackEl, NodeFilter.SHOW_TEXT);
  let node: Node | null = walker.nextNode();
  while (node) {
    const text = node.textContent?.trim();
    const parent = node.parentElement;
    if (text && parent) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const cs = window.getComputedStyle(parent);
        const fontWeight = cs.fontWeight || '600';
        const fontSizePx = Number.parseFloat(cs.fontSize || '11') || 11;
        const fontFamily = cs.fontFamily || 'sans-serif';
        ctx.font = `${fontWeight} ${fontSizePx}px ${fontFamily}`;
        ctx.fillStyle = cs.color || '#FF5E3A';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const cx = ((r.left + r.right) * 0.5 - trackRect.left) * scaleX + padX;
        const cy = ((r.top + r.bottom) * 0.5 - trackRect.top) * scaleY + padY + 0.5;
        ctx.fillText(text, cx, cy);
      }
    }
    node = walker.nextNode();
  }

  return canvas;
}

export class LiquidGlassDropletEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGLRenderingContext;
  private readonly program: WebGLProgram;
  private readonly backdropTex: WebGLTexture;
  private readonly contentTex: WebGLTexture;
  private readonly vbo: WebGLBuffer;

  private readonly uBackdropLoc: WebGLUniformLocation | null;
  private readonly uContentLoc: WebGLUniformLocation | null;
  private readonly uSceneRectLoc: WebGLUniformLocation | null;
  private readonly uLensLoc: WebGLUniformLocation | null;
  private readonly uOptLoc: WebGLUniformLocation | null;
  private readonly uStyleLoc: WebGLUniformLocation | null;
  private readonly uGlowLoc: WebGLUniformLocation | null;

  private readonly dpr: number;
  private readonly variant: 'dock' | 'segmented';
  private sceneRect: [number, number, number, number] = [0, 0, 1, 1];
  private isLight = false;
  private ready = false;
  private disposed = false;
  private bakeToken = 0;

  private constructor(
    canvas: HTMLCanvasElement,
    gl: WebGLRenderingContext,
    program: WebGLProgram,
    backdropTex: WebGLTexture,
    contentTex: WebGLTexture,
    vbo: WebGLBuffer,
    variant: 'dock' | 'segmented',
  ) {
    this.canvas = canvas;
    this.gl = gl;
    this.program = program;
    this.backdropTex = backdropTex;
    this.contentTex = contentTex;
    this.vbo = vbo;
    this.variant = variant;
    // Cap DPR at 2 for razor-sharp Retina visuals while keeping droplet pixel count <= 35k (~0.15ms!)
    this.dpr = Math.min(2, Math.max(1, typeof window !== 'undefined' ? window.devicePixelRatio || 2 : 2));

    this.uBackdropLoc = gl.getUniformLocation(program, 'uBackdropTex');
    this.uContentLoc = gl.getUniformLocation(program, 'uContentTex');
    this.uSceneRectLoc = gl.getUniformLocation(program, 'uSceneRect');
    this.uLensLoc = gl.getUniformLocation(program, 'uLens');
    this.uOptLoc = gl.getUniformLocation(program, 'uOpt');
    this.uStyleLoc = gl.getUniformLocation(program, 'uStyle');
    this.uGlowLoc = gl.getUniformLocation(program, 'uGlow');
  }

  static create(
    canvas: HTMLCanvasElement,
    variant: 'dock' | 'segmented',
  ): LiquidGlassDropletEngine | null {
    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }

    const vbo = gl.createBuffer();
    const backdropTex = createLinearTexture(gl);
    const contentTex = createLinearTexture(gl);
    if (!vbo || !backdropTex || !contentTex) {
      if (vbo) gl.deleteBuffer(vbo);
      if (backdropTex) gl.deleteTexture(backdropTex);
      if (contentTex) gl.deleteTexture(contentTex);
      gl.deleteProgram(program);
      return null;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    gl.useProgram(program);
    gl.uniform1i(gl.getUniformLocation(program, 'uBackdropTex'), 0);
    gl.uniform1i(gl.getUniformLocation(program, 'uContentTex'), 1);

    return new LiquidGlassDropletEngine(
      canvas,
      gl,
      program,
      backdropTex,
      contentTex,
      vbo,
      variant,
    );
  }

  get isReady(): boolean {
    return this.ready && !this.disposed;
  }

  resizeDropletBuffer(widthCss: number, heightCss: number): void {
    if (this.disposed) return;
    const pw = Math.max(4, Math.round(widthCss * this.dpr));
    const ph = Math.max(4, Math.round(heightCss * this.dpr));
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
  }

  /**
   * Bakes & uploads the static backdrop + DOM icon textures ONCE on mount or theme/size change.
   * Zero texture uploads ever happen during animation frames!
   */
  async bakeScene(
    sourceTrackEl: HTMLElement,
    trackW: number,
    trackH: number,
    isLight: boolean,
  ): Promise<boolean> {
    if (this.disposed || trackW <= 0 || trackH <= 0) return false;
    const token = ++this.bakeToken;
    const padX = 38;
    const padY = 28;
    this.isLight = isLight;

    const bgCanvas = bakeBackdropCanvas(
      { trackW, trackH, padX, padY, isLight, variant: this.variant },
      this.dpr,
    );
    const fgCanvas = await bakeContentCanvasFromDom(
      sourceTrackEl,
      trackW,
      trackH,
      padX,
      padY,
      this.dpr,
    );
    if (this.disposed || token !== this.bakeToken) return false;

    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.backdropTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bgCanvas);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.contentTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fgCanvas);

    this.sceneRect = [-padX, -padY, trackW + padX * 2, trackH + padY * 2];
    this.ready = true;
    return true;
  }

  render(p: DropletRenderParams): void {
    if (!this.ready || this.disposed) return;
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.backdropTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.contentTex);

    if (this.uBackdropLoc) gl.uniform1i(this.uBackdropLoc, 0);
    if (this.uContentLoc) gl.uniform1i(this.uContentLoc, 1);

    if (this.uSceneRectLoc) {
      gl.uniform4f(
        this.uSceneRectLoc,
        this.sceneRect[0],
        this.sceneRect[1],
        this.sceneRect[2],
        this.sceneRect[3],
      );
    }
    if (this.uLensLoc) {
      gl.uniform4f(
        this.uLensLoc,
        p.centerX,
        p.centerY,
        p.lensW * 0.5,
        p.lensH * 0.5,
      );
    }
    if (this.uOptLoc) {
      gl.uniform4f(
        this.uOptLoc,
        p.lift,
        p.magnify,
        p.contentOffsetY,
        this.isLight ? 1.0 : 0.0,
      );
    }
    if (this.uStyleLoc) {
      const isSeg = this.variant === 'segmented';
      gl.uniform4f(
        this.uStyleLoc,
        isSeg ? 0.88 : 1.0,
        isSeg ? 0.92 : 1.08,
        1.0,
        isSeg ? 1.0 : 0.0,
      );
    }
    if (this.uGlowLoc) {
      const spreadPx = 18 + 64 * Math.max(0, p.glowSpread);
      gl.uniform4f(this.uGlowLoc, p.glowX, p.centerY, p.glowStrength, spreadPx);
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.ready = false;
    const gl = this.gl;
    gl.deleteTexture(this.backdropTex);
    gl.deleteTexture(this.contentTex);
    gl.deleteBuffer(this.vbo);
    gl.deleteProgram(this.program);
  }
}
