/**
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 * Adapted from `chen08209/prism_ui` (GNU GPL-3.0).
 *
 * Prism UI × Apple HIG Appearance & Liquid Glass Token Engine.
 * Inspired by chen08209/prism_ui (4 color styles: vivid / tinted / soft / monochrome,
 * Dark / Light / OLED Pure Black brightness modes, 4-level monotonic dark surface ladder,
 * and standard/ultra Liquid Glass optics).
 * Zero DOM dependencies inside pure computation helpers so every palette & contrast ratio
 * is unit-testable directly in Node.
 */

export type PrismBrightness = 'dark' | 'light' | 'oled';
export type PrismColorStyle = 'vivid' | 'tinted' | 'soft' | 'monochrome';
export type PrismGlassQuality = 'standard' | 'ultra';

export interface PrismSeedPreset {
  readonly id: string;
  readonly label: string;
  readonly hex: string;
  readonly glowRgba: string;
}

export const PRISM_SEED_PRESETS: readonly PrismSeedPreset[] = [
  { id: 'solar', label: '翱翔橙', hex: '#FF5E3A', glowRgba: 'rgba(255, 94, 58, 0.48)' },
  { id: 'cyan', label: '北化青', hex: '#06B6D4', glowRgba: 'rgba(6, 182, 212, 0.48)' },
  { id: 'apple', label: '晴空蓝', hex: '#007AFF', glowRgba: 'rgba(0, 122, 255, 0.48)' },
  { id: 'emerald', label: '翡翠绿', hex: '#10B981', glowRgba: 'rgba(16, 185, 129, 0.46)' },
  { id: 'iris', label: '星云紫', hex: '#8B5CF6', glowRgba: 'rgba(139, 92, 246, 0.46)' },
];

export interface PrismAppearanceConfig {
  readonly brightness: PrismBrightness;
  readonly style: PrismColorStyle;
  readonly seedId: string;
  readonly glassQuality: PrismGlassQuality;
}

export interface PrismResolvedTokens {
  readonly page: string;
  readonly card: string;
  readonly block: string;
  readonly inset: string;
  readonly inkPrimary: string;
  readonly inkSecondary: string;
  readonly inkMuted: string;
  readonly accent: string;
  readonly accentContrast: string;
  readonly hairline: string;
  readonly hairlineHot: string;
  readonly dockBg: string;
  readonly dropletBg: string;
  readonly themeColorMeta: string;
}

const STORAGE_KEY = 'unix.prism.appearance.v1';

type AppearanceListener = (cfg: PrismAppearanceConfig) => void;
const listeners = new Set<AppearanceListener>();

export function createDefaultPrismAppearance(isBuctEdition = false): PrismAppearanceConfig {
  return {
    brightness: 'dark',
    style: 'vivid',
    seedId: isBuctEdition ? 'cyan' : 'solar',
    glassQuality: 'ultra',
  };
}

export function resolveSeedPreset(seedId: string, isBuctEdition = false): PrismSeedPreset {
  const found = PRISM_SEED_PRESETS.find((p) => p.id === seedId);
  if (found) return found;
  return PRISM_SEED_PRESETS[isBuctEdition ? 1 : 0];
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/** Mixes two hex colors linearly in sRGB for deterministic pure-Node token resolution & contrast verification. */
export function mixHex(baseHex: string, tintHex: string, weight: number): string {
  const w = Math.max(0, Math.min(1, weight));
  const [r1, g1, b1] = parseHexRgb(baseHex);
  const [r2, g2, b2] = parseHexRgb(tintHex);
  return rgbToHex(r1 + (r2 - r1) * w, g1 + (g2 - g1) * w, b1 + (b2 - b1) * w);
}

/** Relative luminance (WCAG 2.1) for a `#RRGGBB` hex color. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.1 contrast ratio between two hex colors (1..21). */
export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/**
 * Resolves Prism's 4-level SurfaceLevel ladder (`page → card → block → inset`) and semantic inks.
 * Mirrors `chen08209/prism_ui/lib/surface.dart`:
 * - Dark / OLED never step back down in tone; each nested surface gently lifts.
 * - Light uses calm `#F2F4F8` canvas with `#FFFFFF` primary cards and recessed `#EBF0F7` blocks.
 */
export function resolvePrismTokens(
  config: PrismAppearanceConfig,
  isBuctEdition = false,
): PrismResolvedTokens {
  const seed = resolveSeedPreset(config.seedId, isBuctEdition);
  const isLight = config.brightness === 'light';
  const isOled = config.brightness === 'oled';

  // Accent modulated by Prism's 4 color styles
  let accent = seed.hex;
  if (config.style === 'monochrome') {
    accent = isLight ? '#1F2937' : '#E2E8F0';
  } else if (config.style === 'soft') {
    accent = isLight ? mixHex(seed.hex, '#475569', 0.28) : mixHex(seed.hex, '#CBD5E1', 0.22);
  } else if (isLight && seed.id === 'cyan') {
    // Ensure WCAG contrast on light backgrounds for bright cyan
    accent = '#0284C7';
  } else if (isLight && seed.id === 'emerald') {
    accent = '#059669';
  } else if (isLight && seed.id === 'solar') {
    accent = '#EA431F';
  }

  const accentContrast = contrastRatio(accent, '#FFFFFF') >= contrastRatio(accent, '#07090F')
    ? '#FFFFFF'
    : '#07090F';

  // Base 4-level surface ladder
  let page = isLight ? '#F2F4F8' : isOled ? '#000000' : '#07090F';
  let card = isLight ? '#FFFFFF' : isOled ? '#0C0F16' : '#111623';
  let block = isLight ? '#ECEFF5' : isOled ? '#151A25' : '#182032';
  let inset = isLight ? '#E2E7F0' : isOled ? '#1E2534' : '#212B42';

  if (config.style === 'tinted') {
    page = mixHex(page, seed.hex, isLight ? 0.06 : isOled ? 0.03 : 0.08);
    card = mixHex(card, seed.hex, isLight ? 0.025 : 0.07);
    block = mixHex(block, seed.hex, isLight ? 0.08 : 0.09);
    inset = mixHex(inset, seed.hex, isLight ? 0.11 : 0.12);
  }

  const inkPrimary = isLight ? '#111827' : '#F8FAFC';
  const inkSecondary = isLight ? '#475569' : '#94A3B8';
  const inkMuted = isLight ? '#526075' : '#8596AD';

  const hairline = isLight ? 'rgba(15, 23, 42, 0.09)' : 'rgba(255, 255, 255, 0.11)';
  const hairlineHot = isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255, 255, 255, 0.22)';
  const dockBg = isLight
    ? 'rgba(255, 255, 255, 0.76)'
    : isOled
      ? 'rgba(12, 15, 22, 0.84)'
      : 'rgba(17, 22, 34, 0.72)';
  const dropletBg = isLight
    ? 'rgba(255, 255, 255, 0.88)'
    : 'rgba(255, 255, 255, 0.16)';

  return {
    page,
    card,
    block,
    inset,
    inkPrimary,
    inkSecondary,
    inkMuted,
    accent,
    accentContrast,
    hairline,
    hairlineHot,
    dockBg,
    dropletBg,
    themeColorMeta: page,
  };
}

export function loadPrismAppearance(isBuctEdition = false): PrismAppearanceConfig {
  const fallback = createDefaultPrismAppearance(isBuctEdition);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PrismAppearanceConfig>;
    const brightness: PrismBrightness =
      parsed.brightness === 'light' || parsed.brightness === 'oled' || parsed.brightness === 'dark'
        ? parsed.brightness
        : fallback.brightness;
    const style: PrismColorStyle =
      parsed.style === 'vivid' ||
      parsed.style === 'tinted' ||
      parsed.style === 'soft' ||
      parsed.style === 'monochrome'
        ? parsed.style
        : fallback.style;
    const glassQuality: PrismGlassQuality =
      parsed.glassQuality === 'standard' || parsed.glassQuality === 'ultra'
        ? parsed.glassQuality
        : fallback.glassQuality;
    const seedId = PRISM_SEED_PRESETS.some((p) => p.id === parsed.seedId)
      ? String(parsed.seedId)
      : fallback.seedId;
    return { brightness, style, seedId, glassQuality };
  } catch {
    return fallback;
  }
}

export function applyPrismThemeToDocument(
  config: PrismAppearanceConfig,
  isBuctEdition = false,
): PrismResolvedTokens {
  const tokens = resolvePrismTokens(config, isBuctEdition);
  if (typeof document === 'undefined') return tokens;
  const root = document.documentElement;
  root.dataset.prismBrightness = config.brightness;
  root.dataset.prismStyle = config.style;
  root.dataset.prismGlass = config.glassQuality;
  root.dataset.prismSeed = config.seedId;

  if (config.brightness === 'light') {
    root.classList.remove('dark');
    root.style.colorScheme = 'light';
  } else {
    root.classList.add('dark');
    root.style.colorScheme = 'dark';
  }

  root.style.setProperty('--prism-page', tokens.page);
  root.style.setProperty('--prism-card', tokens.card);
  root.style.setProperty('--prism-block', tokens.block);
  root.style.setProperty('--prism-inset', tokens.inset);
  root.style.setProperty('--prism-ink', tokens.inkPrimary);
  root.style.setProperty('--prism-ink-2', tokens.inkSecondary);
  root.style.setProperty('--prism-ink-3', tokens.inkMuted);
  root.style.setProperty('--prism-accent', tokens.accent);
  root.style.setProperty('--prism-accent-contrast', tokens.accentContrast);
  root.style.setProperty('--prism-hairline', tokens.hairline);
  root.style.setProperty('--prism-hairline-hot', tokens.hairlineHot);
  root.style.setProperty('--prism-dock-bg', tokens.dockBg);
  root.style.setProperty('--prism-droplet-bg', tokens.dropletBg);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', tokens.themeColorMeta);
  }

  // Synchronize native Android status/navigation bar background & icon contrast dynamically
  if (typeof window !== 'undefined') {
    const cap = (
      window as unknown as {
        Capacitor?: {
          isNativePlatform?: () => boolean;
          Plugins?: {
            UniXHaptics?: {
              syncSystemBars?: (opts: { isLight: boolean; pageColor: string }) => Promise<unknown>;
            };
          };
        };
      }
    ).Capacitor;
    if (cap?.isNativePlatform?.() && cap.Plugins?.UniXHaptics?.syncSystemBars) {
      void cap.Plugins.UniXHaptics
        .syncSystemBars({
          isLight: config.brightness === 'light',
          pageColor: tokens.page,
        })
        .catch(() => {});
    }
  }
  return tokens;
}

export function savePrismAppearance(
  next: PrismAppearanceConfig,
  isBuctEdition = false,
): PrismAppearanceConfig {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  applyPrismThemeToDocument(next, isBuctEdition);
  listeners.forEach((fn) => fn(next));
  return next;
}

export function subscribePrismAppearance(fn: AppearanceListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
