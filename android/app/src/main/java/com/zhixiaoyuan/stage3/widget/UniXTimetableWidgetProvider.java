/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 */
package com.zhixiaoyuan.stage3.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;

import com.zhixiaoyuan.stage3.MainActivity;
import com.zhixiaoyuan.stage3.R;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Native Android Home-Screen Timetable Widget (4x2+ resizable).
 * Evaluates current semester week, active courses, current/next class spotlight,
 * and countdown 100% offline directly from SharedPreferences JSON.
 */
public class UniXTimetableWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_WIDGET_REFRESH = "com.zhixiaoyuan.stage3.ACTION_WIDGET_REFRESH";
    public static final String EXTRA_UNIX_ROUTE = "unix_route";

    private static final String[] WEEKDAY_CN = {"", "周一", "周二", "周三", "周四", "周五", "周六", "周日"};

    private static final class CourseRow {
        final String title;
        final String room;
        final String start;
        final String end;
        final int startMins;
        final int endMins;

        CourseRow(String title, String room, String start, String end, int startMins, int endMins) {
            this.title = title;
            this.room = room;
            this.start = start;
            this.end = end;
            this.startMins = startMins;
            this.endMins = endMins;
        }
    }

    public static void requestImmediateRefresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName component = new ComponentName(context, UniXTimetableWidgetProvider.class);
        int[] ids = manager.getAppWidgetIds(component);
        if (ids != null && ids.length > 0) {
            for (int widgetId : ids) {
                updateAppWidget(context, manager, widgetId);
            }
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int widgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, widgetId);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent != null && ACTION_WIDGET_REFRESH.equals(intent.getAction())) {
            requestImmediateRefresh(context);
        }
    }

    private static int parseClockMinutes(String clock) {
        if (clock == null) return -1;
        String[] parts = clock.trim().split(":");
        if (parts.length != 2) return -1;
        try {
            int h = Integer.parseInt(parts[0]);
            int m = Integer.parseInt(parts[1]);
            if (h < 0 || h > 23 || m < 0 || m > 59) return -1;
            return h * 60 + m;
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private static int computeSemesterWeek(String semesterStart, Calendar now) {
        if (semesterStart == null || semesterStart.trim().isEmpty()) return 1;
        try {
            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            fmt.setLenient(false);
            Date startDate = fmt.parse(semesterStart.trim());
            if (startDate == null) return 1;
            Calendar startCal = Calendar.getInstance();
            startCal.setTime(startDate);
            startCal.set(Calendar.HOUR_OF_DAY, 0);
            startCal.set(Calendar.MINUTE, 0);
            startCal.set(Calendar.SECOND, 0);
            startCal.set(Calendar.MILLISECOND, 0);

            Calendar todayCal = (Calendar) now.clone();
            todayCal.set(Calendar.HOUR_OF_DAY, 0);
            todayCal.set(Calendar.MINUTE, 0);
            todayCal.set(Calendar.SECOND, 0);
            todayCal.set(Calendar.MILLISECOND, 0);

            long diffDays = Math.round((todayCal.getTimeInMillis() - startCal.getTimeInMillis()) / 86_400_000.0d);
            if (diffDays < 0) return 1;
            return (int) (diffDays / 7L) + 1;
        } catch (Exception e) {
            return 1;
        }
    }

    private static boolean containsWeek(JSONArray activeWeeks, int week) {
        if (activeWeeks == null || activeWeeks.length() == 0) return true;
        for (int i = 0; i < activeWeeks.length(); i++) {
            if (activeWeeks.optInt(i, -1) == week) return true;
        }
        return false;
    }

    private static String formatCountdown(int nowMins, CourseRow row) {
        if (nowMins >= row.startMins && nowMins < row.endMins) {
            int left = Math.max(1, row.endMins - nowMins);
            return "进行中 · 剩 " + left + " 分";
        }
        int delta = row.startMins - nowMins;
        if (delta <= 0) return "即将开始";
        if (delta < 60) return delta + " 分钟后";
        int h = delta / 60;
        int m = delta % 60;
        return m == 0 ? (h + " 小时后") : (h + "h " + m + "m 后");
    }

    private static void updateAppWidget(Context context, AppWidgetManager manager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_timetable_4x2);

        // Open UniX directly onto /timeline when tapping the widget body
        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.putExtra(EXTRA_UNIX_ROUTE, "/timeline");
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent launchPi = PendingIntent.getActivity(
            context,
            appWidgetId,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, launchPi);

        // Refresh button recalculates offline immediately
        Intent refreshIntent = new Intent(context, UniXTimetableWidgetProvider.class);
        refreshIntent.setAction(ACTION_WIDGET_REFRESH);
        PendingIntent refreshPi = PendingIntent.getBroadcast(
            context,
            appWidgetId + 1000,
            refreshIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_refresh_btn, refreshPi);

        Calendar now = Calendar.getInstance();
        int calDow = now.get(Calendar.DAY_OF_WEEK); // Sun=1, Mon=2..Sat=7
        int isoWeekday = calDow == Calendar.SUNDAY ? 7 : (calDow - 1);
        int nowMins = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
        String dateText = String.format(
            Locale.CHINA,
            "%d/%d %s",
            now.get(Calendar.MONTH) + 1,
            now.get(Calendar.DAY_OF_MONTH),
            WEEKDAY_CN[isoWeekday]
        );

        SharedPreferences prefs = context.getSharedPreferences(
            UniXWidgetPlugin.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        String raw = prefs.getString(UniXWidgetPlugin.KEY_PAYLOAD_JSON, "");

        String badgeText = "UNIX";
        int currentWeek = 1;
        List<CourseRow> todayCourses = new ArrayList<>();

        if (raw != null && !raw.isEmpty()) {
            try {
                JSONObject root = new JSONObject(raw);
                badgeText = root.optString("shortCode", "UNIX");
                String semesterStart = root.optString("semesterStart", "");
                currentWeek = computeSemesterWeek(semesterStart, now);
                JSONArray arr = root.optJSONArray("courses");
                if (arr != null) {
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject item = arr.optJSONObject(i);
                        if (item == null) continue;
                        if (item.optInt("weekday", -1) != isoWeekday) continue;
                        if (!containsWeek(item.optJSONArray("activeWeeks"), currentWeek)) continue;
                        String start = item.optString("start", "08:30");
                        String end = item.optString("end", "10:10");
                        int sMins = parseClockMinutes(start);
                        int eMins = parseClockMinutes(end);
                        if (sMins < 0) sMins = 8 * 60 + 30;
                        if (eMins < sMins) eMins = sMins + 95;
                        todayCourses.add(new CourseRow(
                            item.optString("title", "未命名课程"),
                            item.optString("room", "待定教室"),
                            start,
                            end,
                            sMins,
                            eMins
                        ));
                    }
                }
            } catch (Exception ignored) {
                // Keep clean empty fallback on malformed JSON
            }
        }

        Collections.sort(todayCourses, Comparator.comparingInt(c -> c.startMins));

        views.setTextViewText(R.id.widget_school_badge, badgeText + " · 第" + currentWeek + "周");
        views.setTextViewText(R.id.widget_date_label, dateText);

        // Filter remaining (current or upcoming) courses
        List<CourseRow> remaining = new ArrayList<>();
        for (CourseRow row : todayCourses) {
            if (row.endMins > nowMins) {
                remaining.add(row);
            }
        }

        if (remaining.isEmpty()) {
            views.setViewVisibility(R.id.widget_spotlight_card, View.GONE);
            views.setViewVisibility(R.id.widget_row_1, View.GONE);
            views.setViewVisibility(R.id.widget_row_2, View.GONE);
            views.setViewVisibility(R.id.widget_empty_state, View.VISIBLE);
            String emptyMsg = todayCourses.isEmpty()
                ? "今日无课 · 享受专注时光"
                : "今日 " + todayCourses.size() + " 节课已全部结束";
            views.setTextViewText(R.id.widget_empty_title, emptyMsg);
            views.setTextViewText(R.id.widget_empty_sub, "轻触打开 UniX 查看完整周课表");
        } else {
            views.setViewVisibility(R.id.widget_empty_state, View.GONE);
            views.setViewVisibility(R.id.widget_spotlight_card, View.VISIBLE);

            CourseRow first = remaining.get(0);
            views.setTextViewText(R.id.widget_spot_title, first.title);
            views.setTextViewText(R.id.widget_spot_meta, first.start + "–" + first.end + " · " + first.room);
            views.setTextViewText(R.id.widget_spot_status, formatCountdown(nowMins, first));

            if (remaining.size() >= 2) {
                CourseRow second = remaining.get(1);
                views.setViewVisibility(R.id.widget_row_1, View.VISIBLE);
                views.setTextViewText(R.id.widget_row_1_time, second.start);
                views.setTextViewText(R.id.widget_row_1_title, second.title);
                views.setTextViewText(R.id.widget_row_1_room, second.room);
            } else {
                views.setViewVisibility(R.id.widget_row_1, View.GONE);
            }

            if (remaining.size() >= 3) {
                CourseRow third = remaining.get(2);
                views.setViewVisibility(R.id.widget_row_2, View.VISIBLE);
                views.setTextViewText(R.id.widget_row_2_time, third.start);
                views.setTextViewText(R.id.widget_row_2_title, third.title);
                views.setTextViewText(R.id.widget_row_2_room, third.room);
            } else {
                views.setViewVisibility(R.id.widget_row_2, View.GONE);
            }
        }

        manager.updateAppWidget(appWidgetId, views);
    }
}
