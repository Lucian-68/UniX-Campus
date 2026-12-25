import { memo } from 'react';

/**
 * Lightweight zero-CPU global SVG defs placeholder (kept for shell contract compatibility;
 * live droplet refraction runs natively on BottomDock's WebGL shader with 0ms boot cost).
 */
export const LiquidGlassFilterDefs = memo(function LiquidGlassFilterDefs() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="0"
      height="0"
      className="pointer-events-none fixed h-0 w-0 overflow-hidden"
    >
      <defs>
        <filter id="prism-lens-content-optics" />
        <filter id="prism-lens-content-optics-light" />
        <filter id="prism-seg-lens-optics" />
        <filter id="prism-seg-lens-optics-light" />
        <filter id="prism-liquid-refract" />
      </defs>
    </svg>
  );
});
