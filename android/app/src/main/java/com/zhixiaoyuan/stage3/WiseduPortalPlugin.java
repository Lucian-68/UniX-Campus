/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 * Independent clean-room Capacitor client for official Wisedu EHall web portals
 * (Xidian University, Xi'an Jiaotong University, and future Wisedu campuses).
 *
 * Adopts live authenticated WebView handoff (`pendingWisedu`), externalized asset
 * collector (`assets/wisedu-ehall.js`), and silent SSO session recovery.
 */
package com.zhixiaoyuan.stage3;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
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
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

@CapacitorPlugin(name = "WiseduPortal")
public class WiseduPortalPlugin extends Plugin {
    private static final int MAX_CAPTURE_BYTES = 1_500_000;
    private static final String MOBILE_UA =
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    // UI thread only: preserve live authenticated EHall document & sessionStorage
    // between clicking Done and the immediately following syncWiseduBundle() call.
    private WebView pendingWisedu;
    private String pendingSchoolId = "";
    private final Runnable discardPendingWisedu = () -> {
        if (pendingWisedu != null) {
            try {
                pendingWisedu.stopLoading();
                pendingWisedu.destroy();
            } catch (Exception ignored) {
            }
            pendingWisedu = null;
            pendingSchoolId = "";
        }
    };

    @Override
    protected void handleOnDestroy() {
        mainHandler.removeCallbacks(discardPendingWisedu);
        mainHandler.post(discardPendingWisedu);
        super.handleOnDestroy();
    }

    private static List<String> toStringList(JSArray array) {
        List<String> out = new ArrayList<>();
        if (array == null) return out;
        for (int i = 0; i < array.length(); i++) {
            String value = array.optString(i, "").trim();
            if (!value.isEmpty()) out.add(value);
        }
        return out;
    }

    private static boolean isAllowedHost(String rawUrl, List<String> allowedHosts) {
        if (rawUrl == null || rawUrl.isEmpty()) return false;
        try {
            Uri uri = Uri.parse(rawUrl);
            String host = uri.getHost();
            if (host == null) return false;
            String lower = host.toLowerCase(Locale.ROOT);
            for (String allowed : allowedHosts) {
                String target = allowed.toLowerCase(Locale.ROOT);
                if (lower.equals(target) || lower.endsWith("." + target)) {
                    return true;
                }
            }
        } catch (Exception ignored) {
            return false;
        }
        return false;
    }

    private static boolean isCasLoginUrl(String rawUrl) {
        if (rawUrl == null) return false;
        String lower = rawUrl.toLowerCase(Locale.ROOT);
        return lower.contains("/authserver/login")
            || lower.contains("/cas/login")
            || lower.contains("login.xjtu.edu.cn")
            || lower.contains("ids.xidian.edu.cn")
            || lower.contains("/users/sign_in");
    }

    private static boolean isAuthenticatedPortalPage(String rawUrl, String portalBaseUrl, List<String> allowedHosts) {
        if (rawUrl == null || rawUrl.isEmpty() || isCasLoginUrl(rawUrl)) return false;
        if (portalBaseUrl != null && !portalBaseUrl.isEmpty() && rawUrl.startsWith(portalBaseUrl)) {
            return true;
        }
        return !allowedHosts.isEmpty() && isAllowedHost(rawUrl, allowedHosts);
    }

    private static String classifyEndpoint(
        String url,
        List<String> timetablePaths,
        List<String> gradePaths,
        List<String> examPaths
    ) {
        String lower = url == null ? "" : url.toLowerCase(Locale.ROOT);
        for (String p : timetablePaths) {
            if (!p.isEmpty() && lower.contains(p.toLowerCase(Locale.ROOT))) return "timetable";
        }
        for (String p : gradePaths) {
            if (!p.isEmpty() && lower.contains(p.toLowerCase(Locale.ROOT))) return "grades";
        }
        for (String p : examPaths) {
            if (!p.isEmpty() && lower.contains(p.toLowerCase(Locale.ROOT))) return "exams";
        }
        if (lower.contains("xskcb") || lower.contains("cxxszhxqkb") || lower.contains("wdkb")) {
            return "timetable";
        }
        if (lower.contains("xscjcx") || lower.contains("cjcx")) {
            return "grades";
        }
        if (lower.contains("wdksap") || lower.contains("kwgl")) {
            return "exams";
        }
        return "unknown";
    }

    private String loadCollectorScript(JSONObject config) throws IOException {
        StringBuilder js = new StringBuilder("(");
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(
            getContext().getAssets().open("wisedu-ehall.js"),
            StandardCharsets.UTF_8
        ))) {
            String line;
            while ((line = reader.readLine()) != null) {
                js.append(line).append('\n');
            }
        }
        return js.append(")(").append(config.toString()).append(");").toString();
    }

    private static String buildObserverScript() {
        return "(function(){"
            + "if(window.__unixWiseduHooked) return;"
            + "window.__unixWiseduHooked=true;"
            + "var interesting=/(xskcb|cxxszhxqkb|wdkb|xscjcx|cjcx|wdksap|kwgl|jwapp\\/sys)/i;"
            + "function emit(url,status,text){"
            + "  try{"
            + "    if(!url||!text) return;"
            + "    var s=String(url);"
            + "    if(!interesting.test(s)) return;"
            + "    var t=String(text).trim();"
            + "    if(t.length<2||(t[0]!=='{'&&t[0]!=='[')) return;"
            + "    if(window.__unixWiseduBridge&&window.__unixWiseduBridge.onCapture){"
            + "      window.__unixWiseduBridge.onCapture(s,Number(status)||200,t.slice(0,1400000));"
            + "    }"
            + "  }catch(e){}"
            + "}"
            + "var origFetch=window.fetch;"
            + "if(origFetch){"
            + "  window.fetch=function(input,init){"
            + "    var reqUrl=typeof input==='string'?input:(input&&input.url)||'';"
            + "    return origFetch.apply(this,arguments).then(function(res){"
            + "      try{"
            + "        var finalUrl=res.url||reqUrl;"
            + "        if(interesting.test(finalUrl)){"
            + "          res.clone().text().then(function(txt){emit(finalUrl,res.status,txt);}).catch(function(){});"
            + "        }"
            + "      }catch(e){}"
            + "      return res;"
            + "    });"
            + "  };"
            + "}"
            + "var XHR=window.XMLHttpRequest;"
            + "if(XHR&&XHR.prototype){"
            + "  var origOpen=XHR.prototype.open;"
            + "  var origSend=XHR.prototype.send;"
            + "  XHR.prototype.open=function(method,url){"
            + "    this.__unixUrl=String(url||'');"
            + "    return origOpen.apply(this,arguments);"
            + "  };"
            + "  XHR.prototype.send=function(){"
            + "    this.addEventListener('load',function(){"
            + "      try{"
            + "        var u=this.responseURL||this.__unixUrl||'';"
            + "        if(interesting.test(u)&&typeof this.responseText==='string'){"
            + "          emit(u,this.status,this.responseText);"
            + "        }"
            + "      }catch(e){}"
            + "    });"
            + "    return origSend.apply(this,arguments);"
            + "  };"
            + "}"
            + "})();";
    }

    @PluginMethod
    public void clearSession(PluginCall call) {
        mainHandler.post(() -> {
            discardPendingWisedu.run();
            try {
                CookieManager cm = CookieManager.getInstance();
                cm.removeAllCookies(null);
                cm.flush();
            } catch (Exception ignored) {
            }
            JSObject out = new JSObject();
            out.put("cleared", true);
            call.resolve(out);
        });
    }

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @PluginMethod
    public void openInteractiveLogin(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Activity unavailable");
            return;
        }

        String schoolId = call.getString("schoolId", "wisedu");
        String title = call.getString("title", "金智 EHall 统一认证");
        String loginUrl = call.getString("loginUrl", "");
        String portalBaseUrl = call.getString("portalBaseUrl", "");
        List<String> allowedHosts = toStringList(call.getArray("allowedHosts"));
        List<String> timetablePaths = toStringList(call.getArray("timetablePaths"));
        List<String> gradePaths = toStringList(call.getArray("gradePaths"));
        List<String> examPaths = toStringList(call.getArray("examPaths"));

        if (loginUrl == null || loginUrl.isEmpty()) {
            call.reject("Missing loginUrl");
            return;
        }

        mainHandler.post(() -> {
            discardPendingWisedu.run();

            final Map<String, JSONObject> capturedByKindUrl = new LinkedHashMap<>();
            final AtomicBoolean authenticated = new AtomicBoolean(false);
            final AtomicBoolean resolved = new AtomicBoolean(false);
            final AtomicReference<String> lastUrlRef = new AtomicReference<>(loginUrl);

            Dialog dialog = new Dialog(activity, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
            dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

            LinearLayout root = new LinearLayout(activity);
            root.setOrientation(LinearLayout.VERTICAL);
            root.setBackgroundColor(Color.parseColor("#07090F"));

            LinearLayout topBar = new LinearLayout(activity);
            topBar.setOrientation(LinearLayout.HORIZONTAL);
            topBar.setGravity(Gravity.CENTER_VERTICAL);
            topBar.setBackgroundColor(Color.parseColor("#0D121D"));
            int padH = dp(activity, 12);
            int padV = dp(activity, 10);
            topBar.setPadding(padH, padV, padH, padV);

            LinearLayout titleCol = new LinearLayout(activity);
            titleCol.setOrientation(LinearLayout.VERTICAL);
            LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                0,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                1f
            );

            TextView titleView = new TextView(activity);
            titleView.setText(title);
            titleView.setTextColor(Color.parseColor("#F1F5F9"));
            titleView.setTextSize(14f);
            titleView.setTypeface(Typeface.DEFAULT_BOLD);
            titleView.setSingleLine(true);

            TextView statusView = new TextView(activity);
            statusView.setText("登录后打开「我的课表」，再点右侧完成并同步");
            statusView.setTextColor(Color.parseColor("#94A3B8"));
            statusView.setTextSize(11f);
            statusView.setSingleLine(true);

            titleCol.addView(titleView);
            titleCol.addView(statusView);

            Button doneBtn = new Button(activity);
            doneBtn.setText("完成并同步");
            doneBtn.setTextSize(12f);
            doneBtn.setTextColor(Color.parseColor("#07090F"));
            doneBtn.setBackgroundColor(Color.parseColor("#06B6D4"));
            LinearLayout.LayoutParams doneParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                dp(activity, 34)
            );
            doneParams.setMarginStart(dp(activity, 8));
            doneBtn.setLayoutParams(doneParams);

            topBar.addView(titleCol, titleParams);
            topBar.addView(doneBtn);

            WebView webView = new WebView(activity);
            WebSettings ws = webView.getSettings();
            ws.setJavaScriptEnabled(true);
            ws.setDomStorageEnabled(true);
            ws.setDatabaseEnabled(true);
            ws.setUseWideViewPort(true);
            ws.setLoadWithOverviewMode(true);
            ws.setSupportZoom(true);
            ws.setBuiltInZoomControls(true);
            ws.setDisplayZoomControls(false);
            ws.setUserAgentString(MOBILE_UA);

            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
            cm.setAcceptThirdPartyCookies(webView, true);

            webView.addJavascriptInterface(new Object() {
                @JavascriptInterface
                public void onCapture(String url, int status, String bodyText) {
                    if (bodyText == null || bodyText.length() > MAX_CAPTURE_BYTES) return;
                    if (!allowedHosts.isEmpty() && !isAllowedHost(url, allowedHosts)) return;
                    String kind = classifyEndpoint(url, timetablePaths, gradePaths, examPaths);
                    synchronized (capturedByKindUrl) {
                        try {
                            JSONObject entry = new JSONObject();
                            entry.put("kind", kind);
                            entry.put("url", url);
                            entry.put("status", status);
                            entry.put("bodyText", bodyText);
                            String dedupKey = kind + ":" + url.split("\\?")[0];
                            capturedByKindUrl.put(dedupKey, entry);
                            authenticated.set(true);
                        } catch (Exception ignored) {
                        }
                    }
                    int count;
                    synchronized (capturedByKindUrl) {
                        count = capturedByKindUrl.size();
                    }
                    mainHandler.post(() -> {
                        statusView.setText("已捕获 " + count + " 项教务数据 · 点「完成并同步」导入");
                        statusView.setTextColor(Color.parseColor("#34D399"));
                    });
                }
            }, "__unixWiseduBridge");

            webView.setWebChromeClient(new WebChromeClient());
            webView.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    String target = request != null && request.getUrl() != null ? request.getUrl().toString() : "";
                    if (target.startsWith("http://") || target.startsWith("https://")) {
                        lastUrlRef.set(target);
                        return false;
                    }
                    return true;
                }

                @Override
                public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                    if (request != null && request.isForMainFrame() && errorResponse != null) {
                        statusView.setText("网页返回 HTTP " + errorResponse.getStatusCode() + "，可切换校外 WebVPN 重试");
                        statusView.setTextColor(Color.parseColor("#F5A623"));
                    }
                }

                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    super.onPageCommitVisible(view, url);
                    if (url != null && !isCasLoginUrl(url) && isAuthenticatedPortalPage(url, portalBaseUrl, allowedHosts)) {
                        view.evaluateJavascript(buildObserverScript(), null);
                    }
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    if (url == null) return;
                    lastUrlRef.set(url);
                    CookieManager.getInstance().flush();
                    if (isCasLoginUrl(url)) {
                        authenticated.set(false);
                        return;
                    }
                    if (isAuthenticatedPortalPage(url, portalBaseUrl, allowedHosts)) {
                        authenticated.set(true);
                        view.evaluateJavascript(buildObserverScript(), null);
                        mainHandler.post(() -> {
                            synchronized (capturedByKindUrl) {
                                if (capturedByKindUrl.isEmpty()) {
                                    statusView.setText("已进入大厅 · 打开课表或直接点「完成并同步」");
                                    statusView.setTextColor(Color.parseColor("#38BDF8"));
                                }
                            }
                        });
                    }
                }
            });

            Runnable finishAndResolve = () -> {
                if (!resolved.compareAndSet(false, true)) return;
                try {
                    CookieManager.getInstance().flush();
                } catch (Exception ignored) {
                }

                // Hand off live authenticated WebView for immediate syncWiseduBundle reuse (45s TTL)
                try {
                    root.removeView(webView);
                    webView.setWebViewClient(new WebViewClient());
                    if (authenticated.get() && isAuthenticatedPortalPage(webView.getUrl(), portalBaseUrl, allowedHosts)) {
                        pendingWisedu = webView;
                        pendingSchoolId = schoolId;
                        mainHandler.removeCallbacks(discardPendingWisedu);
                        mainHandler.postDelayed(discardPendingWisedu, 45_000L);
                    } else {
                        webView.stopLoading();
                        webView.destroy();
                    }
                } catch (Exception ignored) {
                }

                JSObject result = new JSObject();
                result.put("closed", true);
                result.put("authenticated", authenticated.get());
                result.put("lastUrl", lastUrlRef.get());
                JSArray arr = new JSArray();
                synchronized (capturedByKindUrl) {
                    for (JSONObject obj : capturedByKindUrl.values()) {
                        arr.put(obj);
                    }
                }
                result.put("captures", arr);
                call.resolve(result);
            };

            doneBtn.setOnClickListener(v -> {
                if (isAuthenticatedPortalPage(webView.getUrl(), portalBaseUrl, allowedHosts)) {
                    authenticated.set(true);
                }
                dialog.dismiss();
            });
            dialog.setOnKeyListener((d, keyCode, event) -> {
                if (keyCode == KeyEvent.KEYCODE_BACK
                        && event.getAction() == KeyEvent.ACTION_UP
                        && webView.canGoBack()) {
                    webView.goBack();
                    return true;
                }
                return false;
            });
            dialog.setOnCancelListener(d -> authenticated.set(false));
            dialog.setOnDismissListener(d -> finishAndResolve.run());

            root.addView(topBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ));
            root.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            ));

            dialog.setContentView(root);
            dialog.show();
            webView.loadUrl(loginUrl);
        });
    }

    /**
     * Collects timetable/grades/exams using `assets/wisedu-ehall.js`.
     * Reuses the live authenticated WebView (`pendingWisedu`) when available so
     * `sessionStorage` and open timetable frames survive without a cold reload;
     * otherwise runs a hidden 1x1 WebView with silent SSO recovery.
     */
    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @PluginMethod
    public void syncWiseduBundle(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Activity unavailable");
            return;
        }

        String schoolId = call.getString("schoolId", "wisedu");
        String portalBaseUrl = call.getString("portalBaseUrl", "");
        String casLoginUrl = call.getString("casLoginUrl", portalBaseUrl);
        List<String> allowedHosts = toStringList(call.getArray("allowedHosts"));
        List<String> timetablePaths = toStringList(call.getArray("timetablePaths"));
        List<String> gradePaths = toStringList(call.getArray("gradePaths"));
        List<String> examPaths = toStringList(call.getArray("examPaths"));
        boolean includeSchedule = Boolean.TRUE.equals(call.getBoolean("includeSchedule", true));
        boolean includeAcademic = Boolean.TRUE.equals(call.getBoolean("includeAcademic", true));

        JSONObject config = new JSONObject();
        try {
            config.put("portalBaseUrl", portalBaseUrl);
            config.put("includeSchedule", includeSchedule);
            config.put("includeAcademic", includeAcademic);
            config.put("timetablePaths", new JSONArray(timetablePaths));
            config.put("gradePaths", new JSONArray(gradePaths));
            config.put("examPaths", new JSONArray(examPaths));
        } catch (Exception e) {
            call.reject("Invalid Wisedu config");
            return;
        }

        final String collectorJs;
        try {
            collectorJs = loadCollectorScript(config);
        } catch (IOException e) {
            call.reject("未能加载金智 EHall 同步脚本");
            return;
        }

        mainHandler.post(() -> {
            final FrameLayout decor = (FrameLayout) activity.getWindow().getDecorView();
            final boolean reuse = pendingWisedu != null
                && schoolId.equals(pendingSchoolId)
                && isAuthenticatedPortalPage(pendingWisedu.getUrl(), portalBaseUrl, allowedHosts);
            final WebView webView = reuse ? pendingWisedu : new WebView(activity);
            if (reuse) {
                mainHandler.removeCallbacks(discardPendingWisedu);
                pendingWisedu = null;
                pendingSchoolId = "";
            } else {
                WebSettings ws = webView.getSettings();
                ws.setJavaScriptEnabled(true);
                ws.setDomStorageEnabled(true);
                ws.setDatabaseEnabled(true);
                ws.setUserAgentString(MOBILE_UA);
                CookieManager.getInstance().setAcceptCookie(true);
                CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
            }

            webView.setVisibility(View.INVISIBLE);
            decor.addView(webView, new FrameLayout.LayoutParams(1, 1));

            final AtomicBoolean done = new AtomicBoolean(false);
            final AtomicBoolean injected = new AtomicBoolean(false);
            final AtomicBoolean silentSsoTried = new AtomicBoolean(false);

            final Runnable cleanup = () -> {
                try {
                    decor.removeView(webView);
                } catch (Exception ignored) {
                }
                try {
                    webView.stopLoading();
                    webView.destroy();
                } catch (Exception ignored) {
                }
            };

            final Runnable timeoutTask = () -> {
                if (done.compareAndSet(false, true)) {
                    cleanup.run();
                    JSObject err = new JSObject();
                    err.put("ok", false);
                    err.put("needsInteractiveLogin", false);
                    err.put("message", "连接 EHall 教务大厅超时，已保留本地缓存，请检查网络后重试");
                    call.resolve(err);
                }
            };
            mainHandler.postDelayed(timeoutTask, 28_000L);

            class ResultHandler {
                @JavascriptInterface
                public void postResult(final String jsonStr) {
                    mainHandler.post(() -> {
                        if (!done.compareAndSet(false, true)) return;
                        mainHandler.removeCallbacks(timeoutTask);
                        cleanup.run();
                        try {
                            call.resolve(new JSObject(jsonStr));
                        } catch (Exception e) {
                            JSObject err = new JSObject();
                            err.put("ok", false);
                            err.put("message", "EHall 响应解析异常");
                            call.resolve(err);
                        }
                    });
                }

                @JavascriptInterface
                public void postError(final String msg) {
                    mainHandler.post(() -> {
                        if (!done.compareAndSet(false, true)) return;
                        mainHandler.removeCallbacks(timeoutTask);
                        cleanup.run();
                        JSObject out = new JSObject();
                        out.put("ok", false);
                        out.put("message", msg != null ? msg : "EHall 同步失败，已保留本地缓存");
                        call.resolve(out);
                    });
                }
            }

            final ResultHandler handler = new ResultHandler();
            if (!reuse) {
                webView.addJavascriptInterface(handler, "UnixWiseduBridge");
            }

            webView.setWebViewClient(new WebViewClient() {
                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    if (request == null || !request.isForMainFrame() || !done.compareAndSet(false, true)) return;
                    mainHandler.removeCallbacks(timeoutTask);
                    cleanup.run();
                    JSObject out = new JSObject();
                    out.put("ok", false);
                    out.put("needsInteractiveLogin", false);
                    out.put("message", "无法连接 EHall 大厅，请检查网络或尝试校外 WebVPN");
                    call.resolve(out);
                }

                @Override
                public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                    if (done.get() || request == null || !request.isForMainFrame() || errorResponse == null) return;
                    int code = errorResponse.getStatusCode();
                    if (code >= 400 && done.compareAndSet(false, true)) {
                        mainHandler.removeCallbacks(timeoutTask);
                        cleanup.run();
                        JSObject out = new JSObject();
                        out.put("ok", false);
                        out.put("needsInteractiveLogin", code == 401);
                        out.put("message", "EHall 返回 HTTP " + code + "，已保留本地缓存");
                        call.resolve(out);
                    }
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    if (done.get() || url == null) return;
                    if (isCasLoginUrl(url)) {
                        if (!injected.get() && silentSsoTried.compareAndSet(false, true) && !casLoginUrl.isEmpty()) {
                            view.loadUrl(casLoginUrl);
                            return;
                        }
                        if (done.compareAndSet(false, true)) {
                            mainHandler.removeCallbacks(timeoutTask);
                            cleanup.run();
                            JSObject out = new JSObject();
                            out.put("ok", false);
                            out.put("needsInteractiveLogin", true);
                            out.put("message", "EHall 会话已过期，已保留本地数据，请重新登录");
                            call.resolve(out);
                        }
                        return;
                    }
                    if (isAuthenticatedPortalPage(url, portalBaseUrl, allowedHosts) && injected.compareAndSet(false, true)) {
                        mainHandler.postDelayed(() -> {
                            if (!done.get() && isAuthenticatedPortalPage(view.getUrl(), portalBaseUrl, allowedHosts)) {
                                view.evaluateJavascript(collectorJs, null);
                            }
                        }, 450);
                    }
                }
            });

            if (!reuse) {
                webView.loadUrl(portalBaseUrl + "/new/index.html");
                return;
            }

            // Reusing live WebView: bind one-shot local bridge without reloading document
            injected.set(true);
            String run = "(function(){window.__unixWiseduResult=null;const UnixWiseduBridge={"
                + "postResult:s=>{window.__unixWiseduResult=JSON.parse(s)},"
                + "postError:m=>{window.__unixWiseduResult={ok:false,message:m}}};"
                + collectorJs + "return true;})()";
            webView.evaluateJavascript(run, started -> {
                if (!"true".equals(started)) {
                    handler.postError("当前 EHall 页面暂不可读，请点重试");
                    return;
                }
                mainHandler.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        if (done.get()) return;
                        webView.evaluateJavascript("window.__unixWiseduResult || null", json -> {
                            if (done.get()) return;
                            if (json != null && json.startsWith("{")) {
                                handler.postResult(json);
                            } else {
                                mainHandler.postDelayed(this, 200);
                            }
                        });
                    }
                }, 150);
            });
        });
    }

    private static int dp(Activity activity, int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }
}
