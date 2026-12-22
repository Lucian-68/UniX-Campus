import { useEffect, useState } from 'react';
import { useActiveSchool } from '../hooks/useActiveSchool';
import {
  loadPrismAppearance,
  subscribePrismAppearance,
  type PrismAppearanceConfig,
} from '../services/prismTheme';
import type { AuroraMood } from '../types/aura';

export interface AmbientAuroraProps {
  readonly mood: AuroraMood;
}

const DARK_MOOD_STYLES: Record<AuroraMood, string> = {
  crimson:
    'radial-gradient(circle at 46% 14%, rgba(255, 94, 58, 0.11), transparent 50%), radial-gradient(circle at 78% 68%, rgba(245, 166, 35, 0.06), transparent 48%)',
  emerald:
    'radial-gradient(circle at 38% 14%, rgba(16, 185, 129, 0.1), transparent 50%), radial-gradient(circle at 76% 64%, rgba(6, 182, 212, 0.06), transparent 48%)',
  amber:
    'radial-gradient(circle at 52% 14%, rgba(245, 166, 35, 0.09), transparent 50%), radial-gradient(circle at 22% 58%, rgba(139, 92, 246, 0.055), transparent 46%)',
  cyan:
    'radial-gradient(circle at 48% 14%, rgba(6, 182, 212, 0.1), transparent 50%), radial-gradient(circle at 74% 68%, rgba(16, 185, 129, 0.06), transparent 48%)',
};

const LIGHT_MOOD_STYLES: Record<AuroraMood, string> = {
  crimson:
    'radial-gradient(circle at 46% 14%, rgba(255, 94, 58, 0.11), transparent 52%), radial-gradient(circle at 80% 62%, rgba(245, 166, 35, 0.08), transparent 50%)',
  emerald:
    'radial-gradient(circle at 38% 14%, rgba(16, 185, 129, 0.11), transparent 52%), radial-gradient(circle at 76% 62%, rgba(6, 182, 212, 0.08), transparent 50%)',
  amber:
    'radial-gradient(circle at 52% 14%, rgba(245, 166, 35, 0.1), transparent 52%), radial-gradient(circle at 24% 58%, rgba(139, 92, 246, 0.07), transparent 48%)',
  cyan:
    'radial-gradient(circle at 48% 14%, rgba(6, 182, 212, 0.12), transparent 52%), radial-gradient(circle at 74% 64%, rgba(0, 122, 255, 0.07), transparent 50%)',
};

/**
 * Restrained Prism × Apple HIG AmbientAurora:
 * Single persistent GPU-promoted backdrop layer. Calms background noise so foreground
 * typography and floating Liquid Glass chrome stay unmistakably legible in Dark, Light, and OLED modes.
 */
export function AmbientAurora({ mood }: Readonly<AmbientAuroraProps>) {
  const { isBuct } = useActiveSchool();
  const [appearance, setAppearance] = useState<PrismAppearanceConfig>(() =>
    loadPrismAppearance(isBuct),
  );

  useEffect(() => subscribePrismAppearance(setAppearance), []);

  const isLight = appearance.brightness === 'light';
  const isOled = appearance.brightness === 'oled';
  const isMono = appearance.style === 'monochrome';

  const auraBackground = isMono
    ? isLight
      ? 'radial-gradient(circle at 50% 10%, rgba(15, 23, 42, 0.05), transparent 52%)'
      : 'radial-gradient(circle at 50% 10%, rgba(255, 255, 255, 0.05), transparent 52%)'
    : isLight
      ? LIGHT_MOOD_STYLES[mood]
      : DARK_MOOD_STYLES[mood];

  return (
    <div
      aria-hidden="true"
      data-testid="ambient-aurora"
      className="gpu-layer pointer-events-none fixed inset-0 min-h-[100dvh] overflow-hidden bg-surface transition-colors duration-200"
    >
      {/* 1/4-resolution GPU-upscaled soft ambient glow: 16x fewer Skia raster pixels on tab switch! */}
      <div
        className="absolute top-0 left-0 h-[25%] w-[25%] will-change-transform"
        style={{
          background: auraBackground,
          transform: 'scale(4) translateZ(0)',
          transformOrigin: '0 0',
          opacity: isOled ? 0.35 : appearance.style === 'soft' ? 0.65 : 1,
        }}
      />
    </div>
  );
}
