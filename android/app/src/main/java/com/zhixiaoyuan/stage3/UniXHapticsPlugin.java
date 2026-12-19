/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/Unix)
 */
package com.zhixiaoyuan.stage3;

import android.content.Context;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.view.HapticFeedbackConstants;
import android.webkit.WebView;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Native hardware linear-motor micro-haptic plugin matching Flutter/FlClash HapticFeedback.selectionClick().
 * Fires ultra-crisp 4ms CLOCK_TICK / SEGMENT_FREQUENT_TICK detents directly on the Android X-axis
 * linear motor without WebView gesture-blocking or 120Hz frame stalls.
 */
@CapacitorPlugin(name = "UniXHaptics")
public class UniXHapticsPlugin extends Plugin {

    @PluginMethod
    public void feedback(PluginCall call) {
        final String kind = call.getString("kind", "tick");
        final WebView webView = getBridge() != null ? getBridge().getWebView() : null;

        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                boolean performed = false;
                if (webView != null) {
                    int constant = resolveHapticConstant(kind);
                    int flags = HapticFeedbackConstants.FLAG_IGNORE_VIEW_SETTING;
                    performed = webView.performHapticFeedback(constant, flags);
                }
                if (!performed) {
                    fallbackVibrate(kind);
                }
            });
        }
        call.resolve();
    }

    private int resolveHapticConstant(String kind) {
        if ("confirm".equals(kind)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                return HapticFeedbackConstants.CONFIRM;
            }
            return HapticFeedbackConstants.CONTEXT_CLICK;
        }
        if ("dismiss".equals(kind) || "undo".equals(kind)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                return HapticFeedbackConstants.REJECT;
            }
            return HapticFeedbackConstants.CLOCK_TICK;
        }
        if ("morph".equals(kind) || "warp".equals(kind)) {
            return HapticFeedbackConstants.CONTEXT_CLICK;
        }
        // Default crisp selection tick (FlClash / iOS UISelectionFeedbackGenerator detent)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            return HapticFeedbackConstants.SEGMENT_FREQUENT_TICK;
        }
        return HapticFeedbackConstants.CLOCK_TICK;
    }

    @SuppressWarnings("deprecation")
    private void fallbackVibrate(String kind) {
        try {
            Context ctx = getContext();
            if (ctx == null) return;
            Vibrator vibrator;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = vm != null ? vm.getDefaultVibrator() : null;
            } else {
                vibrator = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator == null || !vibrator.hasVibrator()) return;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                int effectId = "confirm".equals(kind) || "warp".equals(kind)
                    ? VibrationEffect.EFFECT_CLICK
                    : VibrationEffect.EFFECT_TICK;
                vibrator.vibrate(VibrationEffect.createPredefined(effectId));
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                long ms = "confirm".equals(kind) ? 14L : 8L;
                int amp = "confirm".equals(kind) ? 140 : 85;
                vibrator.vibrate(VibrationEffect.createOneShot(ms, amp));
            } else {
                vibrator.vibrate(8L);
            }
        } catch (Throwable ignored) {
            // Never crash on unsupported hardware
        }
    }
}
