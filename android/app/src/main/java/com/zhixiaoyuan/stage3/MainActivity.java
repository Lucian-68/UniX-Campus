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

        // Ensure Android 15 (targetSdk 35) edge-to-edge status & navigation bars never overlap WebView top bar
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#07090F"));
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
            .setAppearanceLightStatusBars(false);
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

    private void dispatchWidgetRouteIntent(Intent intent) {
        if (intent == null) return;
        String route = intent.getStringExtra(UniXTimetableWidgetProvider.EXTRA_UNIX_ROUTE);
        if (route == null || route.isEmpty() || !route.startsWith("/")) return;
        String safeHash = "#" + route.replace("'", "");
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().postDelayed(() -> {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "window.location.hash='" + safeHash + "';",
                        null
                    );
                }
            }, 350);
        }
    }
}
