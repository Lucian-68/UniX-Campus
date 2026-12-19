/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 * Independent clean-room Capacitor client for official NWPU web portals.
 */
package com.zhixiaoyuan.stage3;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Handler;
import android.os.Looper;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletionService;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorCompletionService;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Native Capacitor Plugin for Northwestern Polytechnical University (NWPU) Aoxiang Portal.
 *
 * Security & privacy invariants:
 * - Every device generates its own random 32-hex deviceId persisted locally (never shared).
 * - Long-lived 30-day idToken and campus network-fee session cookies are encrypted via
 *   Android Keystore AES-256-GCM before persisting; passwords are never stored on disk.
 * - JWT identity claims are strictly checked against the submitted student ID so a mismatched
 *   token is never accepted; WebView cookies are cleared cleanly on account switch.
 */
@CapacitorPlugin(name = "NwpuPortal")
public class NwpuPortalPlugin extends Plugin {
    private static final String PREFS_NAME = "unix_nwpu_portal_secure_v1";
    private static final String KEY_TOKEN = "axxt_id_token_enc";
    private static final String KEY_TOKEN_IV = "axxt_id_token_iv";
    private static final String KEY_USERNAME = "nwpu_student_no";
    private static final String KEY_DEVICE_ID = "nwpu_unique_device_id";
    private static final String KEY_NETFEE_COOKIE = "netfee_cookie_enc";
    private static final String KEY_NETFEE_IV = "netfee_cookie_iv";
    private static final String KEYSTORE_ALIAS = "unix_nwpu_axxt_aes_gcm";

    private static final String AUTH_BASE = "https://token.nwpu.edu.cn";
    private static final String ATTEST_BASE = "https://uis.nwpu.edu.cn/attest";
    private static final String AXXT_BASE = "https://axxt.nwpu.edu.cn";
    private static final String NETFEE_HOME = "https://zizhu.nwpu.edu.cn:8900/home";
    private static final String APP_ID = "com.lantu.MobileCampus.nwpu";
    private static final String CLIENT_ID = "unix-nwpu-aura";
    private static final String BROWSER_UA =
            "Mozilla/5.0 (Linux; Android 13; M2012K11AC) AppleWebKit/537.36 "
                    + "(KHTML, like Gecko) Version/4.0 Chrome/108.0.5359.128 Mobile Safari/537.36";
    private static final int TIMEOUT_MS = 15_000;
    private static final Pattern NETFEE_BALANCE_PATTERN = Pattern.compile(
            "(?:账户总余额|帐户总余额|账户余额|账户金额|可用余额|剩余金额|余额)"
                    + "[\\s:：￥¥元]*(-?\\d+(?:\\.\\d+)?)");

    private final ExecutorService ioExecutor = Executors.newCachedThreadPool();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    /* ---------------------------------------------------------------------- */
    /* 1. Session Status, Login (Password + Official SMS MFA), and Logout     */
    /* ---------------------------------------------------------------------- */

    @PluginMethod
    public void getSessionStatus(PluginCall call) {
        ioExecutor.execute(() -> {
            SharedPreferences prefs = prefs();
            String token = readEncrypted(prefs, KEY_TOKEN, KEY_TOKEN_IV);
            String username = prefs.getString(KEY_USERNAME, "");
            JwtClaims claims = decodeJwtClaims(token);
            boolean validToken = !token.isEmpty() && claims.exp > (System.currentTimeMillis() / 1000L + 60L);
            boolean hasCookie = hasActiveCookie("https://jwxt.nwpu.edu.cn");
            JSObject ret = new JSObject();
            ret.put("connected", validToken || hasCookie);
            ret.put("hasLongToken", validToken);
            ret.put("hasWebCookie", hasCookie);
            ret.put("username", !username.isEmpty() ? username : claims.studentNo);
            ret.put("jwtName", claims.name);
            ret.put("tokenExpiry", claims.exp);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void loginStart(PluginCall call) {
        String username = call.getString("username", "").trim();
        String password = call.getString("password", "");
        if (username.isEmpty() || password.isEmpty()) {
            call.reject("请输入西工大学号与翱翔门户密码");
            return;
        }
        ioExecutor.execute(() -> {
            try {
                // Isolate fresh login from any previous account's WebView cookies & cached token
                clearToken(prefs());
                clearWebViewCookiesBlocking();

                String deviceId = getOrCreateDeviceId(prefs());
                JSONObject detect = requestJson(
                        AUTH_BASE + "/mfa/detect?username=" + enc(username)
                                + "&deviceId=" + enc(deviceId)
                                + "&password=" + enc(password),
                        "POST", null, null, "");
                JSONObject data = detect.optJSONObject("data");
                String state = data == null ? "" : data.optString("state", "");
                if (state.isEmpty()) {
                    call.reject(responseMessage(detect, "学号或密码错误，请核对后重试"));
                    return;
                }
                boolean needMfa = data.optBoolean("need", false);
                if (!needMfa) {
                    String token = completePasswordLogin(username, password, state, deviceId);
                    JwtClaims claims = validateAndSaveToken(prefs(), token, username);
                    JSObject ret = new JSObject();
                    ret.put("status", "authenticated");
                    ret.put("username", username);
                    ret.put("jwtName", claims.name);
                    ret.put("tokenExpiry", claims.exp);
                    call.resolve(ret);
                    return;
                }

                // Official SMS MFA required by NWPU UIS
                JSONObject init = requestJson(
                        AUTH_BASE + "/mfa/initByType/securephone?state=" + enc(state),
                        "GET", null, null, "");
                JSONObject initData = init.optJSONObject("data");
                String gid = initData == null ? "" : initData.optString("gid", "");
                if (gid.isEmpty()) {
                    call.reject(responseMessage(init, "无法初始化翱翔短信验证，请改用官方网页登录"));
                    return;
                }
                requestJson(
                        ATTEST_BASE + "/api/guard/securephone/send",
                        "POST",
                        "application/json; charset=utf-8",
                        new JSONObject().put("gid", gid).toString(),
                        "");
                JSObject ret = new JSObject();
                ret.put("status", "mfa_required");
                ret.put("state", state);
                ret.put("gid", gid);
                ret.put("securePhone", initData.optString("securePhone", ""));
                call.resolve(ret);
            } catch (Exception err) {
                call.reject(cleanError(err));
            }
        });
    }

    @PluginMethod
    public void loginVerifySms(PluginCall call) {
        String username = call.getString("username", "").trim();
        String password = call.getString("password", "");
        String state = call.getString("state", "").trim();
        String gid = call.getString("gid", "").trim();
        String code = call.getString("code", "").trim();
        if (username.isEmpty() || password.isEmpty() || state.isEmpty() || gid.isEmpty() || code.isEmpty()) {
            call.reject("短信验证参数不完整，请重新获取验证码");
            return;
        }
        ioExecutor.execute(() -> {
            try {
                JSONObject valid = requestJson(
                        ATTEST_BASE + "/api/guard/securephone/valid",
                        "POST",
                        "application/json; charset=utf-8",
                        new JSONObject().put("code", code).put("gid", gid).toString(),
                        "");
                JSONObject validData = valid.optJSONObject("data");
                if (validData == null || !"ok".equalsIgnoreCase(validData.optString("result", ""))) {
                    call.reject(responseMessage(valid, "短信验证码错误或已过期"));
                    return;
                }
                String deviceId = getOrCreateDeviceId(prefs());
                String token = completePasswordLogin(username, password, state, deviceId);
                clearWebViewCookiesBlocking();
                JwtClaims claims = validateAndSaveToken(prefs(), token, username);
                JSObject ret = new JSObject();
                ret.put("status", "authenticated");
                ret.put("username", username);
                ret.put("jwtName", claims.name);
                ret.put("tokenExpiry", claims.exp);
                call.resolve(ret);
            } catch (Exception err) {
                call.reject(cleanError(err));
            }
        });
    }

    @PluginMethod
    public void logout(PluginCall call) {
        ioExecutor.execute(() -> {
            SharedPreferences p = prefs();
            clearToken(p);
            p.edit().remove(KEY_NETFEE_COOKIE).remove(KEY_NETFEE_IV).apply();
            clearWebViewCookiesBlocking();
            JSObject ret = new JSObject();
            ret.put("cleared", true);
            call.resolve(ret);
        });
    }

    /* ---------------------------------------------------------------------- */
    /* 2. Direct JSON Schedule Sync via axxt.nwpu.edu.cn                      */
    /* ---------------------------------------------------------------------- */

    @PluginMethod
    public void syncSchedule(PluginCall call) {
        ioExecutor.execute(() -> {
            SharedPreferences prefs = prefs();
            String token = readEncrypted(prefs, KEY_TOKEN, KEY_TOKEN_IV);
            if (token.isEmpty()) {
                call.reject("NEEDS_LOGIN:尚未建立翱翔长期令牌，将自动尝试教务网页通道");
                return;
            }
            try {
                JSONObject semRes = requestJson(
                        AXXT_BASE + "/third-api/v1/learn-space/semester/list",
                        "GET", null, null, token);
                if (!semRes.optBoolean("success", false)) {
                    if (isAuthFailure(semRes)) clearToken(prefs);
                    call.reject("NEEDS_LOGIN:" + responseMessage(semRes, "翱翔长期会话已失效，请重新登录"));
                    return;
                }
                JSONObject data = semRes.optJSONObject("data");
                String semesterName = data == null ? "" : data.optString("current_semester", "");
                if (semesterName.isEmpty()) {
                    call.reject("未获取到当前学期名称");
                    return;
                }

                List<Integer> weeks = new ArrayList<>();
                String startDate = "";
                String endDate = "";
                try {
                    JSONObject weekRes = requestJson(
                            AXXT_BASE + "/third-api/v1/learn-space/semester/week/list?semester=" + enc(semesterName),
                            "GET", null, null, token);
                    JSONObject wData = weekRes.optJSONObject("data");
                    JSONArray wList = wData == null ? null : wData.optJSONArray("week_list");
                    Set<Integer> uniq = new LinkedHashSet<>();
                    if (wList != null) {
                        for (int i = 0; i < wList.length(); i++) {
                            Object raw = wList.opt(i);
                            if (raw instanceof JSONObject) {
                                JSONObject item = (JSONObject) raw;
                                int w = item.optInt("week", 0);
                                if (w > 0) uniq.add(w);
                                String st = firstNonEmpty(
                                        item.optString("start_time"),
                                        item.optString("startTime"),
                                        item.optString("start_date"));
                                String ed = firstNonEmpty(
                                        item.optString("end_time"),
                                        item.optString("endTime"),
                                        item.optString("end_date"));
                                if (st.length() >= 10) {
                                    String d = st.substring(0, 10);
                                    if (startDate.isEmpty() || d.compareTo(startDate) < 0) startDate = d;
                                }
                                if (ed.length() >= 10) {
                                    String d = ed.substring(0, 10);
                                    if (endDate.isEmpty() || d.compareTo(endDate) > 0) endDate = d;
                                }
                            } else {
                                try {
                                    int w = Integer.parseInt(String.valueOf(raw));
                                    if (w > 0) uniq.add(w);
                                } catch (Exception ignored) {}
                            }
                        }
                    }
                    weeks.addAll(uniq);
                    Collections.sort(weeks);
                } catch (Exception ignored) {}

                if (weeks.isEmpty()) {
                    for (int w = 1; w <= 18; w++) weeks.add(w);
                }

                int workers = Math.min(4, Math.max(1, weeks.size()));
                ExecutorService pool = Executors.newFixedThreadPool(workers);
                CompletionService<JSONObject> completion = new ExecutorCompletionService<>(pool);
                List<Future<JSONObject>> futures = new ArrayList<>();
                JSONArray allItems = new JSONArray();
                try {
                    for (final int wk : weeks) {
                        futures.add(completion.submit(() -> {
                            JSONObject res = requestJson(
                                    AXXT_BASE + "/third-api/v1/learn-space/my/course-schedule?semester="
                                            + enc(semesterName) + "&week=" + wk,
                                    "GET", null, null, token);
                            JSONObject wrapper = new JSONObject();
                            wrapper.put("week", wk);
                            wrapper.put("response", res);
                            return wrapper;
                        }));
                    }
                    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(32);
                    for (int i = 0; i < weeks.size(); i++) {
                        long rem = deadline - System.nanoTime();
                        if (rem <= 0) break;
                        Future<JSONObject> fut = completion.poll(rem, TimeUnit.NANOSECONDS);
                        if (fut == null) break;
                        JSONObject wObj = fut.get();
                        int wk = wObj.optInt("week", 1);
                        JSONObject res = wObj.optJSONObject("response");
                        if (res != null && res.optBoolean("success", false)) {
                            JSONArray arr = res.optJSONArray("data");
                            if (arr != null) {
                                for (int j = 0; j < arr.length(); j++) {
                                    JSONObject item = arr.optJSONObject(j);
                                    if (item != null) {
                                        item.put("_week", wk);
                                        allItems.put(item);
                                    }
                                }
                            }
                        }
                    }
                } finally {
                    for (Future<JSONObject> f : futures) {
                        if (!f.isDone()) f.cancel(true);
                    }
                    pool.shutdownNow();
                }

                JSObject ret = new JSObject();
                ret.put("semesterName", semesterName);
                ret.put("semesterStart", startDate);
                ret.put("semesterEnd", endDate);
                ret.put("weeklyItems", new JSArray(allItems.toString()));
                call.resolve(ret);
            } catch (Exception err) {
                call.reject(cleanError(err));
            }
        });
    }

    /* ---------------------------------------------------------------------- */
    /* 3. Authenticated Hidden WebView Collectors (JWXT / Electricity / Bus)  */
    /* ---------------------------------------------------------------------- */

    @PluginMethod
    public void syncJwxtBundle(PluginCall call) {
        boolean preferWebCookie = Boolean.TRUE.equals(call.getBoolean("preferWebCookie", false));
        String token = preferWebCookie ? "" : readEncrypted(prefs(), KEY_TOKEN, KEY_TOKEN_IV);
        // When user logged in via official browser WebView (Channel 2), hit jwxt directly with active SSO cookies
        String serviceUrl = "https://jwxt.nwpu.edu.cn/student/home";
        String targetUrl = token.isEmpty()
                ? serviceUrl
                : authenticatedServiceUrl(token, serviceUrl);
        String collectorJs = buildJwxtCollectorScript(token);
        runHiddenCollector(call, targetUrl, "jwxt.nwpu.edu.cn", collectorJs, 30_000L);
    }

    @PluginMethod
    public void syncElectricity(PluginCall call) {
        LocalTime now = LocalTime.now();
        if (now.getHour() == 0) {
            call.reject("SETTLEMENT_WINDOW:一卡通电费系统每日 00:00–01:00 结算期间暂停查询，请 01:00 后重试");
            return;
        }
        boolean preferWebCookie = Boolean.TRUE.equals(call.getBoolean("preferWebCookie", false));
        String token = preferWebCookie ? "" : readEncrypted(prefs(), KEY_TOKEN, KEY_TOKEN_IV);
        String baseUrl = "https://yktapp.nwpu.edu.cn/berserker-auth/cas/login/supwisdom"
                + "?targetUrl=https%3A%2F%2Fyktapp.nwpu.edu.cn%2Fplat";
        String targetUrl = token.isEmpty()
                ? baseUrl
                : authenticatedServiceUrl(token, baseUrl);
        String collectorJs = buildElectricityCollectorScript();
        runHiddenCollector(call, targetUrl, "yktapp.nwpu.edu.cn", collectorJs, 24_000L);
    }

    @PluginMethod
    public void syncBus(PluginCall call) {
        boolean preferWebCookie = Boolean.TRUE.equals(call.getBoolean("preferWebCookie", false));
        String token = preferWebCookie ? "" : readEncrypted(prefs(), KEY_TOKEN, KEY_TOKEN_IV);
        String studentNo = call.getString("studentNo", "").trim();
        if (studentNo.isEmpty()) studentNo = prefs().getString(KEY_USERNAME, "");
        String serviceUrl = "https://hq-bus.nwpu.edu.cn/h5/";
        String targetUrl = token.isEmpty()
                ? serviceUrl
                : authenticatedServiceUrl(token, serviceUrl);
        String collectorJs = buildBusCollectorScript(token, studentNo);
        runHiddenCollector(call, targetUrl, "hq-bus.nwpu.edu.cn", collectorJs, 24_000L);
    }

    /* ---------------------------------------------------------------------- */
    /* 4. Campus Network Fee Sync (zizhu.nwpu.edu.cn:8900/home)               */
    /* ---------------------------------------------------------------------- */

    @PluginMethod
    public void syncNetworkFee(PluginCall call) {
        ioExecutor.execute(() -> {
            SharedPreferences p = prefs();
            restoreNetFeeCookie(p, false);
            NetFeeResult res = fetchNetFeeCurrentSession();
            if (res.loginRequired && restoreNetFeeCookie(p, true)) {
                res = fetchNetFeeCurrentSession();
            }
            if (res.balance != null) {
                saveNetFeeCookie(p);
                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("balance", res.balance);
                ret.put("loginRequired", false);
                call.resolve(ret);
                return;
            }
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("loginRequired", res.loginRequired);
            ret.put("message", res.loginRequired
                    ? "校园网自助平台需独立登录一次（含图形验证码），请点击登录校园网查询余额"
                    : "暂时无法读取校园网余额，请确认已连接校园网后重试");
            call.resolve(ret);
        });
    }

    /* ---------------------------------------------------------------------- */
    /* 5. Interactive Official Aoxiang Portal WebView (QR / CAPTCHA / Browse) */
    /* ---------------------------------------------------------------------- */

    @SuppressLint("SetJavaScriptEnabled")
    @PluginMethod
    public void openPortalWebView(PluginCall call) {
        final String requestedUrl = call.getString("url", "https://ecampus.nwpu.edu.cn/main.html#/Index");
        final String title = call.getString("title", "西北工业大学 · 翱翔门户");
        final boolean clearBeforeOpen = Boolean.TRUE.equals(call.getBoolean("clearBeforeOpen", false));

        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Activity unavailable");
            return;
        }

        mainHandler.post(() -> {
            if (clearBeforeOpen) {
                clearToken(prefs());
                try {
                    CookieManager cm = CookieManager.getInstance();
                    cm.removeAllCookies(null);
                    cm.flush();
                } catch (Exception ignored) {}
            }

            final AtomicReference<String> lastUrlRef = new AtomicReference<>(requestedUrl);
            final AtomicBoolean resolved = new AtomicBoolean(false);

            Dialog dialog = new Dialog(activity, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
            dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

            LinearLayout root = new LinearLayout(activity);
            root.setOrientation(LinearLayout.VERTICAL);
            root.setBackgroundColor(Color.parseColor("#07090F"));

            LinearLayout toolbar = new LinearLayout(activity);
            toolbar.setOrientation(LinearLayout.HORIZONTAL);
            toolbar.setGravity(Gravity.CENTER_VERTICAL);
            toolbar.setBackgroundColor(Color.parseColor("#0E1320"));
            int padH = dp(activity, 14);
            int padV = dp(activity, 12);
            toolbar.setPadding(padH, padV, padH, padV);

            TextView titleView = new TextView(activity);
            titleView.setText(title);
            titleView.setTextColor(Color.parseColor("#F8FAFC"));
            titleView.setTextSize(14f);
            titleView.setTypeface(Typeface.DEFAULT_BOLD);
            LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                    0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            toolbar.addView(titleView, titleLp);

            Button doneBtn = new Button(activity);
            doneBtn.setText("完成并返回同步");
            doneBtn.setTextColor(Color.parseColor("#07090F"));
            doneBtn.setTextSize(12f);
            doneBtn.setAllCaps(false);
            doneBtn.setBackgroundColor(Color.parseColor("#06B6D4"));
            doneBtn.setPadding(dp(activity, 12), dp(activity, 6), dp(activity, 12), dp(activity, 6));
            toolbar.addView(doneBtn);

            WebView webView = new WebView(activity);
            configureWebView(webView);
            webView.setWebChromeClient(new WebChromeClient());
            webView.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    if (request != null && request.getUrl() != null) {
                        String url = request.getUrl().toString();
                        if (url.startsWith("http://") || url.startsWith("https://")) {
                            lastUrlRef.set(url);
                            return false;
                        }
                    }
                    return true;
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    if (url != null) {
                        lastUrlRef.set(url);
                        if (url.startsWith("https://zizhu.nwpu.edu.cn:8900/home")) {
                            saveNetFeeCookie(prefs());
                        }
                    }
                    try {
                        CookieManager.getInstance().flush();
                    } catch (Exception ignored) {}
                }
            });

            root.addView(toolbar, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            root.addView(webView, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

            dialog.setContentView(root);
            Runnable finishDialog = () -> {
                try {
                    CookieManager.getInstance().flush();
                } catch (Exception ignored) {}
                if (requestedUrl.contains("zizhu.nwpu.edu.cn:8900")) {
                    saveNetFeeCookie(prefs());
                }
                try {
                    webView.stopLoading();
                    webView.destroy();
                } catch (Exception ignored) {}
                if (resolved.compareAndSet(false, true)) {
                    JSObject ret = new JSObject();
                    ret.put("closed", true);
                    ret.put("lastUrl", lastUrlRef.get());
                    call.resolve(ret);
                }
            };

            doneBtn.setOnClickListener(v -> dialog.dismiss());
            dialog.setOnDismissListener(d -> finishDialog.run());

            webView.loadUrl(requestedUrl);
            dialog.show();
        });
    }

    /* ---------------------------------------------------------------------- */
    /* Hidden Collector Harness                                               */
    /* ---------------------------------------------------------------------- */

    @SuppressLint("SetJavaScriptEnabled")
    private void runHiddenCollector(
            PluginCall call,
            String startUrl,
            String expectedHost,
            String script,
            long timeoutMs) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Activity unavailable");
            return;
        }

        mainHandler.post(() -> {
            final AtomicBoolean settled = new AtomicBoolean(false);
            final AtomicBoolean uisDetected = new AtomicBoolean(false);
            final ViewGroup decor = (ViewGroup) activity.getWindow().getDecorView();
            final WebView webView = new WebView(activity);
            configureWebView(webView);
            webView.setAlpha(0f);
            webView.setVisibility(View.INVISIBLE);

            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(1, 1);
            decor.addView(webView, lp);

            final Runnable[] pollHolder = new Runnable[1];
            final Runnable cleanup = () -> {
                if (pollHolder[0] != null) mainHandler.removeCallbacks(pollHolder[0]);
                try {
                    webView.stopLoading();
                    decor.removeView(webView);
                    webView.destroy();
                } catch (Exception ignored) {}
            };

            final Runnable timeoutRunnable = () -> {
                if (settled.compareAndSet(false, true)) {
                    cleanup.run();
                    if (uisDetected.get()) {
                        JSObject ret = new JSObject();
                        ret.put("needsInteractiveLogin", true);
                        ret.put("message", "校方统一认证需要人工验证，请点击「打开官方翱翔门户网页登录」完成后再同步");
                        call.resolve(ret);
                    } else {
                        call.reject("同步超时，请确认校园网或网络连接正常后重试");
                    }
                }
            };
            mainHandler.postDelayed(timeoutRunnable, timeoutMs);

            webView.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    if (settled.get() || url == null) return;
                    try {
                        String host = URI.create(url).getHost();
                        if (host != null && host.equalsIgnoreCase("uis.nwpu.edu.cn")) {
                            uisDetected.set(true);
                        }
                    } catch (Exception ignored) {}
                }
            });

            pollHolder[0] = new Runnable() {
                @Override
                public void run() {
                    if (settled.get()) return;
                    String currentUrl = webView.getUrl();
                    String host = "";
                    try {
                        if (currentUrl != null) {
                            String parsedHost = URI.create(currentUrl).getHost();
                            host = parsedHost == null ? "" : parsedHost;
                        }
                    } catch (Exception ignored) {}

                    if (host.equalsIgnoreCase(expectedHost)) {
                        webView.evaluateJavascript(script, raw -> {
                            if (settled.get()) return;
                            try {
                                String unwrapped = unwrapEvaluateJsString(raw);
                                if (unwrapped != null && unwrapped.startsWith("{")) {
                                    JSONObject res = new JSONObject(unwrapped);
                                    String phase = res.optString("phase", "");
                                    if ("done".equals(phase)) {
                                        if (settled.compareAndSet(false, true)) {
                                            mainHandler.removeCallbacks(timeoutRunnable);
                                            cleanup.run();
                                            call.resolve(JSObject.fromJSONObject(res));
                                        }
                                        return;
                                    }
                                    if ("locked".equals(phase)) {
                                        if (settled.compareAndSet(false, true)) {
                                            mainHandler.removeCallbacks(timeoutRunnable);
                                            cleanup.run();
                                            call.reject("账号已被统一认证暂时锁定，请先前往翱翔门户解锁");
                                        }
                                        return;
                                    }
                                    if ("error".equals(phase)) {
                                        if (settled.compareAndSet(false, true)) {
                                            mainHandler.removeCallbacks(timeoutRunnable);
                                            cleanup.run();
                                            call.reject(res.optString("message", "教务数据采集失败"));
                                        }
                                        return;
                                    }
                                }
                            } catch (Exception ignored) {}
                            if (!settled.get()) {
                                mainHandler.postDelayed(this, 650L);
                            }
                        });
                    } else {
                        mainHandler.postDelayed(this, 650L);
                    }
                }
            };

            webView.loadUrl(startUrl);
            mainHandler.postDelayed(pollHolder[0], 1100L);
        });
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView(WebView webView) {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setUserAgentString(BROWSER_UA);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(webView, true);
    }

    /* ---------------------------------------------------------------------- */
    /* In-Origin JS Collectors (Multi-Source Student Profile & Real Dorm)     */
    /* ---------------------------------------------------------------------- */

    private String buildJwxtCollectorScript(String token) {
        String safeToken = JSONObject.quote(token == null ? "" : token);
        return "(function(){"
                + "var key='__unixNwpuJwxt';"
                + "if(window[key]&&window[key].phase!=='waiting'){return JSON.stringify(window[key]);}"
                + "if(window[key]&&window[key].phase==='waiting'){return JSON.stringify({phase:'waiting'});}"
                + "var TOKEN=" + safeToken + ";"
                + "window[key]={phase:'waiting'};"
                + "var req=function(u,json){"
                + "  var h=json?{Accept:'application/json'}:{};"
                + "  if(TOKEN)h['x-cas-token']=TOKEN;"
                + "  return fetch(u,{credentials:'include',cache:'no-store',headers:h}).then(function(r){"
                + "    if(!r.ok)throw new Error('HTTP '+r.status+' '+u);"
                + "    return json?r.json():r.text();"
                + "  });"
                + "};"
                + "var extractSem=function(html){"
                + "  var m=String(html||'').match(/(?:var|const|let)\\s+semesters\\s*=\\s*JSON\\.parse\\(\\s*'([\\s\\S]*?)'\\s*\\)/);"
                + "  if(!m)return [];"
                + "  return JSON.parse(JSON.parse('\"'+m[1].replace(/\\\\'/g,\"'\")+'\"'));"
                + "};"
                + "var extractSid=function(html){"
                + "  var s=String(html||'');"
                + "  var h=s.match(/id=[\"']studentId[\"'][^>]*value=[\"']([^\"']+)[\"']/i)||s.match(/value=[\"']([^\"']+)[\"'][^>]*id=[\"']studentId[\"']/i);"
                + "  if(h&&h[1])return h[1];"
                + "  var v=s.match(/(?:var|const|let)\\s+studentId\\s*=\\s*[\"']?([^;\"'\\s]+)[\"']?\\s*;/);"
                + "  return v&&v[1]?v[1]:'';"
                + "};"
                + "var extractStudentInfoKv=function(html){"
                + "  var out={};"
                + "  try{"
                + "    var doc=new DOMParser().parseFromString(String(html||''),'text/html');"
                + "    var cells=doc.querySelectorAll('th,td,dt,dd,label,span');"
                + "    for(var i=0;i<cells.length-1;i++){"
                + "      var k=String(cells[i].textContent||'').replace(/[：:\\s]+/g,'').trim();"
                + "      if(/^(姓名|学号|院系|学院|所在院系|专业|班级|行政班|校区|年级)$/.test(k)){"
                + "        var v=String(cells[i+1].textContent||'').replace(/\\s+/g,' ').trim();"
                + "        if(v&&v.length<48&&!out[k])out[k]=v;"
                + "      }"
                + "    }"
                + "  }catch(e){}"
                + "  return out;"
                + "};"
                + "(async function(){"
                + "  try{"
                + "    var accountInfo=null;try{accountInfo=await req('/student/home/get-account-login-info',true);}catch(e){}"
                + "    var stdInfo=null;try{stdInfo=await req('/student/for-std/student-portrait/getStdInfo',true);}catch(e){}"
                + "    var sheetHtml=await req('/student/for-std/grade/sheet/',false);"
                + "    var sid=extractSid(sheetHtml)||(stdInfo&&stdInfo.student&&String(stdInfo.student.id||''))||'';"
                + "    if(!sid)throw new Error('未获取到教务学生 ID');"
                + "    var studentInfoKv={};"
                + "    try{"
                + "      var siHtml=await req('/student/for-std/student-info/info/'+encodeURIComponent(sid),false);"
                + "      studentInfoKv=extractStudentInfoKv(siHtml);"
                + "    }catch(e){}"
                + "    var semesters=extractSem(sheetHtml);"
                + "    var gradeResponses=[];"
                + "    for(var i=0;i<semesters.length;i+=4){"
                + "      var batch=semesters.slice(i,i+4).filter(function(x){return x&&x.id;});"
                + "      var arr=await Promise.all(batch.map(function(sem){"
                + "        return req('/student/for-std/grade/sheet/info/'+encodeURIComponent(sid)+'?semester='+encodeURIComponent(sem.id),true).catch(function(){return null;});"
                + "      }));"
                + "      arr.forEach(function(x){if(x)gradeResponses.push(x);});"
                + "    }"
                + "    var gpaResponse=null;try{gpaResponse=await req('/student/for-std/student-portrait/getMyGpa?studentAssoc='+encodeURIComponent(sid),true);}catch(e){}"
                + "    var rankResponse=null;try{rankResponse=await req('/student/for-std/student-portrait/getMyGradesByProgram?studentAssoc='+encodeURIComponent(sid),true);}catch(e){}"
                + "    var examRows=[];"
                + "    try{"
                + "      var examHtml=await req('/student/for-std/exam-arrange/info/'+encodeURIComponent(sid),false);"
                + "      var doc=new DOMParser().parseFromString(examHtml,'text/html');"
                + "      doc.querySelectorAll('#exams tbody tr').forEach(function(tr){"
                + "        var te=tr.querySelector('.time');if(!te)return;"
                + "        var tm=String(te.textContent||'').trim().match(/(\\d{4}-\\d{2}-\\d{2})\\s+(\\d{1,2}:\\d{2})\\s*~\\s*(\\d{1,2}:\\d{2})/);"
                + "        if(!tm)return;"
                + "        var parts=[];"
                + "        if(te.parentElement){te.parentElement.querySelectorAll('div:not(.time) span').forEach(function(sp){var t=String(sp.textContent||'').trim();if(t)parts.push(t);});}"
                + "        var nc=tr.querySelector('td:nth-child(2)');"
                + "        var nm=nc&&nc.querySelector('span')?String(nc.querySelector('span').textContent||'').trim():'';"
                + "        var tp=nc&&nc.querySelector('.tag-span')?String(nc.querySelector('.tag-span').textContent||'').trim():'';"
                + "        if(nm)examRows.push({name:nm,type:tp,date:tm[1],startTime:tm[2],endTime:tm[3],location:parts.join(' '),finished:tr.classList.contains('finished')});"
                + "      });"
                + "    }catch(e){}"
                + "    var scheduleSemester=null,schedulePrintData=null;"
                + "    try{"
                + "      var ctHtml=await req('/student/for-std/course-table',false);"
                + "      var ctSems=extractSem(ctHtml).filter(function(s){return s&&/^\\d{4}-\\d{2}-\\d{2}$/.test(String(s.startDate||''));});"
                + "      ctSems.sort(function(a,b){return String(a.startDate).localeCompare(String(b.startDate));});"
                + "      var today=new Date().toISOString().slice(0,10);"
                + "      var chosen=ctSems.find(function(s){return s.startDate<=today&&(!s.endDate||today<=s.endDate);})||ctSems.find(function(s){return s.startDate>today;})||ctSems[ctSems.length-1];"
                + "      if(chosen){"
                + "        scheduleSemester=chosen;"
                + "        try{scheduleSemester=await req('/student/ws/semester/get/'+encodeURIComponent(chosen.id),true);}catch(e){}"
                + "        schedulePrintData=await req('/student/for-std/course-table/semester/'+encodeURIComponent(chosen.id)+'/print-data/'+encodeURIComponent(sid),true);"
                + "      }"
                + "    }catch(e){}"
                + "    window[key]={phase:'done',studentId:sid,accountInfo:accountInfo,stdInfo:stdInfo,studentInfoKv:studentInfoKv,gradeResponses:gradeResponses,gpaResponse:gpaResponse,rankResponse:rankResponse,examRows:examRows,scheduleSemester:scheduleSemester,schedulePrintData:schedulePrintData};"
                + "  }catch(err){window[key]={phase:'error',message:String(err&&err.message||err||'教务采集失败')};}"
                + "})();"
                + "return JSON.stringify({phase:'waiting'});"
                + "})();";
    }

    private String buildElectricityCollectorScript() {
        return "(function(){"
                + "var p=location.pathname||'';"
                + "if(p.indexOf('/plat')===0){"
                + "  var tk=new URL(location.href).searchParams.get('synjones-auth')||sessionStorage.getItem('access_token')||'';"
                + "  if(tk&&!window.__unixElecNav){"
                + "    window.__unixElecNav=true;"
                + "    location.replace(location.origin+'/jfdt/charge/feeitem/toAppitem?feeitemid=182&synjones-auth='+encodeURIComponent(tk)+'&appId=36&loginFrom=h5&type=app');"
                + "  }"
                + "  return JSON.stringify({phase:'waiting'});"
                + "}"
                + "if(p.indexOf('/jfdt/')!==0)return JSON.stringify({phase:'waiting'});"
                + "var app=document.querySelector('#app');var root=app&&app.__vue__;"
                + "if(!root)return JSON.stringify({phase:'waiting'});"
                + "var q=[root],seen=new Set();"
                + "while(q.length&&seen.size<140){"
                + "  var c=q.shift();if(!c||seen.has(c))continue;seen.add(c);"
                + "  var d=c.$data||{};"
                + "  var ae=c.aboutEleric||d.aboutEleric||null;"
                + "  var list=[ae&&ae.electricInfo,c.electricInfo,d.electricInfo];"
                + "  for(var i=0;i<list.length;i++){"
                + "    var sd=list[i];"
                + "    if(sd&&typeof sd==='object'&&(Object.prototype.hasOwnProperty.call(sd,'当前剩余电量')||Object.prototype.hasOwnProperty.call(sd,'剩余电量'))){"
                + "      var meta={};"
                + "      var pick=function(obj){"
                + "        if(!obj||typeof obj!=='object')return;"
                + "        Object.keys(obj).forEach(function(k){"
                + "          var v=obj[k];"
                + "          if(typeof v==='string'||typeof v==='number'){"
                + "            if(/room|build|area|campus|dorm|addr|title|name|校区|楼|栋|座|房|室|舍|苑/i.test(k)){"
                + "              meta[k]=String(v);"
                + "            }"
                + "          }"
                + "        });"
                + "      };"
                + "      pick(ae);pick(d);pick(c);"
                + "      var bodyText='';try{bodyText=String(document.body?document.body.innerText:'').slice(0,1800);}catch(e){}"
                + "      return JSON.stringify({phase:'done',showData:sd,meta:meta,pageText:bodyText});"
                + "    }"
                + "  }"
                + "  (c.$children||[]).forEach(function(ch){q.push(ch);});"
                + "}"
                + "return JSON.stringify({phase:'waiting'});"
                + "})();";
    }

    private String buildBusCollectorScript(String token, String studentNo) {
        String safeToken = JSONObject.quote(token == null ? "" : token);
        String safeNo = JSONObject.quote(studentNo == null ? "" : studentNo);
        return "(function(){"
                + "var key='__unixNwpuBus';"
                + "if(window[key]&&window[key].phase!=='waiting'){return JSON.stringify(window[key]);}"
                + "if(window[key]&&window[key].phase==='waiting'){return JSON.stringify({phase:'waiting'});}"
                + "if(!document.querySelector('#app'))return JSON.stringify({phase:'waiting'});"
                + "window[key]={phase:'waiting'};"
                + "var TOKEN=" + safeToken + ",FALLBACK_NO=" + safeNo + ";"
                + "var no='';try{no=String(localStorage.getItem('NO')||'').trim();}catch(e){}"
                + "if(!no)no=FALLBACK_NO;if(no){try{localStorage.setItem('NO',no);}catch(e){}}"
                + "var post=function(u,obj){"
                + "  var body=Object.keys(obj).map(function(k){return encodeURIComponent(k)+'='+encodeURIComponent(String(obj[k]==null?'':obj[k]));}).join('&')+'&';"
                + "  var h={'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json, text/plain, */*'};"
                + "  if(TOKEN)h['x-cas-token']=TOKEN;"
                + "  return fetch(u,{method:'POST',credentials:'include',cache:'no-store',headers:h,body:body}).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json();});"
                + "};"
                + "(async function(){"
                + "  try{"
                + "    if(!no)throw new Error('缺少学号参数');"
                + "    var today=new Date(),tom=new Date(today.getTime()+86400000);"
                + "    var fmt=function(d){return d.getFullYear()+'/'+(d.getMonth()+1)+'/'+d.getDate();};"
                + "    var iso=function(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};"
                + "    var ap=await post('/api/GetMyAppointment',{YYRGH:no,YYZT:'',no:no}).catch(function(){return null;});"
                + "    var rt=await post('/api/GetRouteByType',{type:'通勤车',no:no}).catch(function(){return null;});"
                + "    var routes=rt&&rt.data&&Array.isArray(rt.data.filteredBusRoutes)?rt.data.filteredBusRoutes:[];"
                + "    var groups=[];"
                + "    for(var i=0;i<routes.length;i++){"
                + "      var r=routes[i];"
                + "      for(var j=0;j<2;j++){"
                + "        var day=j===0?today:tom;"
                + "        var res=await post('/api/GetReserveInfoList',{rq:fmt(day),xllx:'通勤车',xlId:r.Objid,gh:no,no:no}).catch(function(){return null;});"
                + "        if(res&&Array.isArray(res.data)&&res.data.length){groups.push({date:iso(day),routeId:r.Objid||'',routeName:r.Name||'',items:res.data});}"
                + "      }"
                + "    }"
                + "    window[key]={phase:'done',reservations:ap&&ap.data&&Array.isArray(ap.data.list)?ap.data.list:[],tripGroups:groups};"
                + "  }catch(err){window[key]={phase:'error',message:String(err&&err.message||err||'校车接口异常')};}"
                + "})();"
                + "return JSON.stringify({phase:'waiting'});"
                + "})();";
    }

    /* ---------------------------------------------------------------------- */
    /* Network Fee Session & Balance Helpers (zizhu.nwpu.edu.cn:8900)         */
    /* ---------------------------------------------------------------------- */

    private static final class NetFeeResult {
        final String balance;
        final boolean loginRequired;

        NetFeeResult(String balance, boolean loginRequired) {
            this.balance = balance;
            this.loginRequired = loginRequired;
        }
    }

    private NetFeeResult fetchNetFeeCurrentSession() {
        try {
            CookieManager cm = CookieManager.getInstance();
            URL url = new URL(NETFEE_HOME);
            for (int redirect = 0; redirect < 5; redirect++) {
                if (!"https".equalsIgnoreCase(url.getProtocol())
                        || !"zizhu.nwpu.edu.cn".equalsIgnoreCase(url.getHost())
                        || url.getPort() != 8900) {
                    return new NetFeeResult(null, true);
                }
                String cookie = cm.getCookie(url.toString());
                if (cookie == null || cookie.trim().isEmpty()) {
                    return new NetFeeResult(null, true);
                }
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                try {
                    conn.setConnectTimeout(12_000);
                    conn.setReadTimeout(15_000);
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestProperty("Cookie", cookie);
                    conn.setRequestProperty("User-Agent", BROWSER_UA);
                    conn.setRequestProperty("Accept", "text/html,application/xhtml+xml");
                    int status = conn.getResponseCode();
                    for (Map.Entry<String, List<String>> h : conn.getHeaderFields().entrySet()) {
                        if ("Set-Cookie".equalsIgnoreCase(h.getKey()) && h.getValue() != null) {
                            for (String sc : h.getValue()) cm.setCookie(url.toString(), sc);
                        }
                    }
                    if (status >= 300 && status < 400) {
                        String loc = conn.getHeaderField("Location");
                        if (loc == null) return new NetFeeResult(null, false);
                        url = new URL(url, loc);
                        if (url.getPath().toLowerCase(Locale.ROOT).contains("login")) {
                            return new NetFeeResult(null, true);
                        }
                        continue;
                    }
                    if (status == 401 || status == 403) return new NetFeeResult(null, true);
                    if (status != 200) return new NetFeeResult(null, false);
                    String html = readAll(conn.getInputStream());
                    String text = html
                            .replaceAll("(?is)<!--.*?-->|<script\\b[^>]*>.*?</script>|<style\\b[^>]*>.*?</style>", " ")
                            .replaceAll("<[^>]+>", " ")
                            .replaceAll("(?i)&(?:nbsp|#160|#xa0);", " ")
                            .replace("&yen;", "¥")
                            .replace('\u00a0', ' ');
                    Matcher m = NETFEE_BALANCE_PATTERN.matcher(text);
                    if (m.find()) {
                        return new NetFeeResult(m.group(1), false);
                    }
                    if (Pattern.compile("(?is)<input[^>]+type\\s*=\\s*['\"]?password").matcher(html).find()) {
                        return new NetFeeResult(null, true);
                    }
                    return new NetFeeResult(null, false);
                } finally {
                    conn.disconnect();
                }
            }
        } catch (Exception ignored) {}
        return new NetFeeResult(null, false);
    }

    private void saveNetFeeCookie(SharedPreferences p) {
        try {
            String raw = CookieManager.getInstance().getCookie(NETFEE_HOME);
            String cleaned = filterNetFeeCookie(raw);
            if (!cleaned.isEmpty()) {
                saveEncrypted(p, KEY_NETFEE_COOKIE, KEY_NETFEE_IV, cleaned);
            }
        } catch (Exception ignored) {}
    }

    private boolean restoreNetFeeCookie(SharedPreferences p, boolean replace) {
        try {
            String saved = filterNetFeeCookie(readEncrypted(p, KEY_NETFEE_COOKIE, KEY_NETFEE_IV));
            String current = filterNetFeeCookie(CookieManager.getInstance().getCookie(NETFEE_HOME));
            if (saved.isEmpty() || saved.equals(current) || (!replace && !current.isEmpty())) {
                return false;
            }
            for (String part : saved.split("; ")) {
                CookieManager.getInstance().setCookie(
                        NETFEE_HOME, part + "; Path=/; Secure; HttpOnly; SameSite=Lax");
            }
            CookieManager.getInstance().flush();
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private static String filterNetFeeCookie(String value) {
        if (value == null || value.indexOf('\r') >= 0 || value.indexOf('\n') >= 0) return "";
        Map<String, String> cookies = new LinkedHashMap<>();
        for (String part : value.split(";")) {
            int sep = part.indexOf('=');
            if (sep <= 0) continue;
            String k = part.substring(0, sep).trim();
            String v = part.substring(sep + 1).trim();
            if (("PHPSESSID_8800".equals(k) || "_csrf-8800".equals(k)) && !v.isEmpty()) {
                cookies.put(k, v);
            }
        }
        if (!cookies.containsKey("PHPSESSID_8800")) return "";
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> e : cookies.entrySet()) {
            if (sb.length() > 0) sb.append("; ");
            sb.append(e.getKey()).append('=').append(e.getValue());
        }
        return sb.toString();
    }

    /* ---------------------------------------------------------------------- */
    /* Auth, JWT Verification, Per-Device UUID, Crypto & Helpers              */
    /* ---------------------------------------------------------------------- */

    private static final class JwtClaims {
        final long exp;
        final String studentNo;
        final String name;

        JwtClaims(long exp, String studentNo, String name) {
            this.exp = exp;
            this.studentNo = studentNo;
            this.name = name;
        }
    }

    private String completePasswordLogin(
            String username, String password, String state, String deviceId) throws Exception {
        JSONObject res = requestJson(
                AUTH_BASE + "/password/passwordLogin?username=" + enc(username)
                        + "&password=" + enc(password)
                        + "&appId=" + enc(APP_ID)
                        + "&geo=&deviceId=" + enc(deviceId)
                        + "&osType=android&clientId=" + enc(CLIENT_ID)
                        + "&mfaState=" + enc(state),
                "POST", "application/json", null, "");
        JSONObject data = res.optJSONObject("data");
        String token = data == null ? "" : firstNonEmpty(data.optString("idToken"), data.optString("userToken"));
        if (token.isEmpty()) {
            throw new IllegalStateException(responseMessage(res, "翱翔登录未返回有效令牌"));
        }
        return token;
    }

    private JwtClaims validateAndSaveToken(SharedPreferences p, String token, String expectedUsername) throws Exception {
        JwtClaims claims = decodeJwtClaims(token);
        if (!claims.studentNo.isEmpty()
                && !expectedUsername.isEmpty()
                && !claims.studentNo.equalsIgnoreCase(expectedUsername)) {
            throw new IllegalStateException(
                    "服务端返回的令牌学号（" + claims.studentNo + "）与你输入的学号不一致，已中止登录，请改用官方翱翔门户网页登录");
        }
        saveEncrypted(p, KEY_TOKEN, KEY_TOKEN_IV, token);
        p.edit().putString(KEY_USERNAME, expectedUsername).apply();
        return claims;
    }

    private static JwtClaims decodeJwtClaims(String token) {
        if (token == null || token.isEmpty()) return new JwtClaims(0L, "", "");
        try {
            String[] parts = token.split("\\.");
            if (parts.length < 2) return new JwtClaims(0L, "", "");
            String b64 = parts[1].replace('-', '+').replace('_', '/');
            while ((b64.length() & 3) != 0) b64 += "=";
            JSONObject payload = new JSONObject(new String(
                    Base64.decode(b64, Base64.DEFAULT), StandardCharsets.UTF_8));
            long exp = payload.optLong("exp", 0L);
            JSONObject attr = payload.optJSONObject("ATTR");
            if (attr == null) attr = payload.optJSONObject("attr");
            String sno = firstNonEmpty(
                    payload.optString("sub"),
                    payload.optString("uid"),
                    payload.optString("username"),
                    payload.optString("userId"),
                    attr == null ? "" : firstNonEmpty(attr.optString("uid"), attr.optString("userId")));
            String name = firstNonEmpty(
                    payload.optString("name"),
                    payload.optString("userName"),
                    payload.optString("cn"),
                    attr == null ? "" : firstNonEmpty(attr.optString("userName"), attr.optString("cn")));
            return new JwtClaims(exp, sno, name);
        } catch (Exception ignored) {
            return new JwtClaims(0L, "", "");
        }
    }

    private static synchronized String getOrCreateDeviceId(SharedPreferences p) {
        String existing = p.getString(KEY_DEVICE_ID, "");
        if (existing != null && existing.length() >= 16) return existing;
        String created = UUID.randomUUID().toString().replace("-", "");
        p.edit().putString(KEY_DEVICE_ID, created).apply();
        return created;
    }

    private void clearWebViewCookiesBlocking() {
        CountDownLatch latch = new CountDownLatch(1);
        mainHandler.post(() -> {
            try {
                CookieManager cm = CookieManager.getInstance();
                cm.removeAllCookies(ignored -> {
                    try { cm.flush(); } catch (Exception ignored2) {}
                    latch.countDown();
                });
            } catch (Exception ignored) {
                latch.countDown();
            }
        });
        try {
            latch.await(2, TimeUnit.SECONDS);
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
    }

    private static boolean hasActiveCookie(String url) {
        try {
            String c = CookieManager.getInstance().getCookie(url);
            return c != null && !c.trim().isEmpty();
        } catch (Exception ignored) {
            return false;
        }
    }

    private static String authenticatedServiceUrl(String token, String serviceUrl) {
        if (token == null || token.isEmpty() || serviceUrl == null || serviceUrl.isEmpty()) {
            return serviceUrl;
        }
        try {
            if (serviceUrl.startsWith("https://yktapp.nwpu.edu.cn/berserker-auth/cas/login/")) {
                return serviceUrl.contains("idToken=")
                        ? serviceUrl
                        : serviceUrl + (serviceUrl.contains("?") ? "&" : "?") + "idToken=" + enc(token);
            }
            return "https://uis.nwpu.edu.cn/cas/login?service=" + enc(serviceUrl) + "&idToken=" + enc(token);
        } catch (Exception ignored) {
            return serviceUrl;
        }
    }

    private static JSONObject requestJson(
            String url, String method, String contentType, String body, String token) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setRequestMethod(method);
        conn.setConnectTimeout(TIMEOUT_MS);
        conn.setReadTimeout(TIMEOUT_MS);
        conn.setUseCaches(false);
        conn.setRequestProperty("User-Agent", BROWSER_UA);
        conn.setRequestProperty("Accept", "application/json");
        if (token != null && !token.isEmpty()) conn.setRequestProperty("x-cas-token", token);
        if (contentType != null && !contentType.isEmpty()) conn.setRequestProperty("Content-Type", contentType);
        try {
            if (body != null) {
                conn.setDoOutput(true);
                try (OutputStream out = conn.getOutputStream()) {
                    out.write(body.getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = conn.getResponseCode();
            InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String text = readAll(stream);
            if (status < 200 || status >= 300) {
                throw new IllegalStateException("HTTP " + status + " " + text);
            }
            return new JSONObject(text);
        } finally {
            conn.disconnect();
        }
    }

    private static String readAll(InputStream in) throws Exception {
        if (in == null) return "";
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line);
                if (sb.length() > 2_000_000) break;
            }
        }
        return sb.toString();
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private static SecretKey keyStoreKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (!ks.containsAlias(KEYSTORE_ALIAS)) {
            KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder(
                    KEYSTORE_ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build());
            gen.generateKey();
        }
        return ((KeyStore.SecretKeyEntry) ks.getEntry(KEYSTORE_ALIAS, null)).getSecretKey();
    }

    private static void saveEncrypted(SharedPreferences p, String dataKey, String ivKey, String plain) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, keyStoreKey());
        String iv = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP);
        String enc = Base64.encodeToString(cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
        p.edit().putString(ivKey, iv).putString(dataKey, enc).apply();
    }

    private static String readEncrypted(SharedPreferences p, String dataKey, String ivKey) {
        try {
            String enc = p.getString(dataKey, "");
            String iv = p.getString(ivKey, "");
            if (enc == null || enc.isEmpty() || iv == null || iv.isEmpty()) return "";
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, keyStoreKey(),
                    new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            return new String(cipher.doFinal(Base64.decode(enc, Base64.NO_WRAP)), StandardCharsets.UTF_8);
        } catch (Exception ignored) {
            return "";
        }
    }

    private static void clearToken(SharedPreferences p) {
        p.edit().remove(KEY_TOKEN).remove(KEY_TOKEN_IV).remove(KEY_USERNAME).apply();
    }

    private static boolean isAuthFailure(JSONObject res) {
        if (res == null) return false;
        String code = res.optString("code", "");
        String msg = responseMessage(res, "").toLowerCase(Locale.ROOT);
        return "00101P401".equalsIgnoreCase(code) || "401".equals(code)
                || msg.contains("token过期") || msg.contains("token失效");
    }

    private static String responseMessage(JSONObject res, String fallback) {
        if (res != null) {
            String v = firstNonEmpty(res.optString("message"), res.optString("msg"), res.optString("error"));
            if (!v.isEmpty() && !"null".equalsIgnoreCase(v)) return v;
        }
        return fallback;
    }

    private static String firstNonEmpty(String... values) {
        for (String v : values) {
            if (v != null && !v.trim().isEmpty() && !"null".equalsIgnoreCase(v.trim())) {
                return v.trim();
            }
        }
        return "";
    }

    private static String enc(String v) throws Exception {
        return URLEncoder.encode(v == null ? "" : v, "UTF-8");
    }

    private static String cleanError(Exception err) {
        String msg = err == null ? "" : err.getMessage();
        return msg == null || msg.trim().isEmpty() ? "连接翱翔门户失败，请检查校园网或网络状态" : msg.trim();
    }

    private static String unwrapEvaluateJsString(String raw) {
        if (raw == null || raw.equals("null")) return null;
        try {
            return new JSONObject("{\"v\":" + raw + "}").optString("v", null);
        } catch (Exception ignored) {
            return raw;
        }
    }

    private static int dp(Context ctx, int dp) {
        return Math.round(dp * ctx.getResources().getDisplayMetrics().density);
    }
}
