/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */
package com.zhixiaoyuan.stage3;

import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.zhixiaoyuan.stage3.widget.UniXTimetableWidgetProvider;
import com.zhixiaoyuan.stage3.widget.UniXWidgetPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NwpuPortalPlugin.class);
        registerPlugin(BuctPortalPlugin.class);
        registerPlugin(WiseduPortalPlugin.class);
        registerPlugin(UniXHapticsPlugin.class);
        registerPlugin(UniXWidgetPlugin.class);
        super.onCreate(savedInstanceState);

        // Clear stale WebView HTTP/JS asset cache once on APK versionCode upgrade
        // (preserves localStorage and cookies completely).
        try {
            android.content.pm.PackageInfo pkgInfo =
                getPackageManager().getPackageInfo(getPackageName(), 0);
            long currentAssetVer = android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P
                ? pkgInfo.getLongVersionCode()
                : pkgInfo.versionCode;
            android.content.SharedPreferences appMeta =
                getSharedPreferences("unix_app_meta", MODE_PRIVATE);
            long lastAssetVer = appMeta.getLong("last_web_asset_version", -1L);
            if (lastAssetVer != currentAssetVer) {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().clearCache(true);
                }
                appMeta.edit().putLong("last_web_asset_version", currentAssetVer).apply();
            }
        } catch (Exception ignored) {
            // Best-effort cache reset on upgrade
        }

        // Ensure Android 12-15 edge-to-edge status & navigation bars match active theme cleanly
        int initialBg = Color.parseColor("#07090F");
        getWindow().getDecorView().setBackgroundColor(initialBg);
        getWindow().setStatusBarColor(initialBg);
        getWindow().setNavigationBarColor(initialBg);
        androidx.core.view.WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);
        View content = findViewById(android.R.id.content);
        if (content != null) {
            ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
                Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(content);
        }

        dispatchWidgetRouteIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        dispatchWidgetRouteIntent(intent);
    }

    private String pendingWidgetRoute;

    private void dispatchWidgetRouteIntent(Intent intent) {
        if (intent == null) return;
        String route = intent.getStringExtra(UniXTimetableWidgetProvider.EXTRA_UNIX_ROUTE);
        if (route == null || route.isEmpty() || !route.startsWith("/")) return;
        pendingWidgetRoute = route.replace("'", "");
        applyPendingWidgetRoute(350);
        applyPendingWidgetRoute(1100);
    }

    private void applyPendingWidgetRoute(long delayMs) {
        final String target = pendingWidgetRoute;
        if (target == null || target.isEmpty()) return;
        getWindow().getDecorView().postDelayed(() -> {
            if (isFinishing() || isDestroyed() || pendingWidgetRoute == null) return;
            String safeHash = "#" + target;
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(
                    "(function(){if(window.location.hash!=='" + safeHash + "'){window.location.hash='" + safeHash + "';return 'set';}return 'ok';})()",
                    result -> {
                        if (result != null && result.contains("ok")) {
                            pendingWidgetRoute = null;
                        }
                    }
                );
            }
        }, delayMs);
    }
}
