import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';

export interface RollingNumberProps {
  readonly value: number | string;
  readonly className?: string;
}

/**
 * GPU-composited mechanical spring odometer roller.
 * Renders immediately on initial mount (preventing clipped ". h" flash when switching views)
 * and spring-rolls vertically only when the numeric value actually changes.
 */
export function RollingNumber({ value, className = '' }: Readonly<RollingNumberProps>) {
  const reducedMotion = useReducedMotion();
  const str = String(value);
  const prevStrRef = useRef<string>(str);
  const prevValueRef = useRef<number>(Number(value) || 0);
  const numericVal = Number(value);
  const valueChanged = str !== prevStrRef.current;
  const direction = !Number.isNaN(numericVal) && numericVal < prevValueRef.current ? -1 : 1;

  useEffect(() => {
    prevStrRef.current = str;
    if (!Number.isNaN(numericVal)) {
      prevValueRef.current = numericVal;
    }
  }, [numericVal, str]);

  if (reducedMotion) {
    return <span className={`tabular-nums ${className}`}>{str}</span>;
  }

  return (
    <span
      className={`inline-block align-baseline tabular-nums ${className}`}
      style={{ clipPath: 'inset(-2px -1px)' }}
    >
      {str.split('').map((ch, idx) => {
        const isDigit = ch >= '0' && ch <= '9';
        if (!isDigit) {
          return <span key={`sep-${idx}-${ch}`}>{ch}</span>;
        }
        return (
          <motion.span
            key={`${idx}-${ch}`}
            initial={valueChanged ? { y: direction > 0 ? '80%' : '-80%', opacity: 0.25 } : false}
            animate={{ y: '0%', opacity: 1 }}
            transition={{ type: 'spring', stiffness: 460, damping: 28, mass: 0.7 }}
            className="inline-block will-change-transform"
          >
            {ch}
          </motion.span>
        );
      })}
    </span>
  );
}
