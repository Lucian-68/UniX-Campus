/**
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 * Adapted from `chen08209/prism_ui/lib/navigation_dock.dart` (GNU GPL-3.0).
 *
 * Analytical 2nd-order spring simulation ported from chen08209/prism_ui/lib/navigation_dock.dart.
 *
 * Unlike frame-step Euler integration, solving the exact closed-form ODE guarantees:
 * - Frame-rate independence across 60Hz / 90Hz / 120Hz / 144Hz displays
 * - Exact live velocity & acceleration readouts for velocity-stretch + braking-squash jelly wobble
 * - Seamless mid-flight retargeting preserving instantaneous velocity with zero jumps
 */

export interface PrismSpringSpec {
  readonly stiffness: number;
  readonly damping: number;
  readonly mass?: number;
}

/** Matches Flutter's SpringDescription.withDurationAndBounce(durationSec, bounce). */
export function springDurationBounce(durationSec: number, bounce = 0): PrismSpringSpec {
  const omega = (2 * Math.PI) / Math.max(0.02, durationSec);
  const stiffness = omega * omega;
  const damping = bounce >= 0 ? 2 * (1 - bounce) * omega : (2 * omega) / (1 + bounce);
  return { stiffness, damping, mass: 1 };
}

/** Matches Flutter's SpringDescription.withDampingRatio(mass, stiffness, ratio). */
export function springDampingRatio(stiffness: number, ratio: number, mass = 1): PrismSpringSpec {
  return {
    stiffness,
    damping: 2 * ratio * Math.sqrt(stiffness * mass),
    mass,
  };
}

/** Tuned analytical spring constants ported from chen08209/prism_ui/lib/navigation_dock.dart for silky FlClash cushioning. */
export const PRISM_SPRINGS = {
  /** Ultra-tight <14ms 1:1 magnetic pointer tracking during drag without sluggish finger lag. */
  follow: springDampingRatio(5200, 0.96),
  /** Crisp, responsive tab-to-tab glide with smooth liquid landing cushion. */
  travel: springDurationBounce(0.32, 0.14),
  /** Decisive, smooth drag-release landing settle without bounce whiplash. */
  release: springDurationBounce(0.24, 0.04),
  /** Snappy elastic droplet swell on lift-up. */
  lift: springDurationBounce(0.22, 0.08),
  /** Critically damped zero-overshoot settle-down (eliminates negative wall-clip bounce & alpha flicker). */
  drop: springDurationBounce(0.2, 0),
  /** Whole-bar & floating-button elastic press swell. */
  press: springDampingRatio(311, 0.593),
  /** Edge rubber-band overdrag tracking. */
  track: springDurationBounce(0.1, 0),
  /** Visibly springy water-surface tension jelly stretch & deceleration squash without micro-tremor. */
  jelly: springDampingRatio(280, 0.52),
  /** Hover/focus settle. */
  settle: springDurationBounce(0.5, 0.32),
  /** Pointer touch-glow onset & fade. */
  glowIn: springDurationBounce(0.1, 0),
  glowOut: springDurationBounce(0.38, 0),
} as const;

/** Exact iOS / prism_ui hyperbolic rubber-band overdrag curve. */
export function prismRubberBand(overshoot: number, limit: number): number {
  if (overshoot === 0 || limit <= 0) return 0;
  const pull = 1 - 1 / ((Math.abs(overshoot) * 0.55) / limit + 1);
  return limit * pull * Math.sign(overshoot);
}

/** Exact tanh saturation used by prism_ui _wobble(). */
export function prismSaturate(value: number): number {
  return Math.tanh(value);
}

interface ActiveSolution {
  readonly spec: PrismSpringSpec;
  readonly startTimeSec: number;
  readonly target: number;
  readonly x0: number; // initial displacement (value - target)
  readonly v0: number; // initial velocity
  readonly restDist: number;
  readonly restVel: number;
}

export class PrismSpring {
  private _value: number;
  private _velocity = 0;
  private _acceleration = 0;
  private _target: number;
  private _rest: number;
  private _sol: ActiveSolution | null = null;

  constructor(initialValue: number, rest = 1e-3) {
    this._value = initialValue;
    this._target = initialValue;
    this._rest = rest;
  }

  get value(): number {
    return this._value;
  }

  get velocity(): number {
    return this._velocity;
  }

  get acceleration(): number {
    return this._acceleration;
  }

  get target(): number {
    return this._sol ? this._sol.target : this._value;
  }

  get isActive(): boolean {
    return this._sol !== null;
  }

  jumpTo(value: number): void {
    this._value = value;
    this._target = value;
    this._velocity = 0;
    this._acceleration = 0;
    this._sol = null;
  }

  /** Drive spring position directly on VSync during 1:1 finger tracking while preserving live velocity for release. */
  setDriven(value: number, velocity = 0): void {
    this._value = value;
    this._target = value;
    this._velocity = velocity;
    this._acceleration = 0;
    this._sol = null;
  }

  springTo(
    target: number,
    spec: PrismSpringSpec,
    nowSec: number,
    maxInitialVelocity?: number,
  ): void {
    // Evaluate current state at nowSec first so mid-flight retargeting preserves exact velocity
    if (this._sol) {
      this.step(nowSec);
    }
    const m = spec.mass ?? 1;
    const x0 = this._value - target;
    let v0 = this._velocity;
    if (maxInitialVelocity !== undefined && maxInitialVelocity > 0) {
      v0 = Math.max(-maxInitialVelocity, Math.min(maxInitialVelocity, v0));
      this._velocity = v0;
    }
    const restVel = this._rest * Math.sqrt(spec.stiffness / m);

    if (Math.abs(x0) <= this._rest && Math.abs(v0) <= restVel) {
      this.jumpTo(target);
      return;
    }

    this._target = target;
    this._sol = {
      spec,
      startTimeSec: nowSec,
      target,
      x0,
      v0,
      restDist: this._rest,
      restVel,
    };
  }

  /** Advance exact closed-form solution to timestamp `nowSec`. Returns true if still animating. */
  step(nowSec: number): boolean {
    const sol = this._sol;
    if (!sol) return false;

    const t = Math.max(0, nowSec - sol.startTimeSec);
    const { stiffness: k, damping: c } = sol.spec;
    const m = sol.spec.mass ?? 1;
    const { x0, v0, target } = sol;

    const disc = c * c - 4 * m * k;
    let disp: number;
    let vel: number;

    if (Math.abs(disc) < 1e-6) {
      // Critically damped
      const r = -c / (2 * m);
      const c1 = x0;
      const c2 = v0 - r * x0;
      const e = Math.exp(r * t);
      disp = (c1 + c2 * t) * e;
      vel = (c2 + r * (c1 + c2 * t)) * e;
    } else if (disc < 0) {
      // Underdamped (oscillatory / bouncy)
      const alpha = -c / (2 * m);
      const omega = Math.sqrt(-disc) / (2 * m);
      const c1 = x0;
      const c2 = (v0 - alpha * x0) / omega;
      const e = Math.exp(alpha * t);
      const cos = Math.cos(omega * t);
      const sin = Math.sin(omega * t);
      disp = e * (c1 * cos + c2 * sin);
      vel = e * ((alpha * c1 + omega * c2) * cos + (alpha * c2 - omega * c1) * sin);
    } else {
      // Overdamped
      const sq = Math.sqrt(disc);
      const r1 = (-c + sq) / (2 * m);
      const r2 = (-c - sq) / (2 * m);
      const c2 = (v0 - r1 * x0) / (r2 - r1);
      const c1 = x0 - c2;
      const e1 = Math.exp(r1 * t);
      const e2 = Math.exp(r2 * t);
      disp = c1 * e1 + c2 * e2;
      vel = c1 * r1 * e1 + c2 * r2 * e2;
    }

    const acc = (-k * disp - c * vel) / m;

    if (t > 0 && Math.abs(disp) <= sol.restDist && Math.abs(vel) <= sol.restVel) {
      this._value = target;
      this._velocity = 0;
      this._acceleration = 0;
      this._sol = null;
      return false;
    }

    this._value = target + disp;
    this._velocity = vel;
    this._acceleration = acc;
    return true;
  }
}
