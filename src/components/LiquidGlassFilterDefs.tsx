import { memo, useEffect, useState } from 'react';
import { getLiquidGlassOpticsAssets, type LiquidGlassOpticsAssets } from '../services/liquidGlassOptics';

const EMPTY_OPTICS_ASSETS: LiquidGlassOpticsAssets = {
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

interface ChromaticFilterProps {
  readonly id: string;
  readonly dispRed: string;
  readonly dispGreen: string;
  readonly dispBlue: string;
  readonly scale: number;
  readonly isLight: boolean;
}

function ChromaticLensFilter({
  id,
  dispRed,
  dispGreen,
  dispBlue,
  scale,
  isLight,
}: Readonly<ChromaticFilterProps>) {
  return (
    <filter
      id={id}
      filterUnits="objectBoundingBox"
      primitiveUnits="userSpaceOnUse"
      x="0%"
      y="0%"
      width="100%"
      height="100%"
      colorInterpolationFilters="sRGB"
    >
      {dispRed && dispGreen && dispBlue ? (
        isLight ? (
          /*
            Light-mode True Optical Chromatic Dispersion:
            - Displaces R, G, B independently along curved SDF bevel normal.
            - Extracts ONLY the displaced non-overlapping fringe pixels (`wR OUT wG` -> coral-amber,
              `wB OUT wG` -> electric cyan-blue) and composites them cleanly beneath the bent core glyph `wG`.
            - Center 58% of pill has zero displacement -> 100% original color & razor-sharp at rest!
          */
          <>
            <feImage href={dispRed} xlinkHref={dispRed} preserveAspectRatio="none" result="dR" />
            <feImage href={dispGreen} xlinkHref={dispGreen} preserveAspectRatio="none" result="dG" />
            <feImage href={dispBlue} xlinkHref={dispBlue} preserveAspectRatio="none" result="dB" />

            <feDisplacementMap
              in="SourceGraphic"
              in2="dR"
              scale={scale}
              xChannelSelector="R"
              yChannelSelector="G"
              result="wR"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="dG"
              scale={scale}
              xChannelSelector="R"
              yChannelSelector="G"
              result="wG"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="dB"
              scale={scale}
              xChannelSelector="R"
              yChannelSelector="G"
              result="wB"
            />

            <feComposite in="wR" in2="wG" operator="out" result="rawFringeR" />
            <feComposite in="wB" in2="wG" operator="out" result="rawFringeB" />

            <feColorMatrix
              in="rawFringeR"
              type="matrix"
              values="0 0 0 0 1.0  0 0 0 0 0.36  0 0 0 0 0.14  0 0 0 0.72 0"
              result="warmFringe"
            />
            <feColorMatrix
              in="rawFringeB"
              type="matrix"
              values="0 0 0 0 0.0  0 0 0 0 0.62  0 0 0 0 1.0  0 0 0 0.76 0"
              result="coolFringe"
            />

            <feMerge>
              <feMergeNode in="warmFringe" />
              <feMergeNode in="coolFringe" />
              <feMergeNode in="wG" />
            </feMerge>
          </>
        ) : (
          /*
            Dark-mode FlClash RGB Chromatic Dispersion (`LiquidGlassStyle.lensContent`):
            - Separates R, G, B through aspect-exact capsule SDF bevel maps.
            - Combines via additive screen blend for glowing electric cyan/blue + warm orange-red
              prism fringes along curved droplet edges, with 100% undistorted crystal center.
          */
          <>
            <feImage href={dispRed} xlinkHref={dispRed} preserveAspectRatio="none" result="dR" />
            <feImage href={dispGreen} xlinkHref={dispGreen} preserveAspectRatio="none" result="dG" />
            <feImage href={dispBlue} xlinkHref={dispBlue} preserveAspectRatio="none" result="dB" />

            <feDisplacementMap
              in="SourceGraphic"
              in2="dR"
              scale={scale}
              xChannelSelector="R"
              yChannelSelector="G"
              result="wR"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="dG"
              scale={scale}
              xChannelSelector="R"
              yChannelSelector="G"
              result="wG"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="dB"
              scale={scale}
              xChannelSelector="R"
              yChannelSelector="G"
              result="wB"
            />

            <feColorMatrix
              in="wR"
              type="matrix"
              values="1.08 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="onlyR"
            />
            <feColorMatrix
              in="wG"
              type="matrix"
              values="0 0 0 0 0  0 1.08 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="onlyG"
            />
            <feColorMatrix
              in="wB"
              type="matrix"
              values="0 0 0 0 0  0 0 0 0 0  0 0 1.08 0 0  0 0 0 1 0"
              result="onlyB"
            />

            <feBlend in="onlyR" in2="onlyG" mode="screen" result="rg" />
            <feBlend in="rg" in2="onlyB" mode="screen" result="rgb" />
          </>
        )
      ) : (
        <feOffset dx="0" dy="0" />
      )}
    </filter>
  );
}

/**
 * Global hidden SVG optical filter definitions for Prism Ultra Liquid Glass.
 *
 * Mounted permanently once at the app shell root and bound statically to fixed-size
 * lens layers (NEVER toggled mid-motion) so Android WebView Skia keeps the tiny
 * RenderPass warm in VRAM with ZERO lift/settle pipeline rebuild stutter.
 */
export const LiquidGlassFilterDefs = memo(function LiquidGlassFilterDefs() {
  const [assets, setAssets] = useState<LiquidGlassOpticsAssets>(EMPTY_OPTICS_ASSETS);

  useEffect(() => {
    let cancelled = false;
    const hydrate = () => {
      if (cancelled) return;
      setAssets(getLiquidGlassOpticsAssets());
    };
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(hydrate, { timeout: 1200 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(idleId);
      };
    }
    const timer = window.setTimeout(hydrate, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="0"
      height="0"
      className="pointer-events-none fixed h-0 w-0 overflow-hidden"
    >
      <defs>
        {/* 1. BottomDock 1.5:1 Aspect Capsule Chromatic Dispersion (Dark & Light) */}
        <ChromaticLensFilter
          id="prism-lens-content-optics"
          dispRed={assets.dispRed}
          dispGreen={assets.dispGreen}
          dispBlue={assets.dispBlue}
          scale={13.5}
          isLight={false}
        />
        <ChromaticLensFilter
          id="prism-lens-content-optics-light"
          dispRed={assets.dispRed}
          dispGreen={assets.dispGreen}
          dispBlue={assets.dispBlue}
          scale={9.5}
          isLight={true}
        />

        {/* 2. SegmentedControl 4:1 Aspect Pill Chromatic Dispersion (Dark & Light, zero stretch!) */}
        <ChromaticLensFilter
          id="prism-seg-lens-optics"
          dispRed={assets.segDispRed}
          dispGreen={assets.segDispGreen}
          dispBlue={assets.segDispBlue}
          scale={12.5}
          isLight={false}
        />
        <ChromaticLensFilter
          id="prism-seg-lens-optics-light"
          dispRed={assets.segDispRed}
          dispGreen={assets.segDispGreen}
          dispBlue={assets.segDispBlue}
          scale={9.0}
          isLight={true}
        />

        {/* 3. Lifted Lens Backdrop Optics (LiquidGlassStyle.lens) */}
        <filter
          id="prism-liquid-refract"
          filterUnits="objectBoundingBox"
          primitiveUnits="userSpaceOnUse"
          x="0%"
          y="0%"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          {assets.dispBackdrop ? (
            <>
              <feImage
                href={assets.dispBackdrop}
                xlinkHref={assets.dispBackdrop}
                preserveAspectRatio="none"
                result="dBg"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="dBg"
                scale="12"
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </>
          ) : (
            <feOffset dx="0" dy="0" />
          )}
        </filter>
      </defs>
    </svg>
  );
});
