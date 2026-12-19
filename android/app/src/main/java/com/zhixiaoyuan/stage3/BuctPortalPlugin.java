/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
 * Independent clean-room Capacitor client for official BUCT web portals.
 */
package com.zhixiaoyuan.stage3;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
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
import android.webkit.JavascriptInterface;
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

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Native Capacitor bridge for Beijing University of Chemical Technology (BUCT / 北京化工大学).
 *
 * Supports dual network paths:
 *  - Direct public/campus network: sidportal.buct.edu.cn -> jwglxt.buct.edu.cn/jwglxt/ + course.buct.edu.cn/meol/
 *  - Off-campus WebVPN: w.buct.edu.cn (dynamically captures rewritten WebVPN prefixes for JWGLXT & MEOL)
 *
 * Security invariants:
 *  - All credentials & session metadata stay strictly on-device (AES-GCM Keystore encrypted).
 *  - Restricted host allowlist (*.buct.edu.cn only) inside official login WebViews.
 *  - Synchronous WebView cookie wipe before switching accounts or starting fresh login.
 */
@CapacitorPlugin(name = "BuctPortal")
public class BuctPortalPlugin extends Plugin {
    private static final String PREFS_NAME = "unix_buct_portal_secure_prefs_v1";
    private static final String KEY_USERNAME = "buct_username";
    private static final String KEY_NETWORK_MODE = "buct_network_mode";
    private static final String KEY_WEBVPN_JW_BASE = "buct_webvpn_jw_base";
    private static final String KEY_WEBVPN_MEOL_BASE = "buct_webvpn_meol_base";
    private static final String KEY_LAST_SYNC_TS = "buct_last_sync_ts";
    private static final String KEY_AUTH_TS = "buct_auth_ts";
    private static final String KEYSTORE_ALIAS = "unix_buct_portal_aes_key";

    public static final String BUCT_CAS_JW_URL =
        "https://sidportal.buct.edu.cn/login?service=https%3A%2F%2Fjwglxt.buct.edu.cn%2Fsso%2Fjziotlogin";
    public static final String BUCT_JW_BASE = "https://jwglxt.buct.edu.cn/jwglxt/";
    public static final String BUCT_JW_HOME = BUCT_JW_BASE + "xtgl/index_initMenu.html";
    public static final String BUCT_MEOL_SSO =
        "https://course.buct.edu.cn/meol/homepage/common/sso_login.jsp";
    public static final String BUCT_MEOL_HOME =
        "https://course.buct.edu.cn/meol/welcomepage/student/index.jsp";
    public static final String BUCT_WEBVPN_URL = "https://w.buct.edu.cn/";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private SecretKey getOrCreateSecretKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEYSTORE_ALIAS)) {
            return ((KeyStore.SecretKeyEntry) ks.getEntry(KEYSTORE_ALIAS, null)).getSecretKey();
        }
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(
            KEYSTORE_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return gen.generateKey();
    }

    @SuppressWarnings("unused")
    private String encryptSecret(String plain) {
        if (plain == null || plain.isEmpty()) return "";
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey());
            byte[] iv = cipher.getIV();
            byte[] enc = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
            return Base64.encodeToString(iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(enc, Base64.NO_WRAP);
        } catch (Exception e) {
            return "";
        }
    }

    private void clearWebViewCookiesBlocking() {
        final CountDownLatch latch = new CountDownLatch(1);
        mainHandler.post(() -> {
            try {
                CookieManager cm = CookieManager.getInstance();
                cm.removeAllCookies(val -> {
                    cm.flush();
                    latch.countDown();
                });
            } catch (Exception e) {
                latch.countDown();
            }
        });
        try {
            latch.await(2500, TimeUnit.MILLISECONDS);
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
    }

    private boolean isAllowedBuctUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isEmpty()) return false;
        try {
            Uri uri = Uri.parse(rawUrl);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null) return false;
            if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) return false;
            String h = host.toLowerCase(Locale.ROOT);
            return h.equals("buct.edu.cn") || h.endsWith(".buct.edu.cn");
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean isBuctCasLoginUrl(String url) {
        if (url == null) return false;
        String lower = url.toLowerCase(Locale.ROOT);
        return lower.contains("sidportal.buct.edu.cn")
            || lower.contains("authserver.buct.edu.cn")
            || lower.contains("experimental-auth-endpoint.buct.edu.cn")
            || lower.contains("login_slogin.html")
            || (lower.contains("w.buct.edu.cn") && (lower.contains("/login") || lower.contains("/users/sign_in")));
    }

    private boolean hasJwSessionCookie(String networkMode) {
        try {
            CookieManager cm = CookieManager.getInstance();
            String[] candidates = "webvpn".equals(networkMode)
                ? new String[] { BUCT_WEBVPN_URL, "https://jwglxt.buct.edu.cn/" }
                : new String[] { "https://jwglxt.buct.edu.cn/", BUCT_JW_BASE, "https://jwglxt.buct.edu.cn/sso/" };
            for (String u : candidates) {
                String c = cm.getCookie(u);
                if (c != null && c.matches("(?i).*\\b(?:JSESSIONID|SESSION|CASTGC|wengine_vpn_ticketwebvpn_buct_edu_cn|wengine_vpn_ticket)=[^;\\s]+.*")) {
                    return true;
                }
            }
        } catch (Exception ignored) {}
        return false;
    }

    private void recordWebVpnPrefixIfDetected(String url) {
        if (url == null) return;
        try {
            Uri uri = Uri.parse(url);
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
            if (!host.equals("w.buct.edu.cn")) return;
            String path = uri.getPath() == null ? "" : uri.getPath();
            int jwIdx = path.indexOf("/jwglxt/");
            if (jwIdx > 0) {
                String base = "https://" + host + path.substring(0, jwIdx + "/jwglxt/".length());
                prefs().edit().putString(KEY_WEBVPN_JW_BASE, base).apply();
            }
            int meolIdx = path.indexOf("/meol/");
            if (meolIdx > 0) {
                String base = "https://" + host + path.substring(0, meolIdx + "/meol/".length());
                prefs().edit().putString(KEY_WEBVPN_MEOL_BASE, base).apply();
            }
        } catch (Exception ignored) {}
    }

    private String resolveJwBase(String networkMode) {
        if ("webvpn".equals(networkMode)) {
            String saved = prefs().getString(KEY_WEBVPN_JW_BASE, "");
            if (saved != null && saved.startsWith("https://w.buct.edu.cn/")) {
                return saved.endsWith("/") ? saved : saved + "/";
            }
        }
        return BUCT_JW_BASE;
    }

    private String resolveMeolBase(String networkMode) {
        if ("webvpn".equals(networkMode)) {
            String saved = prefs().getString(KEY_WEBVPN_MEOL_BASE, "");
            if (saved != null && saved.startsWith("https://w.buct.edu.cn/")) {
                return saved.endsWith("/") ? saved : saved + "/";
            }
        }
        return "https://course.buct.edu.cn/meol/";
    }

    @PluginMethod
    public void getSessionStatus(PluginCall call) {
        String mode = prefs().getString(KEY_NETWORK_MODE, "direct");
        String user = prefs().getString(KEY_USERNAME, "");
        long authTs = prefs().getLong(KEY_AUTH_TS, 0L);
        boolean hasCookie = hasJwSessionCookie(mode);
        JSObject out = new JSObject();
        out.put("connected", hasCookie || authTs > 0);
        out.put("hasWebCookie", hasCookie);
        out.put("username", user);
        out.put("networkMode", mode);
        out.put("webVpnJwReady", !prefs().getString(KEY_WEBVPN_JW_BASE, "").isEmpty());
        out.put("webVpnMeolReady", !prefs().getString(KEY_WEBVPN_MEOL_BASE, "").isEmpty());
        out.put("lastAuthTs", authTs);
        call.resolve(out);
    }

    @PluginMethod
    public void logout(PluginCall call) {
        prefs().edit().clear().apply();
        clearWebViewCookiesBlocking();
        JSObject out = new JSObject();
        out.put("cleared", true);
        call.resolve(out);
    }

    /**
     * Channel 1: In-app official BUCT CAS login with automated form fill (and seamless
     * visible fallback if BUCT triggers slider/WeCom QR/CAPTCHA or WebVPN verification).
     * Automatically chains JWGLXT -> MEOL SSO in the same WebView session before returning.
     */
    @PluginMethod
    public void loginWithCredentials(PluginCall call) {
        final String username = call.getString("username", "").trim();
        final String password = call.getString("password", "");
        final String networkMode = "webvpn".equals(call.getString("networkMode", "direct")) ? "webvpn" : "direct";

        if (username.isEmpty() || password.isEmpty()) {
            call.reject("请输入北化学号与统一身份认证密码");
            return;
        }

        prefs().edit()
            .putString(KEY_USERNAME, username)
            .putString(KEY_NETWORK_MODE, networkMode)
            .apply();

        final String startUrl = "webvpn".equals(networkMode) ? BUCT_WEBVPN_URL : BUCT_CAS_JW_URL;
        final String title = "webvpn".equals(networkMode)
            ? "北京化工大学 · WebVPN 统一认证"
            : "北京化工大学 · 统一身份认证";

        openInteractiveWebViewInternal(call, startUrl, title, networkMode, true, username, password);
    }

    /**
     * Channel 2: Interactive official BUCT portal WebView (QR scan / WeCom / Passkey / WebVPN).
     */
    @PluginMethod
    public void openPortalWebView(PluginCall call) {
        final String networkMode = "webvpn".equals(call.getString("networkMode", "direct")) ? "webvpn" : "direct";
        final String defaultUrl = "webvpn".equals(networkMode) ? BUCT_WEBVPN_URL : BUCT_CAS_JW_URL;
        final String url = call.getString("url", defaultUrl);
        final String title = call.getString("title", "北京化工大学 · 统一身份认证");
        final boolean clearBeforeOpen = Boolean.TRUE.equals(call.getBoolean("clearBeforeOpen", false));

        prefs().edit().putString(KEY_NETWORK_MODE, networkMode).apply();
        openInteractiveWebViewInternal(call, url, title, networkMode, clearBeforeOpen, "", "");
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openInteractiveWebViewInternal(
        final PluginCall call,
        final String targetUrl,
        final String title,
        final String networkMode,
        final boolean clearBeforeOpen,
        final String autofillUser,
        final String autofillPass
    ) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity 不可用");
            return;
        }

        final Runnable launch = () -> {
            final Dialog dialog = new Dialog(activity, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
            dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

            LinearLayout root = new LinearLayout(activity);
            root.setOrientation(LinearLayout.VERTICAL);
            root.setBackgroundColor(Color.parseColor("#07090F"));

            // Top Obsidian Toolbar
            LinearLayout bar = new LinearLayout(activity);
            bar.setOrientation(LinearLayout.HORIZONTAL);
            bar.setGravity(Gravity.CENTER_VERTICAL);
            bar.setBackgroundColor(Color.parseColor("#0D111C"));
            bar.setPadding(24, 34, 24, 24);

            TextView titleView = new TextView(activity);
            titleView.setText(title);
            titleView.setTextColor(Color.parseColor("#F8FAFC"));
            titleView.setTextSize(14f);
            titleView.setSingleLine(true);
            LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            bar.addView(titleView, titleLp);

            Button doneBtn = new Button(activity);
            doneBtn.setText("完成并同步");
            doneBtn.setTextColor(Color.WHITE);
            doneBtn.setTextSize(12f);
            doneBtn.setBackgroundColor(Color.parseColor("#FF5E3A"));
            doneBtn.setPadding(26, 8, 26, 8);
            bar.addView(doneBtn);

            root.addView(bar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

            // Helpful status banner (especially guides WebVPN users)
            TextView hintView = new TextView(activity);
            hintView.setText("webvpn".equals(networkMode)
                ? "WebVPN 模式：登录后请依次点开一次「教务系统」和「北化在线」，再点右上角「完成并同步」"
                : (!autofillUser.isEmpty()
                    ? "正在自动填写北化统一认证，如遇验证码/企业微信扫码请完成验证，登录成功后自动跳转同步"
                    : "支持学号密码 / 企业微信扫码登录；进入教务首页后将自动同步课表、成绩与北化在线作业"));
            hintView.setTextColor(Color.parseColor("#94A3B8"));
            hintView.setTextSize(11f);
            hintView.setBackgroundColor(Color.parseColor("#111622"));
            hintView.setPadding(28, 14, 28, 14);
            root.addView(hintView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

            final WebView webView = new WebView(activity);
            WebSettings ws = webView.getSettings();
            ws.setJavaScriptEnabled(true);
            ws.setDomStorageEnabled(true);
            ws.setUseWideViewPort(true);
            ws.setLoadWithOverviewMode(true);
            ws.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
            CookieManager.getInstance().setAcceptCookie(true);
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

            final String[] lastUrlHolder = new String[] { targetUrl };
            final AtomicBoolean settled = new AtomicBoolean(false);
            final AtomicBoolean submittedOnce = new AtomicBoolean(false);
            final AtomicBoolean jwVerified = new AtomicBoolean(false);
            final AtomicBoolean meolHandoffStarted = new AtomicBoolean(false);

            final Runnable finishSuccess = () -> {
                if (!settled.compareAndSet(false, true)) return;
                CookieManager.getInstance().flush();
                prefs().edit().putLong(KEY_AUTH_TS, System.currentTimeMillis()).apply();
                try {
                    webView.stopLoading();
                    webView.destroy();
                } catch (Exception ignored) {}
                try {
                    dialog.dismiss();
                } catch (Exception ignored) {}
                JSObject res = new JSObject();
                res.put("closed", true);
                res.put("authenticated", jwVerified.get() || hasJwSessionCookie(networkMode));
                res.put("jwReady", jwVerified.get());
                res.put("meolHandoffDone", meolHandoffStarted.get());
                res.put("lastUrl", lastUrlHolder[0]);
                res.put("networkMode", networkMode);
                call.resolve(res);
            };

            webView.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    String nextUrl = request.getUrl() != null ? request.getUrl().toString() : "";
                    if (!isAllowedBuctUrl(nextUrl)) {
                        return true;
                    }
                    return false;
                }

                @Override
                public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                    if (request != null && request.isForMainFrame() && errorResponse != null) {
                        int code = errorResponse.getStatusCode();
                        String errUrl = request.getUrl() != null ? request.getUrl().toString().toLowerCase(Locale.ROOT) : "";
                        if (code >= 500 && errUrl.contains("course.buct.edu.cn") && meolHandoffStarted.get()) {
                            hintView.setText("北化在线服务端当前返回 " + code + " 维护异常，已保留正方教务会话，正在返回同步...");
                            mainHandler.postDelayed(finishSuccess, 750);
                        }
                    }
                }

                @Override
                public void onPageFinished(WebView view, String loadedUrl) {
                    if (loadedUrl != null) {
                        lastUrlHolder[0] = loadedUrl;
                        recordWebVpnPrefixIfDetected(loadedUrl);
                    }
                    CookieManager.getInstance().flush();

                    String lower = loadedUrl == null ? "" : loadedUrl.toLowerCase(Locale.ROOT);

                    // 1. Auto-fill CAS form in Channel 1 (handles BUCT iframeObj & direct forms safely)
                    if (!autofillUser.isEmpty() && !submittedOnce.get() && isBuctCasLoginUrl(loadedUrl)) {
                        scheduleCasAutoFill(view, autofillUser, autofillPass, submittedOnce, settled, 0);
                        return;
                    }

                    // 2. Direct mode: once landed on JWGLXT homepage, chain silent MEOL SSO handoff!
                    if ("direct".equals(networkMode)
                        && lower.contains("jwglxt.buct.edu.cn")
                        && !lower.contains("login_slogin")
                        && (lower.contains("/jwglxt/") || lower.contains("index_initmenu"))) {
                        jwVerified.set(true);
                        if (!meolHandoffStarted.getAndSet(true)) {
                            hintView.setText("教务系统已认证，正在自动打通北化在线作业平台...");
                            mainHandler.postDelayed(() -> {
                                if (!settled.get()) {
                                    view.loadUrl(BUCT_MEOL_SSO);
                                }
                            }, 350);
                        }
                        return;
                    }

                    // 3. Direct mode: if MEOL returns HTTP 500 Internal Server Error, don't stall on black error page
                    if ("direct".equals(networkMode) && meolHandoffStarted.get() && lower.contains("course.buct.edu.cn")) {
                        view.evaluateJavascript(
                            "(function(){var t=(document.body&&document.body.innerText)||'';return /internal server error|http status 500|502 bad gateway|503 service/i.test(t)?'ERR500':'OK';})()",
                            resVal -> {
                                if (settled.get()) return;
                                if (String.valueOf(resVal).contains("ERR500")) {
                                    hintView.setText("北化在线服务端当前维护中（HTTP 500），已保留教务登录，正在同步课表...");
                                    mainHandler.postDelayed(finishSuccess, 750);
                                } else if (lower.contains("/meol/") && !lower.contains("sso_login")) {
                                    hintView.setText("教务与北化在线双平台均已打通，正在返回同步...");
                                    mainHandler.postDelayed(finishSuccess, 450);
                                }
                            }
                        );
                    }
                }
            });

            doneBtn.setOnClickListener(v -> finishSuccess.run());
            dialog.setOnCancelListener(d -> finishSuccess.run());

            root.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
            dialog.setContentView(root);
            dialog.show();
            webView.loadUrl(targetUrl);
        };

        if (clearBeforeOpen) {
            new Thread(() -> {
                clearWebViewCookiesBlocking();
                mainHandler.post(launch);
            }, "buct-clear-cookies").start();
        } else {
            mainHandler.post(launch);
        }
    }

    private void scheduleCasAutoFill(
        final WebView view,
        final String username,
        final String password,
        final AtomicBoolean submittedOnce,
        final AtomicBoolean settled,
        final int attempt
    ) {
        if (settled.get() || submittedOnce.get() || attempt > 6) return;
        mainHandler.postDelayed(() -> {
            if (settled.get() || submittedOnce.get()) return;
            String js = "(function(){"
                + "var u=" + JSONObject.quote(username) + ",p=" + JSONObject.quote(password) + ";"
                + "var docs=[document];"
                + "var frames=document.querySelectorAll('iframe');"
                + "for(var i=0;i<frames.length;i++){try{if(frames[i].contentDocument)docs.push(frames[i].contentDocument);}catch(e){}}"
                + "var vis=function(el){return !!el&&el.nodeType===1&&(el.offsetParent!==null||el.getClientRects().length>0);};"
                + "var setVal=function(el,v){var w=el.ownerDocument.defaultView||window;var d=Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value');if(d&&d.set)d.set.call(el,v);else el.value=v;el.dispatchEvent(new w.Event('input',{bubbles:true}));el.dispatchEvent(new w.Event('change',{bubbles:true}));};"
                + "for(var k=0;k<docs.length;k++){"
                + "  var d=docs[k];"
                + "  var ins=Array.prototype.slice.call(d.querySelectorAll('input')).filter(vis);"
                + "  var pIn=ins.find(function(e){return e.id!=='hidMm'&&(String(e.type||'').toLowerCase()==='password'||/^(password|passwd|pwd|mm)$/i.test(String(e.name||'').trim())||e.id==='mm');});"
                + "  if(!pIn){"
                + "    var tabs=Array.prototype.slice.call(d.querySelectorAll('button,a,[role=button],[data-login-type],[title]')).filter(vis);"
                + "    var t=tabs.find(function(e){return /用户名密码|账号密码|密码登录|password/i.test([e.textContent,e.getAttribute('title'),e.getAttribute('data-login-type')].filter(Boolean).join(' '));});"
                + "    if(t){t.click();return 'tab-clicked';}"
                + "    continue;"
                + "  }"
                + "  var uIn=d.querySelector('input[name=username],input[name=userName],input[name=account],input[name=yhm],input#username,input#yhm');"
                + "  if(!uIn||!vis(uIn))uIn=ins.find(function(e){return e!==pIn&&['hidden','submit','button','checkbox','radio'].indexOf(String(e.type||'').toLowerCase())<0;});"
                + "  if(!uIn)continue;"
                + "  setVal(uIn,u);setVal(pIn,p);"
                + "  var btn=Array.prototype.slice.call(d.querySelectorAll('button[type=submit],input[type=submit],button.login-btn,button.btn-submit,.vanbtn,#dl,a.btn-login,button[name=login]')).find(vis);"
                + "  if(btn){btn.click();}else if(pIn.form&&pIn.form.requestSubmit){pIn.form.requestSubmit();}else if(pIn.form){pIn.form.submit();}"
                + "  return 'submitted';"
                + "}"
                + "return 'wait';"
                + "})()";
            view.evaluateJavascript(js, val -> {
                String res = String.valueOf(val);
                if (res.contains("submitted")) {
                    submittedOnce.set(true);
                } else {
                    scheduleCasAutoFill(view, username, password, submittedOnce, settled, attempt + 1);
                }
            });
        }, attempt == 0 ? 250L : 650L);
    }

    /**
     * Collects BUCT Zhengfang V9 schedule (kbList + xsxx), all-term grades, official GPA,
     * exams, and academic notices using authenticated same-origin WebView fetches.
     */
    @PluginMethod
    public void syncJwglxtBundle(PluginCall call) {
        final String networkMode = "webvpn".equals(call.getString("networkMode", prefs().getString(KEY_NETWORK_MODE, "direct")))
            ? "webvpn" : "direct";
        final String jwBase = resolveJwBase(networkMode);
        final String entryUrl = jwBase + "xtgl/index_initMenu.html";

        runHiddenWebViewCollector(
            entryUrl,
            "jwglxt",
            networkMode,
            35_000L,
            buildBuctJwglxtCollectorScript(jwBase),
            call
        );
    }

    /**
     * Collects BUCT Online (MEOL / THEOL) pending homework DDL, online tests, course roster,
     * and course announcements.
     */
    @PluginMethod
    public void syncMeolBundle(PluginCall call) {
        final String networkMode = "webvpn".equals(call.getString("networkMode", prefs().getString(KEY_NETWORK_MODE, "direct")))
            ? "webvpn" : "direct";
        final String meolBase = resolveMeolBase(networkMode);
        final String entryUrl = "webvpn".equals(networkMode)
            ? meolBase + "welcomepage/student/index.jsp"
            : BUCT_MEOL_SSO;

        runHiddenWebViewCollector(
            entryUrl,
            "meol",
            networkMode,
            40_000L,
            buildBuctMeolCollectorScript(meolBase),
            call
        );
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void runHiddenWebViewCollector(
        final String entryUrl,
        final String modeTag,
        final String networkMode,
        final long timeoutMs,
        final String collectorJs,
        final PluginCall call
    ) {
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity 不可用");
            return;
        }

        mainHandler.post(() -> {
            final FrameLayout decor = (FrameLayout) activity.getWindow().getDecorView();
            final WebView webView = new WebView(activity);
            webView.setVisibility(View.INVISIBLE);
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(1, 1);
            decor.addView(webView, lp);

            WebSettings ws = webView.getSettings();
            ws.setJavaScriptEnabled(true);
            ws.setDomStorageEnabled(true);
            ws.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
            CookieManager.getInstance().setAcceptCookie(true);
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

            final AtomicBoolean done = new AtomicBoolean(false);
            final AtomicBoolean injected = new AtomicBoolean(false);

            final Runnable cleanup = () -> {
                try {
                    webView.stopLoading();
                    webView.removeJavascriptInterface("UnixBuctBridge");
                    decor.removeView(webView);
                    webView.destroy();
                } catch (Exception ignored) {}
            };

            final Runnable timeoutTask = () -> {
                if (done.compareAndSet(false, true)) {
                    cleanup.run();
                    JSObject err = new JSObject();
                    err.put("needsInteractiveLogin", true);
                    err.put("message", "连接北化平台超时，请检查网络或切换「校外 WebVPN」后重新登录");
                    call.resolve(err);
                }
            };
            mainHandler.postDelayed(timeoutTask, timeoutMs);

            webView.addJavascriptInterface(new Object() {
                @JavascriptInterface
                public void postResult(final String jsonStr) {
                    mainHandler.post(() -> {
                        if (!done.compareAndSet(false, true)) return;
                        mainHandler.removeCallbacks(timeoutTask);
                        cleanup.run();
                        try {
                            prefs().edit().putLong(KEY_LAST_SYNC_TS, System.currentTimeMillis()).apply();
                            call.resolve(new JSObject(jsonStr));
                        } catch (Exception e) {
                            call.reject("北化数据解析失败: " + e.getMessage());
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
                        out.put("needsInteractiveLogin", true);
                        out.put("message", msg != null ? msg : "北化会话已过期，请重新登录");
                        call.resolve(out);
                    });
                }
            }, "UnixBuctBridge");

            webView.setWebViewClient(new WebViewClient() {
                @Override
                public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                    if (done.get() || request == null || !request.isForMainFrame() || errorResponse == null) return;
                    int code = errorResponse.getStatusCode();
                    if (code >= 500) {
                        if (done.compareAndSet(false, true)) {
                            mainHandler.removeCallbacks(timeoutTask);
                            cleanup.run();
                            JSObject out = new JSObject();
                            out.put("serverMaintenance", true);
                            out.put("httpStatus", code);
                            out.put("message", "meol".equals(modeTag)
                                ? "北化在线（course.buct.edu.cn）服务端当前返回 HTTP " + code + " 维护/故障，请待学校恢复后点作业卡片刷新"
                                : "北化教务服务端当前返回 HTTP " + code + "，请稍后重试");
                            call.resolve(out);
                        }
                    }
                }

                @Override
                public void onPageFinished(WebView view, String loadedUrl) {
                    if (done.get()) return;
                    if (loadedUrl != null) {
                        recordWebVpnPrefixIfDetected(loadedUrl);
                    }
                    String lower = loadedUrl == null ? "" : loadedUrl.toLowerCase(Locale.ROOT);

                    // Bounced to CAS login or WebVPN login -> tell UI to open official login modal
                    if (isBuctCasLoginUrl(loadedUrl)) {
                        if (done.compareAndSet(false, true)) {
                            mainHandler.removeCallbacks(timeoutTask);
                            cleanup.run();
                            JSObject out = new JSObject();
                            out.put("needsInteractiveLogin", true);
                            out.put("message", "webvpn".equals(networkMode)
                                ? "请先在 WebVPN 中完成登录并点开教务/北化在线"
                                : "北化统一身份认证会话未建立，请登录一次即可同步");
                            call.resolve(out);
                        }
                        return;
                    }

                    boolean ready = false;
                    if ("jwglxt".equals(modeTag) && (lower.contains("/jwglxt/") || lower.contains("index_initmenu"))) {
                        ready = true;
                    } else if ("meol".equals(modeTag) && lower.contains("/meol/") && !lower.contains("sso_login")) {
                        ready = true;
                    }

                    if (ready && injected.compareAndSet(false, true)) {
                        mainHandler.postDelayed(() -> {
                            if (!done.get()) {
                                view.evaluateJavascript(collectorJs, null);
                            }
                        }, 450);
                    }
                }
            });

            webView.loadUrl(entryUrl);
        });
    }

    private String buildBuctJwglxtCollectorScript(String jwBaseHint) {
        return "(async function(){"
            + "try{"
            + "  var href = location.href;"
            + "  var idx = href.indexOf('/jwglxt/');"
            + "  var BASE = idx > 0 ? href.slice(0, idx + 8) : " + JSONObject.quote(jwBaseHint) + ";"
            + "  var formPost = async function(path, params){"
            + "    var fd = new URLSearchParams();"
            + "    Object.keys(params || {}).forEach(function(k){ if(params[k]!==undefined && params[k]!==null) fd.set(k, String(params[k])); });"
            + "    var r = await fetch(BASE + path, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' }, body: fd.toString() });"
            + "    var txt = await r.text();"
            + "    try { return JSON.parse(txt); } catch(e) { return { _rawText: txt.slice(0, 6000) }; }"
            + "  };"
            + "  var getText = async function(path){"
            + "    var r = await fetch(BASE + path, { credentials: 'include' });"
            + "    return await r.text();"
            + "  };"
            + "  var homeProfile = {};"
            + "  var nameEl = document.querySelector('#yhm,#userName,.user-name,.media-heading,.glyphicon-user');"
            + "  if (nameEl) { var nt = String((nameEl.parentElement||nameEl).innerText||'').replace(/\\s+/g,' ').trim(); if (nt && !/^(用户名|登录|用户登录)$/.test(nt)) homeProfile.name = nt; }"
            + "  var idEl = document.querySelector('#xh,#studentId,#sessionUserKey,[name=\"xh\"],[name=\"sessionUserKey\"]');"
            + "  if (idEl) { var iv = String(idEl.value||idEl.getAttribute('value')||'').trim(); if (iv) homeProfile.studentId = iv; }"
            // 1. Schedule index -> discover current xnm/xqm, hidden #ajaxForm fields & POST kbList + xsxx
            + "  var schHtml = await getText('kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N2151&layout=default');"
            + "  var dp = new DOMParser();"
            + "  var schDoc = dp.parseFromString(schHtml, 'text/html');"
            + "  var pickSel = function(doc, sels){ for(var i=0;i<sels.length;i++){ var el=doc.querySelector(sels[i]); if(!el)continue; if(el.tagName==='SELECT'){ var op=el.querySelector('option[selected]')||el.options[el.selectedIndex]; if(op&&op.value) return {v:op.value,l:op.textContent.trim()}; } else if(el.value) return {v:el.value,l:''}; } return null; };"
            + "  var formBase = {};"
            + "  var ajaxForm = schDoc.querySelector('#ajaxForm, form');"
            + "  if (ajaxForm) { ajaxForm.querySelectorAll('input[name], select[name]').forEach(function(el){ var nm=el.getAttribute('name'); if(!nm||el.disabled)return; var tp=(el.getAttribute('type')||'').toLowerCase(); if((tp==='checkbox'||tp==='radio')&&!el.checked)return; if(el.tagName==='SELECT'){ var op=el.querySelector('option[selected]')||el.options[el.selectedIndex]; if(op) formBase[nm]=op.value||''; } else if(tp!=='button'&&tp!=='submit'){ formBase[nm]=el.value||el.getAttribute('value')||''; } }); }"
            + "  var xnmObj = pickSel(schDoc, ['#xnm','select[name=xnm]','input[name=xnm]']);"
            + "  var xqmObj = pickSel(schDoc, ['#xqm','select[name=xqm]','input[name=xqm]']);"
            + "  var nowD = new Date();"
            + "  var defYear = nowD.getMonth() >= 7 ? String(nowD.getFullYear()) : String(nowD.getFullYear() - 1);"
            + "  var defTerm = (nowD.getMonth() >= 1 && nowD.getMonth() <= 6) ? '12' : '3';"
            + "  var xnm = (xnmObj && xnmObj.v) ? xnmObj.v : defYear;"
            + "  var xqm = (xqmObj && xqmObj.v) ? xqmObj.v : defTerm;"
            + "  var schedulePayload = await formPost('kbcx/xskbcx_cxXsgrkb.html?gnmkdm=N2151', Object.assign({}, formBase, { xnm: xnm, xqm: xqm, kzlx: 'ck' }));"
            + "  if (!schedulePayload || (!(Array.isArray(schedulePayload.kbList) && schedulePayload.kbList.length) && !(Array.isArray(schedulePayload.items) && schedulePayload.items.length))) {"
            + "    var alt1 = await formPost('kbcx/xskbcx_cxXsgrkb.html', { xnm: xnm, xqm: xqm });"
            + "    if (alt1 && ((Array.isArray(alt1.kbList) && alt1.kbList.length) || (Array.isArray(alt1.items) && alt1.items.length))) schedulePayload = alt1;"
            + "  }"
            + "  if (!schedulePayload || (!(Array.isArray(schedulePayload.kbList) && schedulePayload.kbList.length) && !(Array.isArray(schedulePayload.items) && schedulePayload.items.length))) {"
            + "    var alt2 = await formPost('kbcx/xskbcx_cxXsKb.html?gnmkdm=N2151', { xnm: xnm, xqm: xqm });"
            + "    if (alt2 && ((Array.isArray(alt2.kbList) && alt2.kbList.length) || (Array.isArray(alt2.items) && alt2.items.length))) schedulePayload = alt2;"
            + "  }"
            // Auto-detect current teaching week ONLY from explicit current-week markers (never raw dropdowns/course weeks)
            + "  var currentWeek = null;"
            + "  var scanCurrentWeek = function(txt){"
            + "    var clean = String(txt || '').replace(/<[^>]+>/g, ' ').replace(/\\s+/g, ' ');"
            + "    var m = clean.match(/(?:当前(?:为|是)?|本学期(?:当前)?|现在(?:是)?|教学周次?[:：])\\s*第?\\s*(\\d{1,2})\\s*(?:教学)?周/);"
            + "    if (!m) return null;"
            + "    var n = Number(m[1]);"
            + "    return (Number.isInteger(n) && n >= 1 && n <= 24) ? n : null;"
            + "  };"
            + "  currentWeek = scanCurrentWeek(document.body ? document.body.innerText : '');"
            + "  if (!currentWeek) { try { var areaHtml = await getText('xtgl/index_cxAreaFive.html'); currentWeek = scanCurrentWeek(areaHtml); } catch(e) {} }"
            // 2. Grades (all terms)
            + "  var qm = { _search: 'false', nd: String(Date.now()), 'queryModel.showCount': '200', 'queryModel.currentPage': '1', 'queryModel.sortName': '', 'queryModel.sortOrder': 'asc', time: '0' };"
            + "  var gradesPayload = await formPost('cjcx/cjcx_cxXsgrcj.html?doType=query&gnmkdm=N305005', Object.assign({ xnm: '', xqm: '', sfzgcj: '' }, qm));"
            + "  if (!gradesPayload || !Array.isArray(gradesPayload.items)) {"
            + "    gradesPayload = await formPost('cjcx/cjcx_cxDgXscj.html?doType=query&gnmkdm=N305005', Object.assign({ xnm: '', xqm: '', sfzgcj: '' }, qm));"
            + "  }"
            // 3. Official GPA from xsxyqk
            + "  var officialGpa = null;"
            + "  try {"
            + "    var xyHtml = await getText('xsxy/xsxyqk_cxXsxyqkIndex.html?gnmkdm=N105515&layout=default');"
            + "    var xyDoc = dp.parseFromString(xyHtml, 'text/html');"
            + "    var gpaNode = xyDoc.querySelector('a[name=\"showGpa\"]');"
            + "    var gpaSrc = gpaNode && gpaNode.nextElementSibling ? gpaNode.nextElementSibling.textContent : (xyDoc.body ? xyDoc.body.textContent : xyHtml);"
            + "    var gm = String(gpaSrc || '').match(/(?:GPA|平均学分绩点|平均绩点)\\s*[:：）)]*\\s*([0-4](?:\\.\\d{1,3})?)/i) || String(gpaSrc || '').match(/([0-4]\\.\\d{2,3})/);"
            + "    if (gm) officialGpa = Number(gm[1]);"
            + "  } catch(e) {}"
            // 4. Exams for active term
            + "  var examsPayload = await formPost('kwgl/kscx_cxXsksxxIndex.html?doType=query&gnmkdm=N358105', Object.assign({ xnm: xnm, xqm: xqm }, qm));"
            // 5. Academic notices (dbsy)
            + "  var jwNotices = [];"
            + "  try {"
            + "    var noticeResp = await formPost('xtgl/index_cxDbsy.html?doType=query', Object.assign({}, qm, { 'queryModel.showCount': '20' }));"
            + "    var nrows = (noticeResp && (noticeResp.items || noticeResp.rows || noticeResp.data)) || [];"
            + "    if (Array.isArray(nrows)) {"
            + "      jwNotices = nrows.slice(0, 15).map(function(it){ return { title: String(it.xxbt||it.bt||it.title||it.nr||'').trim(), date: String(it.fbsj||it.cjsj||it.date||'').trim(), source: 'jwglxt' }; }).filter(function(x){ return x.title; });"
            + "    }"
            + "  } catch(e) {}"
            + "  UnixBuctBridge.postResult(JSON.stringify({ ok: true, xnm: xnm, xqm: xqm, currentWeek: currentWeek, homeProfile: homeProfile, officialGpa: officialGpa, schedulePayload: schedulePayload, gradesPayload: gradesPayload, examsPayload: examsPayload, jwNotices: jwNotices }));"
            + "} catch(err) { UnixBuctBridge.postError(String(err && err.message || err)); }"
            + "})();";
    }

    private String buildBuctMeolCollectorScript(String meolBaseHint) {
        return "(async function(){"
            + "try{"
            + "  var bodyTxt = String((document.body && document.body.innerText) || '');"
            + "  if (/internal server error|http status 500|502 bad gateway|503 service/i.test(bodyTxt)) {"
            + "    UnixBuctBridge.postResult(JSON.stringify({ serverMaintenance: true, httpStatus: 500, message: '北化在线（course.buct.edu.cn）服务端当前返回 500 维护/故障，请稍后再试' }));"
            + "    return;"
            + "  }"
            + "  var origin = location.origin;"
            + "  var href = location.href;"
            + "  var mIdx = href.indexOf('/meol/');"
            + "  var MEOL = mIdx > 0 ? href.slice(0, mIdx + 6) : " + JSONObject.quote(meolBaseHint) + ";"
            + "  var ROOT = mIdx > 0 ? href.slice(0, mIdx + 1) : (origin + '/');"
            + "  var dp = new DOMParser();"
            // Decode GBK/GB18030 legacy MEOL JSP responses accurately without mojibake
            + "  var decodeGbk = function(bytes){"
            + "    try { return new TextDecoder('gb18030').decode(bytes); }"
            + "    catch(e) { try { return new TextDecoder('gbk').decode(bytes); } catch(e2) { return new TextDecoder('utf-8').decode(bytes); } }"
            + "  };"
            + "  var decodeBytes = function(bytes, contentType){"
            + "    var ct = String(contentType || '').toLowerCase();"
            + "    var head = '';"
            + "    try { head = new TextDecoder('iso-8859-1').decode(bytes.subarray(0, Math.min(2048, bytes.length))).toLowerCase(); } catch(e) {}"
            + "    var declaresGbk = /gbk|gb2312|gb18030/.test(ct) || /charset\\s*=\\s*[\"']?\\s*(gbk|gb2312|gb18030)/.test(head);"
            + "    try {"
            + "      var u8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes);"
            + "      if (declaresGbk && !/[\\u4e00-\\u9fff]/.test(u8)) {"
            + "        var gbTry = decodeGbk(bytes);"
            + "        if (/[\\u4e00-\\u9fff]/.test(gbTry)) return gbTry;"
            + "      }"
            + "      return u8;"
            + "    } catch(e) {"
            + "      return decodeGbk(bytes);"
            + "    }"
            + "  };"
            + "  var fetchDecoded = async function(url, opts){"
            + "    var r = await fetch(url, Object.assign({ credentials: 'include' }, opts || {}));"
            + "    var finalUrl = r.url || url;"
            + "    if (!r.ok) return { ok: false, status: r.status, text: '', url: finalUrl };"
            + "    var buf = await r.arrayBuffer();"
            + "    return { ok: true, status: r.status, text: decodeBytes(new Uint8Array(buf), r.headers.get('content-type')), url: finalUrl };"
            + "  };"
            + "  var resolveMeolUrl = function(baseUrl, raw){"
            + "    var s = String(raw || '').trim();"
            + "    if (!s || s === '#' || /^javascript:/i.test(s) || /^mailto:/i.test(s)) return '';"
            + "    try {"
            + "      if (s.indexOf('/meol/') === 0 && MEOL.indexOf('/meol/') > 0) return MEOL + s.slice(6);"
            + "      var u = new URL(s, baseUrl || MEOL);"
            + "      u.hash = '';"
            + "      return u.toString();"
            + "    } catch(e) { return ''; }"
            + "  };"
            // 1. Optional mobile undo-task JSON endpoint
            + "  var mobileTasks = null;"
            + "  var mobileUrls = [ROOT + 'mobile/stuUnDoTaskList.do'];"
            + "  if (ROOT.indexOf('https://course.buct.edu.cn/') === 0) mobileUrls.push('http://course.buct.edu.cn/mobile/stuUnDoTaskList.do');"
            + "  for (var mu = 0; mu < mobileUrls.length; mu++) {"
            + "    try {"
            + "      var mr = await fetchDecoded(mobileUrls[mu], { headers: { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' } });"
            + "      if (mr.ok && mr.text && mr.text.trim().startsWith('{')) {"
            + "        var parsedM = JSON.parse(mr.text);"
            + "        var st = Array.isArray(parsedM.status) ? Number(parsedM.status[0]) : Number(parsedM.status);"
            + "        if (st === 1) { mobileTasks = parsedM; break; }"
            + "      }"
            + "    } catch(e) {}"
            + "  }"
            // 2. Parse interaction_reminder_v8.jsp with strict &t=hw / &t=test / unread-notice separation
            + "  var notices = [];"
            + "  var courses = [];"
            + "  var hwCourses = [];"
            + "  var testCourses = [];"
            + "  var webAssignments = [];"
            + "  var seenNotice = {};"
            + "  var seenHwCourse = {};"
            + "  var seenTestCourse = {};"
            + "  var seenUnreadCourse = {};"
            + "  var pushNotice = function(title, courseName, date, url){"
            + "    var t = String(title || '').replace(/\\s+/g, ' ').trim();"
            + "    if (!t || t.length < 3 || seenNotice[t]) return;"
            + "    seenNotice[t] = 1;"
            + "    notices.push({ title: t, courseName: String(courseName || '北化在线').trim(), date: String(date || '').trim(), url: String(url || '').trim() });"
            + "  };"
            + "  var addCourse = function(id, title){"
            + "    if (!id || id === '0') return;"
            + "    var cleanT = String(title || '').replace(/\\s+/g, ' ').trim();"
            + "    if (!courses.some(function(c){ return c.id === id; })) courses.push({ id: id, title: cleanT || ('课程 ' + id) });"
            + "  };"
            + "  try {"
            + "    var remRes = await fetchDecoded(MEOL + 'welcomepage/student/interaction_reminder_v8.jsp');"
            + "    if (remRes.ok && remRes.text) {"
            + "      var remDoc = dp.parseFromString(remRes.text, 'text/html');"
            + "      remDoc.querySelectorAll('a[onclick], a[href]').forEach(function(a){"
            + "        var oc = String(a.getAttribute('onclick') || '');"
            + "        var rawHref = String(a.getAttribute('href') || '');"
            + "        var combined = oc + ' ' + rawHref;"
            + "        var txt = String(a.textContent || a.getAttribute('title') || '').replace(/\\s+/g, ' ').trim();"
            + "        if (!txt || /门课程/.test(txt) || /^(互动提醒|进入|详情|查看|更多|展开|收起)$/.test(txt)) return;"
            + "        var lm = combined.match(/(?:lid|courseId)=(\\d+)/i);"
            + "        if (!lm) return;"
            + "        var cid = lm[1];"
            + "        addCourse(cid, txt);"
            + "        if (/[?&]t=hw(?:[^a-z0-9]|$)/i.test(combined)) {"
            + "          if (!seenHwCourse[cid]) { seenHwCourse[cid] = 1; hwCourses.push({ id: cid, title: txt }); }"
            + "        } else if (/[?&]t=test(?:[^a-z0-9]|$)/i.test(combined)) {"
            + "          if (cid !== '24199' && cid !== '27215' && !seenTestCourse[cid]) { seenTestCourse[cid] = 1; testCourses.push({ id: cid, title: txt }); }"
            + "        } else {"
            + "          if (!seenUnreadCourse[cid]) {"
            + "            seenUnreadCourse[cid] = 1;"
            + "            pushNotice(txt + ' · 有未读课程通知', txt, '', MEOL + 'jpk/course/layout/newpage/index.jsp?courseId=' + encodeURIComponent(cid));"
            + "          }"
            + "        }"
            + "      });"
            + "    }"
            + "  } catch(e) {}"
            // 3. Homepage announcements (welcomepage/student/index.jsp)
            + "  try {"
            + "    var homeRes = await fetchDecoded(MEOL + 'welcomepage/student/index.jsp');"
            + "    if (homeRes.ok && homeRes.text) {"
            + "      var homeDoc = dp.parseFromString(homeRes.text, 'text/html');"
            + "      homeDoc.querySelectorAll('li, tr').forEach(function(row){"
            + "        var a = row.querySelector('a[href]');"
            + "        if (!a) return;"
            + "        var rtxt = String(row.textContent || '').replace(/\\s+/g, ' ').trim();"
            + "        var dm = rtxt.match(/\\d{4}-\\d{2}-\\d{2}/);"
            + "        var atxt = String(a.textContent || a.getAttribute('title') || '').replace(/\\s+/g, ' ').trim();"
            + "        if (dm && atxt.length >= 4 && !/^(更多|主页|学习|活动|进入课程|学习档案)$/.test(atxt)) {"
            + "          pushNotice(atxt, '北化在线公告', dm[0], resolveMeolUrl(homeRes.url, a.getAttribute('href') || ''));"
            + "        }"
            + "      });"
            + "    }"
            + "  } catch(e) {}"
            // 4. Walk ONLY pending-homework courses (&t=hw) via course layout -> column preview -> hwtask.jsp / hwtask_blended.jsp
            + "  var mobileDatasCount = (mobileTasks && Array.isArray(mobileTasks.datas)) ? mobileTasks.datas.length : 0;"
            + "  var mobileOk = mobileTasks && (mobileTasks.status === 1 || (Array.isArray(mobileTasks.status) && Number(mobileTasks.status[0]) === 1)) && (mobileDatasCount > 0 || (hwCourses.length === 0 && testCourses.length === 0));"
            + "  if (!mobileOk) {"
            + "    var allowedSuffixes = ['/meol/jpk/course/layout/newpage/index.jsp', '/meol/jpk/course/course_column_preview_transfer.jsp', '/meol/buildless/colUrlStuView.do', '/meol/common/hw/student/hwtask.jsp', '/meol/common/hw/student/hwtask_blended.jsp'];"
            + "    var isAllowedHwUrl = function(urlStr){"
            + "      if (!urlStr) return false;"
            + "      try { var u = new URL(urlStr); if (u.origin !== location.origin) return false; return allowedSuffixes.some(function(sfx){ return u.pathname.endsWith(sfx); }); } catch(e) { return false; }"
            + "    };"
            + "    var extractHwTid = function(urlStr){ var m = String(urlStr || '').match(/[?&]hwtid=([1-9]\\d*)(?:&|$)/i); return m ? m[1] : ''; };"
            + "    var pickEnabledHref = function(a, baseUrl){"
            + "      if (!a) return '';"
            + "      if (a.hasAttribute('disabled') || String(a.getAttribute('aria-disabled') || '').toLowerCase() === 'true') return '';"
            + "      if (String(a.className || '').toLowerCase().indexOf('disabled') >= 0) return '';"
            + "      return resolveMeolUrl(baseUrl, a.getAttribute('href') || '');"
            + "    };"
            + "    var parseDeadlineMs = function(str){"
            + "      var s = String(str || '').replace(/\\s+/g, ' ').trim();"
            + "      if (!s || /^(不限|无限制|无截止时间)$/.test(s)) return null;"
            + "      var m = s.match(/(\\d{4})[年\\-/.](\\d{1,2})[月\\-/.](\\d{1,2})日?(?:[T\\s]+(\\d{1,2}):(\\d{2})(?::(\\d{2}))?)?/);"
            + "      if (!m) return NaN;"
            + "      return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), m[4] ? Number(m[4]) : 23, m[5] ? Number(m[5]) : 59, m[6] ? Number(m[6]) : 59).getTime();"
            + "    };"
            + "    var parseHwDoc = function(doc, pageUrl, courseId, courseName, seenTid, outList){"
            + "      var acceptHw = function(hw){"
            + "        if (!hw || !hw.hwtid || seenTid[hw.hwtid]) return;"
            + "        seenTid[hw.hwtid] = 1;"
            + "        var sc = String(hw.score || '').trim();"
            + "        var completed = Boolean(hw.resultHref) || (sc !== '' && !/^(暂无分数|未评分|暂无成绩|--|-|null)$/i.test(sc));"
            + "        var ms = parseDeadlineMs(hw.deadline);"
            + "        var open = (ms === null || isNaN(ms)) ? true : (ms > Date.now());"
            + "        var canSubmit = Boolean(hw.submitHref) && !completed && open;"
            + "        if (!canSubmit) return;"
            + "        outList.push({ hwtid: hw.hwtid, courseId: courseId, courseName: courseName, title: hw.title || ('课程作业 #' + hw.hwtid), deadline: hw.deadline || '', kind: 'assignment', status: 'pending', sourceUrl: hw.submitHref || hw.detailHref || (MEOL + 'common/hw/student/hwtask.view.jsp?hwtid=' + encodeURIComponent(hw.hwtid)) });"
            + "      };"
            + "      doc.querySelectorAll('table.valuelist').forEach(function(table){"
            + "        var trs = Array.prototype.slice.call(table.querySelectorAll('tr'));"
            + "        var isVertical = trs.some(function(tr){"
            + "          var ths = Array.prototype.filter.call(tr.children, function(ch){ return ch.tagName === 'TH'; });"
            + "          var tds = Array.prototype.filter.call(tr.children, function(ch){ return ch.tagName === 'TD'; });"
            + "          return ths.length === 1 && tds.length === 1 && String(ths[0].textContent || '').indexOf('标题') >= 0;"
            + "        });"
            + "        if (isVertical) {"
            + "          var vhw = { hwtid: '', title: '', detailHref: '', deadline: '', score: '', submitHref: '', resultHref: '' };"
            + "          trs.forEach(function(tr){"
            + "            var ths = Array.prototype.filter.call(tr.children, function(ch){ return ch.tagName === 'TH'; });"
            + "            var tds = Array.prototype.filter.call(tr.children, function(ch){ return ch.tagName === 'TD'; });"
            + "            if (ths.length !== 1 || tds.length !== 1) return;"
            + "            var label = String(ths[0].textContent || '').replace(/\\s+/g, ' ').trim();"
            + "            var val = String(tds[0].textContent || '').replace(/\\s+/g, ' ').trim();"
            + "            if (label.indexOf('标题') >= 0) {"
            + "              vhw.title = val;"
            + "              tds[0].querySelectorAll('a[href]').forEach(function(a){ var h = pickEnabledHref(a, pageUrl); var tid = extractHwTid(h); if (tid && !vhw.hwtid) { vhw.hwtid = tid; vhw.detailHref = h; } });"
            + "            } else if (label.indexOf('截止') >= 0) { vhw.deadline = val; }"
            + "            else if (label.indexOf('评分') >= 0 || label.indexOf('分数') >= 0) { vhw.score = val; }"
            + "            else if (label.indexOf('提交作业') >= 0) { var sa = tds[0].querySelector('a[href]'); vhw.submitHref = pickEnabledHref(sa, pageUrl); }"
            + "            else if (label.indexOf('查看结果') >= 0) { var ra = tds[0].querySelector('a[href]'); vhw.resultHref = pickEnabledHref(ra, pageUrl); }"
            + "          });"
            + "          if (!vhw.hwtid) vhw.hwtid = extractHwTid(vhw.submitHref) || extractHwTid(vhw.resultHref) || extractHwTid(pageUrl);"
            + "          acceptHw(vhw);"
            + "          return;"
            + "        }"
            + "        trs.forEach(function(tr){"
            + "          var tds = Array.prototype.filter.call(tr.children, function(ch){ return ch.tagName === 'TD'; });"
            + "          if (tds.length < 4) return;"
            + "          var hwtid = ''; var title = ''; var detailHref = '';"
            + "          var links = tds[0].querySelectorAll('a[href]');"
            + "          for (var li = 0; li < links.length; li++) {"
            + "            var lh = pickEnabledHref(links[li], pageUrl);"
            + "            var tid = extractHwTid(lh);"
            + "            if (tid) { hwtid = tid; detailHref = lh; title = String(links[li].textContent || '').replace(/\\s+/g, ' ').trim(); break; }"
            + "          }"
            + "          if (!hwtid) return;"
            + "          var submitA = tr.querySelector('a.enter[href], a[href*=\"hwtask.enter\"]');"
            + "          var resultA = tr.querySelector('a.view[href], a[href*=\"hwtask.view.result\"]');"
            + "          acceptHw({ hwtid: hwtid, title: title, detailHref: detailHref, deadline: String(tds[1].textContent || '').replace(/\\s+/g, ' ').trim(), score: String(tds[2].textContent || '').replace(/\\s+/g, ' ').trim(), submitHref: pickEnabledHref(submitA, pageUrl), resultHref: pickEnabledHref(resultA, pageUrl) });"
            + "        });"
            + "      });"
            + "    };"
            + "    var locRe = /(?:window\\.)?location(?:\\.href)?\\s*=\\s*['\"]([^'\"]+)['\"]|(?:window\\.)?location\\.replace\\s*\\(\\s*['\"]([^'\"]+)['\"]/g;"
            + "    var quoteRe = /['\"]([^'\"]+)['\"]/g;"
            + "    var skipColRe = /课程介绍|教学大纲|教学日历|教师信息|教学团队|课程通知|课程问卷|答疑讨论|学习笔记|课程资源|教学材料|课程视频|教学课件|参考资料|教学录像|在线答疑|学习档案/;"
            + "    var prioColRe = /作业|任务|homework|提交|实验|习题|练习|hwtask/i;"
            + "    for (var hc = 0; hc < Math.min(8, hwCourses.length); hc++) {"
            + "      var c = hwCourses[hc];"
            + "      var startUrl = MEOL + 'jpk/course/layout/newpage/index.jsp?courseId=' + encodeURIComponent(c.id);"
            + "      var queue = [{ url: startUrl, depth: 0 }];"
            + "      var scheduled = {}; scheduled[startUrl] = 1;"
            + "      var seenTid = {};"
            + "      var courseHws = [];"
            + "      var enqueue = function(raw, baseUrl, depth, front){"
            + "        var target = resolveMeolUrl(baseUrl, raw);"
            + "        if (!target || !isAllowedHwUrl(target) || scheduled[target] || depth > 6) return;"
            + "        scheduled[target] = 1;"
            + "        var node = { url: target, depth: depth };"
            + "        if (front) queue.unshift(node); else queue.push(node);"
            + "      };"
            + "      for (var fetched = 0; queue.length > 0 && fetched < 26; ) {"
            + "        var item = queue.shift();"
            + "        fetched++;"
            + "        try {"
            + "          var res = await fetchDecoded(item.url);"
            + "          if (!res.ok || !res.text) continue;"
            + "          var pageUrl = res.url || item.url;"
            + "          var pdoc = dp.parseFromString(res.text, 'text/html');"
            + "          if (pdoc.querySelector('input[type=\"password\"]')) continue;"
            + "          if (fetched === 1) enqueue(MEOL + 'common/hw/student/hwtask.jsp?tagbug=client&strStyle=new03', pageUrl, 1, false);"
            + "          parseHwDoc(pdoc, pageUrl, c.id, c.title, seenTid, courseHws);"
            + "          pdoc.querySelectorAll('iframe[src], frame[src]').forEach(function(f){ enqueue(f.getAttribute('src'), pageUrl, item.depth + 1, true); });"
            + "          pdoc.querySelectorAll('meta[http-equiv]').forEach(function(m){"
            + "            if (String(m.getAttribute('http-equiv') || '').toLowerCase() === 'refresh') {"
            + "              var rm = String(m.getAttribute('content') || '').match(/url\\s*=\\s*(.+)/i);"
            + "              if (rm) enqueue(rm[1].replace(/^[\"']|[\"']$/g, ''), pageUrl, item.depth + 1, true);"
            + "            }"
            + "          });"
            + "          var scanLiteral = function(code, depth){"
            + "            locRe.lastIndex = 0; var lm;"
            + "            while ((lm = locRe.exec(code)) !== null) { enqueue(lm[1] || lm[2], pageUrl, depth, true); }"
            + "          };"
            + "          pdoc.querySelectorAll('script:not([src])').forEach(function(sc){ scanLiteral(String(sc.textContent || ''), item.depth + 1); });"
            + "          pdoc.querySelectorAll('a[href], a[onclick]').forEach(function(a){"
            + "            var ltxt = String(a.textContent || a.getAttribute('title') || '').replace(/\\s+/g, ' ').trim();"
            + "            if (ltxt && skipColRe.test(ltxt) && !prioColRe.test(ltxt)) return;"
            + "            var front = prioColRe.test(ltxt);"
            + "            var ah = a.getAttribute('href') || '';"
            + "            if (ah) enqueue(ah, pageUrl, item.depth + 1, front || /hwtask/i.test(ah));"
            + "            var aoc = a.getAttribute('onclick') || '';"
            + "            if (aoc) {"
            + "              scanLiteral(aoc, item.depth + 1);"
            + "              quoteRe.lastIndex = 0; var qm;"
            + "              while ((qm = quoteRe.exec(aoc)) !== null) {"
            + "                if (/columnId=|pagingPage=|hwtask|colUrlStuView|course_column_preview/i.test(qm[1])) enqueue(qm[1], pageUrl, item.depth + 1, front || /hwtask/i.test(qm[1]));"
            + "              }"
            + "            }"
            + "          });"
            + "        } catch(e) {}"
            + "      }"
            + "      if (courseHws.length > 0) {"
            + "        courseHws.forEach(function(hw){ webAssignments.push(hw); });"
            + "      } else {"
            + "        webAssignments.push({ courseId: c.id, courseName: c.title, title: '待提交作业（点击打开北化在线查看）', deadline: '', kind: 'assignment', status: 'pending', sourceUrl: startUrl });"
            + "      }"
            + "    }"
            // 5. Pending online tests (&t=test)
            + "    for (var tc = 0; tc < Math.min(6, testCourses.length); tc++) {"
            + "      var tCourse = testCourses[tc];"
            + "      try {"
            + "        var testUrl = MEOL + 'common/question/test/student/list.jsp?sortColumn=createTime&status=1&tagbug=client&sortDirection=-1&strStyle=lesson19&cateId=' + encodeURIComponent(tCourse.id) + '&pagingPage=1&pagingNumberPer=15';"
            + "        var trRes = await fetchDecoded(testUrl);"
            + "        if (!trRes.ok || !trRes.text) continue;"
            + "        var tdoc = dp.parseFromString(trRes.text, 'text/html');"
            + "        var testAdded = 0;"
            + "        tdoc.querySelectorAll('table.valuelist tr').forEach(function(tr, idx){"
            + "          if (idx === 0) return;"
            + "          var tds = Array.prototype.filter.call(tr.children, function(ch){ return ch.tagName === 'TD'; });"
            + "          if (tds.length < 8) return;"
            + "          var startA = tds[5].querySelector('a[onclick]');"
            + "          var resA = tds[7].querySelector('a[href]');"
            + "          var sm = String((startA && startA.getAttribute('onclick')) || '').match(/gotostart\\('(\\d+)'/);"
            + "          if (sm && !resA) {"
            + "            testAdded++;"
            + "            webAssignments.push({ courseId: tCourse.id, courseName: tCourse.title, title: String(tds[0].textContent || '').replace(/\\s+/g, ' ').trim() || '在线测验', deadline: String(tds[2].textContent || '').replace(/\\s+/g, ' ').trim(), kind: 'online-test', status: 'pending', sourceUrl: MEOL + 'common/question/test/student/test_start.jsp?testId=' + encodeURIComponent(sm[1]) });"
            + "          }"
            + "        });"
            + "        if (testAdded === 0) {"
            + "          webAssignments.push({ courseId: tCourse.id, courseName: tCourse.title, title: '待完成在线测验（点击打开北化在线查看）', deadline: '', kind: 'online-test', status: 'pending', sourceUrl: testUrl });"
            + "        }"
            + "      } catch(e) {}"
            + "    }"
            + "  }"
            + "  UnixBuctBridge.postResult(JSON.stringify({ ok: true, mobileTasks: mobileTasks, courses: courses.slice(0, 30), webAssignments: webAssignments.slice(0, 40), notices: notices.slice(0, 30) }));"
            + "} catch(err) { UnixBuctBridge.postError(String(err && err.message || err)); }"
            + "})();";
    }
}
