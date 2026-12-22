// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
// Loaded by WiseduPortalPlugin inside an authenticated Wisedu EHall WebView
// (Xidian University, Xi'an Jiaotong University, and compatible 金智 EHall campuses).
// Avoids Array.prototype.filter/some so legacy university scripts that monkey-patch
// prototype callbacks cannot break data collection.
async function collectWisedu(config) {
  const base = String(config && config.portalBaseUrl || '').replace(/\/+$/, '');
  const includeSchedule = !config || config.includeSchedule !== false;
  const includeAcademic = !config || config.includeAcademic !== false;
  const timetablePaths = Array.isArray(config && config.timetablePaths) ? config.timetablePaths : [];
  const gradePaths = Array.isArray(config && config.gradePaths) ? config.gradePaths : [];
  const examPaths = Array.isArray(config && config.examPaths) ? config.examPaths : [];

  const result = {
    ok: false,
    needsInteractiveLogin: false,
    scheduleError: '',
    captures: [],
  };
  let expired = false;
  let scheduleError = '';

  function noteScheduleError(reason) {
    if (!scheduleError && reason) scheduleError = reason;
  }

  function isLoginHtml(text) {
    return /<input\b[^>]*type\s*=\s*['"]?password\b|<title[^>]*>[^<]*(?:统一身份认证|统一认证|登录|Login)/i.test(text);
  }

  function isLoginUrl(url) {
    return /\/(?:authserver\/login|cas\/login|login\.xjtu|users\/sign_in)(?:[/?#]|$)/i.test(String(url || ''));
  }

  function passwordVisible() {
    try {
      const inputs = document.querySelectorAll('input[type=password]');
      for (let i = 0; i < inputs.length; i += 1) {
        if (inputs[i].getClientRects && inputs[i].getClientRects().length) return true;
      }
    } catch { /* ignore */ }
    return false;
  }

  function hasRows(payload) {
    if (!payload) return false;
    if (Array.isArray(payload)) return payload.length > 0;
    if (typeof payload !== 'object') return false;
    if (payload.datas && typeof payload.datas === 'object') {
      if (Array.isArray(payload.datas.rows)) return true;
      const keys = Object.keys(payload.datas);
      for (let i = 0; i < keys.length; i += 1) {
        const val = payload.datas[keys[i]];
        if (Array.isArray(val)) return true;
        if (val && typeof val === 'object' && Array.isArray(val.rows)) return true;
      }
    }
    if (Array.isArray(payload.rows) || Array.isArray(payload.list) || Array.isArray(payload.items)) return true;
    if (payload.data && typeof payload.data === 'object') {
      if (Array.isArray(payload.data.rows) || Array.isArray(payload.data.list)) return true;
    }
    return false;
  }

  function countRows(payload) {
    if (!payload) return 0;
    if (Array.isArray(payload)) return payload.length;
    if (typeof payload !== 'object') return 0;
    if (payload.datas && typeof payload.datas === 'object') {
      if (Array.isArray(payload.datas.rows)) return payload.datas.rows.length;
      const keys = Object.keys(payload.datas);
      for (let i = 0; i < keys.length; i += 1) {
        const val = payload.datas[keys[i]];
        if (val && typeof val === 'object' && Array.isArray(val.rows)) return val.rows.length;
        if (Array.isArray(val)) return val.length;
      }
    }
    if (Array.isArray(payload.rows)) return payload.rows.length;
    if (Array.isArray(payload.list)) return payload.list.length;
    if (Array.isArray(payload.items)) return payload.items.length;
    if (payload.data && typeof payload.data === 'object') {
      if (Array.isArray(payload.data.rows)) return payload.data.rows.length;
      if (Array.isArray(payload.data.list)) return payload.data.list.length;
    }
    return 0;
  }

  async function requestJson(path, formParams, isSchedule, timeoutMs) {
    const ms = timeoutMs || 5500;
    const url = /^https?:\/\//i.test(path)
      ? path
      : (base || location.origin) + (path.charAt(0) === '/' ? path : '/' + path);
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, ms);
    try {
      const bodyStr = new URLSearchParams(formParams || { pageSize: '100', pageNumber: '1' }).toString();
      const resp = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        },
        body: bodyStr,
      });
      if (resp.status === 401 || isLoginUrl(resp.url)) {
        expired = true;
        return null;
      }
      if (!resp.ok) {
        if (isSchedule) noteScheduleError('HTTP ' + resp.status);
        return null;
      }
      const text = (await resp.text()).trim();
      if (!text) return null;
      if (text.charAt(0) === '<') {
        if (isLoginHtml(text)) {
          expired = true;
        } else if (isSchedule) {
          noteScheduleError('返回网页');
        }
        return null;
      }
      const parsed = JSON.parse(text);
      if (!parsed || parsed.code === '401' || parsed.code === 401) {
        expired = true;
        return null;
      }
      return { url: resp.url || url, status: resp.status, text: text, data: parsed };
    } catch (err) {
      if (isSchedule) {
        const name = err && err.name;
        noteScheduleError(name === 'AbortError' ? '请求超时' : name === 'SyntaxError' ? '响应格式异常' : '网络请求失败');
      }
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // Try to read an already-open visible timetable DOM table (same-origin iframes up to depth 3)
  function scanVisibleTimetable(doc, depth) {
    const level = depth || 0;
    if (!doc || level > 3) return null;
    try {
      const frames = doc.querySelectorAll('iframe');
      for (let i = 0; i < frames.length; i += 1) {
        try {
          if (!frames[i].getClientRects || !frames[i].getClientRects().length) continue;
          if (!frames[i].contentDocument) continue;
          const nested = scanVisibleTimetable(frames[i].contentDocument, level + 1);
          if (nested) return nested;
        } catch { /* ignore cross-origin frames */ }
      }
      const cells = doc.querySelectorAll('[data-weekday],[data-xq],[data-course-name],.wdkb-course-card,.course-item');
      const rows = [];
      for (let i = 0; i < cells.length; i += 1) {
        const el = cells[i];
        const title = (el.getAttribute('data-course-name') || el.querySelector('.course-name,.kcmc,.title')?.textContent || '').trim();
        const xq = el.getAttribute('data-weekday') || el.getAttribute('data-xq') || '';
        const ks = el.getAttribute('data-start-section') || el.getAttribute('data-ksjc') || '';
        const js = el.getAttribute('data-end-section') || el.getAttribute('data-jsjc') || '';
        const zc = el.getAttribute('data-weeks') || el.getAttribute('data-zcmc') || '';
        const room = (el.getAttribute('data-room') || el.querySelector('.room,.jasmc')?.textContent || '').trim();
        if (title && xq && ks) {
          rows.push({ KCM: title, SKXQ: xq, KSJC: ks, JSJC: js || ks, ZCMC: zc || '1-16周', JASMC: room });
        }
      }
      if (rows.length > 0) return rows;
    } catch { /* ignore */ }
    return null;
  }

  try {
    if (isLoginUrl(location.href) || passwordVisible()) {
      UnixWiseduBridge.postResult(JSON.stringify({
        ok: false,
        needsInteractiveLogin: true,
        message: '请先在官方统一身份认证页完成登录',
        captures: [],
      }));
      return;
    }

    const jobs = [];
    let gotSchedule = false;
    let gotGrades = false;
    let gotExams = false;

    if (includeSchedule) {
      jobs.push((async function () {
        const domRows = scanVisibleTimetable(document, 0);
        if (domRows && domRows.length > 0) {
          gotSchedule = true;
          result.captures.push({
            kind: 'timetable',
            url: location.href,
            status: 200,
            bodyText: JSON.stringify({ datas: { xskcb: { rows: domRows } } }),
          });
          return;
        }
        for (let i = 0; i < timetablePaths.length; i += 1) {
          const hit = await requestJson(timetablePaths[i], { pageSize: '100', pageNumber: '1' }, true);
          if (hit && hasRows(hit.data)) {
            result.captures.push({
              kind: 'timetable',
              url: hit.url,
              status: hit.status,
              bodyText: hit.text.slice(0, 1400000),
            });
            if (countRows(hit.data) > 0) {
              gotSchedule = true;
              return;
            }
          }
        }
      })());
    }

    if (includeAcademic) {
      jobs.push((async function () {
        for (let i = 0; i < gradePaths.length; i += 1) {
          const hit = await requestJson(gradePaths[i], { pageSize: '200', pageNumber: '1' }, false);
          if (hit && hasRows(hit.data)) {
            gotGrades = true;
            result.captures.push({
              kind: 'grades',
              url: hit.url,
              status: hit.status,
              bodyText: hit.text.slice(0, 1400000),
            });
            return;
          }
        }
      })());

      jobs.push((async function () {
        for (let i = 0; i < examPaths.length; i += 1) {
          const hit = await requestJson(examPaths[i], { pageSize: '100', pageNumber: '1' }, false);
          if (hit && hasRows(hit.data)) {
            gotExams = true;
            result.captures.push({
              kind: 'exams',
              url: hit.url,
              status: hit.status,
              bodyText: hit.text.slice(0, 1400000),
            });
            return;
          }
        }
      })());
    }

    await Promise.allSettled(jobs);

    result.ok = gotSchedule || gotGrades || gotExams || result.captures.length > 0;
    if (includeSchedule && !gotSchedule && scheduleError) {
      result.scheduleError = scheduleError;
    }
    if (!result.ok) {
      result.needsInteractiveLogin = expired;
      result.message = expired
        ? 'EHall 会话已过期，请重新完成统一身份认证'
        : '未读取到教务数据' + (scheduleError ? '（' + scheduleError + '）' : '') + '，已保留本地缓存，可直接重试';
    }
    UnixWiseduBridge.postResult(JSON.stringify(result));
  } catch {
    UnixWiseduBridge.postError('金智 EHall 页面解析异常，请打开「我的课表」后重试');
  }
}
