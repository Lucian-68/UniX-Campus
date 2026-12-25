/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */
package com.zhixiaoyuan.stage3;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.Settings;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Native Android linear-motor haptic plugin matching Flutter / FlClash tactile feel.
 *
 * Primary path ("crisp" / "light"):
 *   Invokes Activity DecorView.performHapticFeedback() on the main UI thread (identical to Flutter's
 *   PlatformPlugin.vibrateHapticFeedback), routing straight into OEM native X-axis linear-motor
 *   engines (Xiaomi Mi-Haptic, OPPO O-Haptics, vivo, OneUI, Pixel).
 *
 * Guaranteed fallback / "strong" mode:
 *   Drives android.os.Vibrator directly WITHOUT VibrationAttributes.USAGE_TOUCH (matching how
 *   Chromium VibrationManagerImpl reliably triggers the actuator even when OEMs throttle or mute
 *   USAGE_TOUCH / PRIMITIVE_TICK on HyperOS & ColorOS).
 */
@CapacitorPlugin(name = "UniXHaptics")
public class UniXHapticsPlugin extends Plugin {

    private Vibrator cachedVibrator;
    private boolean vibratorResolved = false;
    private long lastHapticPrefCheckMs = 0L;
    private boolean cachedSystemHapticsEnabled = true;

    @Override
    public void load() {
        resolveVibrator();
    }

    @PluginMethod
    public void syncSystemBars(PluginCall call) {
        final boolean isLight = Boolean.TRUE.equals(call.getBoolean("isLight", false));
        final String pageColor = call.getString("pageColor", isLight ? "#F2F4F8" : "#07090F");
        final Activity activity = getActivity();
        if (activity == null) {
            JSObject out = new JSObject();
            out.put("synced", false);
            call.resolve(out);
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                Window window = activity.getWindow();
                if (window != null) {
                    int parsedColor = Color.parseColor(pageColor);
                    View decor = window.getDecorView();
                    decor.setBackgroundColor(parsedColor);
                    window.setStatusBarColor(parsedColor);
                    window.setNavigationBarColor(parsedColor);
                    WindowInsetsControllerCompat ic = WindowCompat.getInsetsController(window, decor);
                    ic.setAppearanceLightStatusBars(isLight);
                    ic.setAppearanceLightNavigationBars(isLight);
                }
            } catch (Throwable ignored) {
                // Ignore malformed color strings
            }
        });
        JSObject out = new JSObject();
        out.put("synced", true);
        call.resolve(out);
    }

    @SuppressWarnings("deprecation")
    private Vibrator resolveVibrator() {
        if (vibratorResolved) return cachedVibrator;
        vibratorResolved = true;
        try {
            Context ctx = getContext();
            if (ctx == null) return null;
            Vibrator vibrator;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = vm != null ? vm.getDefaultVibrator() : null;
            } else {
                vibrator = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator != null && vibrator.hasVibrator()) {
                cachedVibrator = vibrator;
            }
        } catch (Throwable ignored) {
            cachedVibrator = null;
        }
        return cachedVibrator;
    }

    @PluginMethod
    public void feedback(PluginCall call) {
        final String kind = call.getString("kind", "tick");
        final String mode = call.getString("mode", "crisp");

        if ("off".equals(mode)) {
            JSObject ret = new JSObject();
            ret.put("performed", false);
            ret.put("path", "off");
            call.resolve(ret);
            return;
        }

        if ("strong".equals(mode)) {
            boolean ok = fireDirectVibrator(kind, true);
            JSObject ret = new JSObject();
            ret.put("performed", ok);
            ret.put("path", "vibrator-direct");
            call.resolve(ret);
            return;
        }

        final Activity activity = getActivity();
        final boolean systemHapticsEnabled = isSystemHapticFeedbackEnabled();

        if (activity != null && systemHapticsEnabled) {
            activity.runOnUiThread(() -> {
                boolean performed = false;
                try {
                    View decor = activity.getWindow() != null ? activity.getWindow().getDecorView() : null;
                    if (decor != null) {
                        decor.setHapticFeedbackEnabled(true);
                        int constant = resolveDecorHapticConstant(kind, mode);
                        performed = decor.performHapticFeedback(
                            constant,
                            HapticFeedbackConstants.FLAG_IGNORE_VIEW_SETTING
                        );
                    }
                } catch (Throwable ignored) {
                    performed = false;
                }
                if (!performed) {
                    fireDirectVibrator(kind, false);
                }
            });
            JSObject ret = new JSObject();
            ret.put("performed", true);
            ret.put("path", "decor-" + mode);
            call.resolve(ret);
            return;
        }

        // System touch haptics disabled or no Activity window: use direct unblocked Vibrator pulse
        boolean ok = fireDirectVibrator(kind, false);
        JSObject ret = new JSObject();
        ret.put("performed", ok);
        ret.put("path", "vibrator-fallback");
        call.resolve(ret);
    }

    private boolean isSystemHapticFeedbackEnabled() {
        long nowMs = android.os.SystemClock.uptimeMillis();
        if (lastHapticPrefCheckMs > 0L && (nowMs - lastHapticPrefCheckMs) < 30_000L) {
            return cachedSystemHapticsEnabled;
        }
        lastHapticPrefCheckMs = nowMs;
        try {
            Context ctx = getContext();
            if (ctx == null) {
                cachedSystemHapticsEnabled = true;
                return true;
            }
            cachedSystemHapticsEnabled = Settings.System.getInt(
                ctx.getContentResolver(),
                Settings.System.HAPTIC_FEEDBACK_ENABLED,
                1
            ) != 0;
            return cachedSystemHapticsEnabled;
        } catch (Throwable ignored) {
            cachedSystemHapticsEnabled = true;
            return true;
        }
    }

    private int resolveDecorHapticConstant(String kind, String mode) {
        if ("confirm".equals(kind)) {
            return HapticFeedbackConstants.CONTEXT_CLICK;
        }
        if ("morph".equals(kind) || "warp".equals(kind)) {
            return HapticFeedbackConstants.VIRTUAL_KEY;
        }
        // "light" mirrors Flutter HapticFeedback.selectionClick() -> CLOCK_TICK
        if ("light".equals(mode)) {
            return HapticFeedbackConstants.CLOCK_TICK;
        }
        // Default "crisp" uses KEYBOARD_TAP (mapped to crisp X-axis linear motor tick on HyperOS/ColorOS/OneUI/Pixel)
        return HapticFeedbackConstants.KEYBOARD_TAP;
    }

    /**
     * Direct Vibrator pulse without VibrationAttributes.USAGE_TOUCH so OEM ROMs never silently drop
     * app-requested feedback during WebView pointermove or when global touch-vibration is muted.
     */
    @SuppressWarnings("deprecation")
    private boolean fireDirectVibrator(String kind, boolean strongMode) {
        Vibrator vibrator = resolveVibrator();
        if (vibrator == null) return false;
        try {
            boolean isConfirm = "confirm".equals(kind) || "warp".equals(kind);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                int effectId = (isConfirm || strongMode)
                    ? VibrationEffect.EFFECT_CLICK
                    : VibrationEffect.EFFECT_TICK;
                boolean supported = true;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    int[] res = vibrator.areEffectsSupported(effectId);
                    supported = res != null && res.length > 0 && res[0] == Vibrator.VIBRATION_EFFECT_SUPPORT_YES;
                }
                if (supported) {
                    vibrator.vibrate(VibrationEffect.createPredefined(effectId));
                    return true;
                }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                long ms = isConfirm ? 16L : (strongMode ? 14L : 10L);
                int amp = isConfirm ? 200 : (strongMode ? 190 : 145);
                vibrator.vibrate(VibrationEffect.createOneShot(ms, amp));
                return true;
            }
            vibrator.vibrate(isConfirm ? 16L : 10L);
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }
}
