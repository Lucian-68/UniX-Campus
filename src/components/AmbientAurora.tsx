import { memo, useEffect, useState } from 'react';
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
    'radial-gradient(circle at 46% 12%, rgba(255, 94, 58, 0.045), transparent 52%)',
  emerald:
    'radial-gradient(circle at 38% 12%, rgba(16, 185, 129, 0.042), transparent 52%)',
  amber:
    'radial-gradient(circle at 52% 12%, rgba(245, 166, 35, 0.042), transparent 52%)',
  cyan:
    'radial-gradient(circle at 48% 12%, rgba(6, 182, 212, 0.045), transparent 52%)',
};

const LIGHT_MOOD_STYLES: Record<AuroraMood, string> = {
  crimson:
    'radial-gradient(circle at 46% 12%, rgba(255, 94, 58, 0.05), transparent 54%)',
  emerald:
    'radial-gradient(circle at 38% 12%, rgba(16, 185, 129, 0.05), transparent 54%)',
  amber:
    'radial-gradient(circle at 52% 12%, rgba(245, 166, 35, 0.048), transparent 54%)',
  cyan:
    'radial-gradient(circle at 48% 12%, rgba(6, 182, 212, 0.055), transparent 54%)',
};

/**
 * Restrained Prism × Apple HIG AmbientAurora:
 * Single persistent GPU-promoted backdrop layer. Calms background noise so foreground
 * typography and floating Liquid Glass chrome stay unmistakably legible in Dark, Light, and OLED modes.
 */
export const AmbientAurora = memo(function AmbientAurora({ mood }: Readonly<AmbientAuroraProps>) {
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
});
