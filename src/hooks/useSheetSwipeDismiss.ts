/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */

import { animate, useMotionValue, type MotionValue } from 'motion/react';
import type React from 'react';
import { useEffect, useRef } from 'react';
import { triggerSensory } from '../utils/sensory';

export interface SheetSwipeDismissOptions {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly dismissOffsetPx?: number;
  readonly dismissVelocityPxPerSec?: number;
}

export interface SheetSwipeDismissBindings {
  readonly dragY: MotionValue<number>;
  readonly gripHandlers: {
    readonly onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
    readonly onPointerMove: (e: React.PointerEvent<HTMLElement>) => void;
    readonly onPointerUp: (e: React.PointerEvent<HTMLElement>) => void;
    readonly onPointerCancel: (e: React.PointerEvent<HTMLElement>) => void;
  };
}

/**
 * Unified 120Hz damped bottom-sheet swipe-to-dismiss hook.
 * - Zero haptic buzz on initial pointerdown.
 * - 1:1 follow downward with 0.2x upward rubber-band resistance.
 * - Single crisp detent tick when dragging past the dismiss threshold.
 * - Velocity-aware dismiss or spring snap-back on release.
 */
export function useSheetSwipeDismiss({
  open,
  onClose,
  dismissOffsetPx = 92,
  dismissVelocityPxPerSec = 500,
}: SheetSwipeDismissOptions): SheetSwipeDismissBindings {
  const dragY = useMotionValue(0);
  const stateRef = useRef<{
    id: number;
    startY: number;
    lastY: number;
    lastT: number;
    vy: number;
    crossed: boolean;
  } | null>(null);

  useEffect(() => {
    if (open) {
      dragY.set(0);
      stateRef.current = null;
    }
  }, [open, dragY]);

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement)?.closest('button, a, input, textarea, select')) return;
    stateRef.current = {
      id: e.pointerId,
      startY: e.clientY,
      lastY: e.clientY,
      lastT: performance.now(),
      vy: 0,
      crossed: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = stateRef.current;
    if (!d || d.id !== e.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - d.lastT) / 1000;
    d.vy = (e.clientY - d.lastY) / dt;
    d.lastY = e.clientY;
    d.lastT = now;

    const dy = e.clientY - d.startY;
    const nextY = dy < 0 ? dy * 0.2 : dy;
    dragY.set(nextY);

    const crossed = nextY >= dismissOffsetPx;
    if (crossed && !d.crossed) {
      d.crossed = true;
      triggerSensory('tick');
    } else if (!crossed && d.crossed && nextY < dismissOffsetPx - 14) {
      d.crossed = false;
    }
  };

  const finish = (e: React.PointerEvent<HTMLElement>) => {
    const d = stateRef.current;
    if (!d || d.id !== e.pointerId) return;
    stateRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic events
    }

    const offset = dragY.get();
    if (offset >= dismissOffsetPx || (offset > 28 && d.vy > dismissVelocityPxPerSec)) {
      if (!d.crossed) triggerSensory('tick');
      onClose();
    } else {
      animate(dragY, 0, {
        type: 'spring',
        stiffness: 460,
        damping: 35,
        mass: 0.78,
      });
    }
  };

  return {
    dragY,
    gripHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: finish,
      onPointerCancel: finish,
    },
  };
}
