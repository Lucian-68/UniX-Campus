"use client";

import { motion, useReducedMotion } from "motion/react";
import type { CSSProperties } from "react";
import { cn } from "../../lib/utils";

type ComicTextProps = {
  children: string;
  className?: string;
  style?: CSSProperties;
  fontSize?: number | string;
  as?: "div" | "span";
  dotColor?: string;
  backgroundColor?: string;
  strokeColor?: string;
  shadowColor?: string;
  strokeWidth?: number | string;
};

function toFontSize(value: number | string) {
  return typeof value === "number" ? `${value}rem` : value;
}

export function ComicText({
  children,
  className,
  style,
  fontSize = 5,
  as = "div",
  dotColor = "#EF4444",
  backgroundColor = "#FACC15",
  strokeColor = "#1c1c1e",
  shadowColor = "#EF4444",
  strokeWidth = "0.1em",
}: ComicTextProps) {
  if (typeof children !== "string") {
    throw new Error("children must be a string");
  }

  const reducedMotion = useReducedMotion();
  const MotionComponent = as === "span" ? motion.span : motion.div;
  const stroke = `${typeof strokeWidth === "number" ? `${strokeWidth}px` : strokeWidth} ${strokeColor}`;

  return (
    <MotionComponent
      className={cn("comic-text select-none text-center", className)}
      style={{
        fontSize: toFontSize(fontSize),
        fontFamily: "'Bangers', 'Comic Sans MS', 'Impact', 'Noto Sans SC Variable', sans-serif",
        fontWeight: 900,
        WebkitTextStroke: stroke,
        transform: "skewX(-3deg)",
        textTransform: "none",
        filter: `drop-shadow(3px 3px 0px ${strokeColor}) drop-shadow(2px 2px 0px ${shadowColor})`,
        backgroundColor,
        backgroundImage: `radial-gradient(circle at 1px 1px, ${dotColor} 1px, transparent 0)`,
        backgroundSize: "8px 8px",
        backgroundClip: "text",
        WebkitBackgroundClip: "text",
        WebkitTextFillColor: "transparent",
        ...style,
      }}
      initial={reducedMotion ? false : { opacity: 0, scale: 0.94, rotate: -1 }}
      animate={{ opacity: 1, scale: 1, rotate: 0 }}
      transition={
        reducedMotion
          ? { duration: 0 }
          : { duration: 0.42, ease: [0.175, 0.885, 0.32, 1.275], type: "spring" }
      }
    >
      {children}
    </MotionComponent>
  );
}

export default ComicText;
