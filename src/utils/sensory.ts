/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */

import { Capacitor, registerPlugin } from '@capacitor/core';

export type SensoryKind = 'tick' | 'confirm' | 'dismiss' | 'warp' | 'morph' | 'undo';
export type HapticMode = 'crisp' | 'light' | 'strong' | 'off';

interface UniXHapticsPluginInterface {
  feedback(options: { kind: SensoryKind; mode: HapticMode }): Promise<{
    performed?: boolean;
    path?: string;
  }>;
}

// Register through @capacitor/core so Capacitor 8 binds the native UniXHaptics Java plugin
const UniXHapticsNative = registerPlugin<UniXHapticsPluginInterface>('UniXHaptics');

const SOUND_PREF_KEY = 'unix_sensory_sound_v1';
const SOUND_CHANGE_EVENT = 'unix:sensory-pref-change';
const HAPTIC_MODE_KEY = 'unix_haptic_mode_v1';
const HAPTIC_MODE_EVENT = 'unix:haptic-mode-change';

let cachedAudioCtx: AudioContext | null = null;
let cachedEnabled: boolean | null = null;
let cachedHapticMode: HapticMode | null = null;
let lastTickSoundAt = 0;
let lastTickHapticAt = 0;

function readStoredHapticMode(): HapticMode {
  if (typeof window === 'undefined') return 'crisp';
  try {
    const raw = window.localStorage.getItem(HAPTIC_MODE_KEY);
    if (raw === 'crisp' || raw === 'light' || raw === 'strong' || raw === 'off') return raw;
    return 'crisp';
  } catch {
    return 'crisp';
  }
}

export function getHapticMode(): HapticMode {
  if (cachedHapticMode === null) {
    cachedHapticMode = readStoredHapticMode();
  }
  return cachedHapticMode;
}

export function setHapticMode(mode: HapticMode): void {
  cachedHapticMode = mode;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HAPTIC_MODE_KEY, mode);
    } catch {
      // Ignore storage quota / private mode failures
    }
    window.dispatchEvent(new CustomEvent<HapticMode>(HAPTIC_MODE_EVENT, { detail: mode }));
  }
}

export function subscribeHapticMode(listener: (mode: HapticMode) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<HapticMode>;
    listener(custom.detail);
  };
  window.addEventListener(HAPTIC_MODE_EVENT, handler);
  return () => window.removeEventListener(HAPTIC_MODE_EVENT, handler);
}

function readStoredPref(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(SOUND_PREF_KEY);
    if (raw === '1' || raw === 'true') return true;
    return false;
  } catch {
    return false;
  }
}

export function isSoundEnabled(): boolean {
  if (cachedEnabled === null) {
    cachedEnabled = readStoredPref();
  }
  return cachedEnabled;
}

export function setSoundEnabled(enabled: boolean): void {
  cachedEnabled = enabled;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SOUND_PREF_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage quota / private mode failures
    }
    window.dispatchEvent(new CustomEvent<boolean>(SOUND_CHANGE_EVENT, { detail: enabled }));
  }
}

export function subscribeSensory(listener: (enabled: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<boolean>;
    listener(Boolean(custom.detail));
  };
  window.addEventListener(SOUND_CHANGE_EVENT, handler);
  return () => window.removeEventListener(SOUND_CHANGE_EVENT, handler);
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!cachedAudioCtx) {
    try {
      cachedAudioCtx = new AudioCtor();
    } catch {
      return null;
    }
  }
  if (cachedAudioCtx.state === 'suspended') {
    cachedAudioCtx.resume().catch(() => {});
  }
  return cachedAudioCtx;
}

function playTone(
  ctx: AudioContext,
  startAt: number,
  freqStart: number,
  freqEnd: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, startAt);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startAt + duration);
  }
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(gainPeak, startAt + Math.min(0.006, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.01);
}

export function playGlassSound(kind: SensoryKind): void {
  if (!isSoundEnabled()) return;
  if (kind === 'tick') {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastTickSoundAt < 28) return;
    lastTickSoundAt = nowMs;
  }
  const ctx = getAudioContext();
  if (!ctx || ctx.state === 'closed') return;
  const now = ctx.currentTime;

  try {
    switch (kind) {
      case 'tick':
        playTone(ctx, now, 2250, 1480, 0.018, 0.032, 'triangle');
        playTone(ctx, now, 780, 560, 0.022, 0.024, 'sine');
        break;
      case 'confirm':
        playTone(ctx, now, 523.25, 587.33, 0.085, 0.055, 'sine');
        playTone(ctx, now + 0.035, 783.99, 1046.5, 0.13, 0.05, 'triangle');
        break;
      case 'dismiss':
        playTone(ctx, now, 340, 175, 0.06, 0.05, 'sine');
        break;
      case 'warp':
        playTone(ctx, now, 420, 1180, 0.16, 0.048, 'sine');
        playTone(ctx, now + 0.07, 880, 1318.5, 0.14, 0.038, 'triangle');
        break;
      case 'morph':
        playTone(ctx, now, 620, 880, 0.095, 0.04, 'sine');
        break;
      case 'undo':
        playTone(ctx, now, 660, 440, 0.085, 0.045, 'sine');
        break;
    }
  } catch {
    // WebAudio playback blocked before user interaction — ignore silently
  }
}

const HAPTIC_PATTERNS: Record<SensoryKind, number | number[]> = {
  tick: 10,
  confirm: [10, 16, 16],
  dismiss: 14,
  warp: [10, 22, 16, 20, 12],
  morph: 12,
  undo: [10, 14, 10],
};

export function triggerHaptic(kind: SensoryKind, overrideMode?: HapticMode): void {
  const mode = overrideMode ?? getHapticMode();
  if (mode === 'off') return;
  if (kind === 'tick') {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastTickHapticAt < 26) return;
    lastTickHapticAt = nowMs;
  }
  // Prefer native Android DecorView linear-motor / unblocked Vibrator via registered Capacitor plugin
  if (Capacitor.isNativePlatform()) {
    void UniXHapticsNative.feedback({ kind, mode }).catch(() => {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(HAPTIC_PATTERNS[kind]);
        } catch {
          // Ignore unsupported vibration environments
        }
      }
    });
    return;
  }
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(HAPTIC_PATTERNS[kind]);
  } catch {
    // Ignore unsupported vibration environments
  }
}

export function triggerSensory(kind: SensoryKind): void {
  // Fire crisp hardware micro-vibration immediately (independent of audio mute, matching iOS / FlClash)
  triggerHaptic(kind);
  if (!isSoundEnabled()) return;
  // Defer WebAudio off the critical touch/rAF input frame to preserve 120Hz frame pacing
  if (typeof window !== 'undefined') {
    window.setTimeout(() => {
      playGlassSound(kind);
    }, 0);
    return;
  }
  playGlassSound(kind);
}
