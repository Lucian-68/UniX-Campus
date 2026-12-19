"use client";

import {
  type AnimationOptions,
  motion,
  stagger,
  useAnimate,
  useReducedMotion,
} from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import "@fontsource-variable/roboto-flex/standard.css";
import "@fontsource-variable/noto-sans-sc/wght.css";

export type VariableFontHoverProps = {
  label: string;
  fromFontVariationSettings?: string;
  toFontVariationSettings?: string;
  transition?: AnimationOptions;
  staggerDuration?: number;
  staggerFrom?: "first" | "last" | "center" | number;
  className?: string;
  onClick?: () => void;
};

const DEFAULT_TRANSITION: AnimationOptions = { duration: 0.7, type: "spring" };
const CJK_CHARACTER = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

type GraphemeSegmenter = new (
  locale: undefined,
  options: { granularity: "grapheme" },
) => { segment: (text: string) => Iterable<{ segment: string }> };

function splitLetters(label: string) {
  const Segmenter = (Intl as typeof Intl & { Segmenter?: GraphemeSegmenter }).Segmenter;
  return Segmenter
    ? Array.from(new Segmenter(undefined, { granularity: "grapheme" }).segment(label), ({ segment }) => segment)
    : Array.from(label);
}

function slant(settings: string) {
  return Number(settings.match(/["']slnt["']\s+(-?[\d.]+)/)?.[1] || 0);
}

export function VariableFontHover({
  label,
  fromFontVariationSettings = "'wght' 400, 'slnt' 0",
  toFontVariationSettings = "'wght' 900, 'slnt' -10",
  transition = DEFAULT_TRANSITION,
  staggerDuration = 0.03,
  staggerFrom = "first",
  className,
  onClick,
}: VariableFontHoverProps) {
  const [scope, animate] = useAnimate<HTMLSpanElement>();
  const reducedMotion = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);
  const [isTouchActive, setIsTouchActive] = useState(false);
  const touchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const letters = useMemo(() => splitLetters(label), [label]);
  const active = !reducedMotion && (isHovered || isTouchActive);

  useEffect(() => {
    if (!letters.length) return;
    const settings = active ? toFontVariationSettings : fromFontVariationSettings;
    const options: AnimationOptions = reducedMotion
      ? { duration: 0, delay: 0 }
      : {
          ...transition,
          // Keep long signatures responsive rather than staggering for several seconds.
          delay: stagger(Math.min(staggerDuration, 0.24 / Math.max(1, letters.length - 1)), { from: staggerFrom }),
        };
    const animations = [animate(".letter", { fontVariationSettings: settings }, options)];
    const cjkLetters = scope.current?.querySelectorAll<HTMLElement>(".letter-fallback-slant");
    if (cjkLetters?.length) {
      // Noto Sans SC has a real weight axis, but no slant axis.
      animations.push(animate(cjkLetters, { skewX: slant(settings) }, options));
    }
    return () => animations.forEach((animation) => animation.stop());
  }, [active, animate, fromFontVariationSettings, label, letters.length, reducedMotion, scope, staggerDuration, staggerFrom, toFontVariationSettings, transition]);

  useEffect(() => () => {
    if (touchTimer.current !== null) clearTimeout(touchTimer.current);
  }, []);

  const finishTouch = () => {
    if (touchTimer.current !== null) clearTimeout(touchTimer.current);
    touchTimer.current = setTimeout(() => {
      touchTimer.current = null;
      setIsTouchActive(false);
    }, 800);
  };

  return (
    <motion.span
      aria-label={label}
      className={["variable-font-hover", className].filter(Boolean).join(" ")}
      onClick={onClick}
      onHoverStart={() => setIsHovered(true)}
      onHoverEnd={() => setIsHovered(false)}
      onPointerDown={(event) => {
        if (event.pointerType !== "touch") return;
        if (touchTimer.current !== null) clearTimeout(touchTimer.current);
        setIsTouchActive(true);
      }}
      onPointerUp={(event) => {
        if (event.pointerType === "touch") finishTouch();
      }}
      onPointerCancel={() => {
        if (touchTimer.current !== null) clearTimeout(touchTimer.current);
        touchTimer.current = null;
        setIsTouchActive(false);
      }}
      ref={scope}
    >
      <span className="variable-font-sr-only">{label}</span>
      {letters.map((letter, index) => {
        const cjk = CJK_CHARACTER.test(letter);
        return (
          <span
            aria-hidden="true"
            className={`variable-font-character${cjk ? " variable-font-character-cjk" : ""}`}
            data-letter={letter}
            // Reserve the heavier glyph's width so the line does not jump on hover.
            style={{ fontVariationSettings: toFontVariationSettings }}
            key={`${letter}-${index}`}
          >
            <motion.span
              className={`letter${cjk ? " letter-fallback-slant" : ""}`}
              style={{
                fontVariationSettings: fromFontVariationSettings,
                ...(cjk ? { skewX: slant(fromFontVariationSettings) } : {}),
              }}
            >
              {letter}
            </motion.span>
          </span>
        );
      })}
    </motion.span>
  );
}

export default VariableFontHover;
