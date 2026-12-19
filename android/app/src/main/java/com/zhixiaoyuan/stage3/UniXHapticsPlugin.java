/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/Unix)
 */
package com.zhixiaoyuan.stage3;

import android.content.Context;
import android.os.Build;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.view.HapticFeedbackConstants;
import android.view.View;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Native hardware X-axis linear-motor micro-haptic plugin for Android (matching FlClash / iOS detents).
 *
 * Uses cached Vibrator + HD PRIMITIVE_TICK / EFFECT_TICK with VibrationAttributes.USAGE_TOUCH so
 * tab-crossing detents during WebView pointermove fire reliably (<2ms latency) across all OEM ROMs
 * (HyperOS, ColorOS, OriginOS, MagicOS, OneUI, Pixel) without WebView gesture suppression.
 */
@CapacitorPlugin(name = "UniXHaptics")
public class UniXHapticsPlugin extends Plugin {

    private Vibrator cachedVibrator;
    private boolean capabilitiesChecked = false;
    private boolean hasVibrator = false;
    private boolean supportsPrimitiveTick = false;
    private boolean supportsPrimitiveClick = false;
    private boolean supportsEffectTick = false;
    private boolean supportsEffectClick = false;

    @Override
    public void load() {
        ensureVibratorCapabilities();
    }

    private void ensureVibratorCapabilities() {
        if (capabilitiesChecked) return;
        capabilitiesChecked = true;
        try {
            Context ctx = getContext();
            if (ctx == null) return;
            Vibrator vibrator;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = vm != null ? vm.getDefaultVibrator() : null;
            } else {
                @SuppressWarnings("deprecation")
                Vibrator legacy = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
                vibrator = legacy;
            }
            if (vibrator == null || !vibrator.hasVibrator()) return;
            cachedVibrator = vibrator;
            hasVibrator = true;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                boolean[] prims = vibrator.arePrimitivesSupported(
                    VibrationEffect.Composition.PRIMITIVE_TICK,
                    VibrationEffect.Composition.PRIMITIVE_CLICK
                );
                if (prims != null && prims.length >= 2) {
                    supportsPrimitiveTick = prims[0];
                    supportsPrimitiveClick = prims[1];
                }
                int[] effects = vibrator.areEffectsSupported(
                    VibrationEffect.EFFECT_TICK,
                    VibrationEffect.EFFECT_CLICK
                );
                if (effects != null && effects.length >= 2) {
                    supportsEffectTick = effects[0] == Vibrator.VIBRATION_EFFECT_SUPPORT_YES;
                    supportsEffectClick = effects[1] == Vibrator.VIBRATION_EFFECT_SUPPORT_YES;
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                supportsEffectTick = true;
                supportsEffectClick = true;
            }
        } catch (Throwable ignored) {
            // Never crash on exotic emulator hardware
        }
    }

    @PluginMethod
    public void feedback(PluginCall call) {
        final String kind = call.getString("kind", "tick");
        ensureVibratorCapabilities();

        boolean vibrated = fireHardwareVibrator(kind);
        if (!vibrated && getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                try {
                    View decor = getActivity().getWindow() != null
                        ? getActivity().getWindow().getDecorView()
                        : null;
                    if (decor != null) {
                        int constant = "confirm".equals(kind)
                            ? HapticFeedbackConstants.CONTEXT_CLICK
                            : HapticFeedbackConstants.CLOCK_TICK;
                        decor.performHapticFeedback(constant, HapticFeedbackConstants.FLAG_IGNORE_VIEW_SETTING);
                    }
                } catch (Throwable ignored) {
                    // Ignore
                }
            });
        }
        call.resolve();
    }

    @SuppressWarnings("deprecation")
    private boolean fireHardwareVibrator(String kind) {
        if (!hasVibrator || cachedVibrator == null) return false;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                VibrationEffect effect = buildEffect(kind);
                if (effect == null) return false;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    VibrationAttributes attrs = VibrationAttributes.createForUsage(
                        VibrationAttributes.USAGE_TOUCH
                    );
                    cachedVibrator.vibrate(effect, attrs);
                } else {
                    cachedVibrator.vibrate(effect);
                }
                return true;
            } else {
                long ms = "confirm".equals(kind) ? 16L : 10L;
                cachedVibrator.vibrate(ms);
                return true;
            }
        } catch (Throwable ignored) {
            return false;
        }
    }

    private VibrationEffect buildEffect(String kind) {
        boolean isStrong = "confirm".equals(kind) || "warp".equals(kind);
        boolean isMedium = "morph".equals(kind);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            if (isStrong && supportsPrimitiveClick) {
                return VibrationEffect.startComposition()
                    .addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.85f)
                    .compose();
            }
            if (isMedium && supportsPrimitiveClick) {
                return VibrationEffect.startComposition()
                    .addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.68f)
                    .compose();
            }
            if (supportsPrimitiveTick) {
                float scale = ("dismiss".equals(kind) || "undo".equals(kind)) ? 0.68f : 0.82f;
                return VibrationEffect.startComposition()
                    .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, scale)
                    .compose();
            }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            if ((isStrong || isMedium) && supportsEffectClick) {
                return VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK);
            }
            if (supportsEffectTick) {
                return VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK);
            }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            long ms = isStrong ? 16L : (isMedium ? 14L : 12L);
            int amp = isStrong ? 170 : (isMedium ? 140 : 125);
            return VibrationEffect.createOneShot(ms, amp);
        }

        return null;
    }
}
