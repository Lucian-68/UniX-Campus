/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */
package com.zhixiaoyuan.stage3.widget;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "UniXWidget")
public class UniXWidgetPlugin extends Plugin {
    public static final String PREFS_NAME = "unix_timetable_widget";
    public static final String KEY_PAYLOAD_JSON = "timetable_payload_v1";

    @PluginMethod
    public void updateTimetableSnapshot(PluginCall call) {
        String payloadJson = call.getString("payloadJson", "");
        Context context = getContext();
        if (context == null) {
            call.reject("Context unavailable");
            return;
        }
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_PAYLOAD_JSON, payloadJson).apply();
        UniXTimetableWidgetProvider.requestImmediateRefresh(context);

        JSObject out = new JSObject();
        out.put("updated", true);
        call.resolve(out);
    }
}
