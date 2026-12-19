"use client";

import { motion, useReducedMotion, type MotionProps } from "motion/react";
import {
  type ComponentType,
  type ElementType,
  type MouseEventHandler,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

// Adapted from the supplied TextScramble component. Keep each original glyph's
// width so revealing Latin symbols cannot move or reflow a Chinese heading.
type MotionText = ComponentType<MotionProps & {
  children?: ReactNode;
  className?: string;
  onMouseEnter?: MouseEventHandler<Element>;
}>;
const motionComponents = new Map<ElementType, MotionText>();

function getMotionComponent(component: ElementType): MotionText {
  let cached = motionComponents.get(component);
  if (!cached) {
    cached = motion.create(component as never) as MotionText;
    motionComponents.set(component, cached);
  }
  return cached;
}

export type TextScrambleProps = {
  children: string;
  duration?: number;
  speed?: number;
  characterSet?: string;
  as?: ElementType;
  className?: string;
  scrambleColor?: string;
  holdDuration?: number;
  trigger?: boolean;
  triggerOnHover?: boolean;
  onScrambleComplete?: () => void;
  onMouseEnter?: MouseEventHandler<Element>;
} & Omit<MotionProps, "onMouseEnter" | "children">;

export function TextScramble({
  children,
  duration = 0.8,
  speed = 0.04,
  characterSet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
  as = "span",
  className,
  scrambleColor,
  holdDuration = 0,
  trigger = true,
  triggerOnHover = false,
  onScrambleComplete,
  onMouseEnter,
  ...props
}: TextScrambleProps) {
  const reducedMotion = useReducedMotion();
  const MotionComponent = getMotionComponent(as);
  const letters = useMemo(() => Array.from(children), [children]);
  const symbols = useMemo(() => Array.from(characterSet), [characterSet]);
  const [frame, setFrame] = useState<{ characters: string[]; revealed: number } | null>(null);
  const [hoverRun, setHoverRun] = useState(0);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const completed = useRef(onScrambleComplete);
  useEffect(() => { completed.current = onScrambleComplete; }, [onScrambleComplete]);

  useEffect(() => {
    setFrame(null);
    const shouldRun = triggerOnHover ? hoverRun > 0 : trigger;
    if (!shouldRun || reducedMotion !== false || !letters.length || !symbols.length) return;
    const revealMs = Math.max(0, duration * 1000);
    const holdMs = Math.max(0, holdDuration * 1000);
    if (!revealMs && !holdMs) return;
    const started = performance.now();
    const tick = () => {
      const elapsed = performance.now() - started;
      if (elapsed >= holdMs + revealMs) {
        if (interval.current !== null) clearInterval(interval.current);
        interval.current = null;
        setFrame(null);
        completed.current?.();
        return;
      }
      const progress = revealMs ? Math.max(0, elapsed - holdMs) / revealMs : 0;
      const revealed = Math.floor(progress * letters.length);
      setFrame({
        revealed,
        characters: letters.map((letter, index) => index < revealed || /\s/u.test(letter)
          ? letter
          : symbols[Math.floor(Math.random() * symbols.length)]),
      });
    };
    tick();
    interval.current = setInterval(tick, Math.max(16, speed * 1000));
    return () => {
      if (interval.current !== null) clearInterval(interval.current);
      interval.current = null;
    };
  }, [children, duration, holdDuration, hoverRun, letters, reducedMotion, speed, symbols, trigger, triggerOnHover]);

  return (
    <MotionComponent
      {...props}
      className={["text-scramble", "font-mono", className].filter(Boolean).join(" ")}
      onMouseEnter={(event) => {
        onMouseEnter?.(event);
        if (triggerOnHover && interval.current === null) setHoverRun((run) => run + 1);
      }}
    >
      <span className="text-scramble-accessible">{children}</span>
      <span aria-hidden="true">
        {letters.map((letter, index) => (
          <span className="text-scramble-character" key={`${index}-${letter}`}>
            <span className="text-scramble-measure">{letter}</span>
            <span
              className="text-scramble-glyph"
              style={frame && index >= frame.revealed ? { color: scrambleColor } : undefined}
            >{frame?.characters[index] ?? letter}</span>
          </span>
        ))}
      </span>
    </MotionComponent>
  );
}

export default TextScramble;
