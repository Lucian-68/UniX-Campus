// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 moming-Q (https://github.com/moming-Q/UniX-Campus)
// Loaded by NwpuPortalPlugin inside an authenticated jwxt.nwpu.edu.cn WebView.
// Avoids Array.prototype.filter/some so legacy university scripts that monkey-patch
// prototype callbacks cannot break data collection.
async function collectNwpuJwxt(config) {
  const token = String((config && config.token) || '');

  function hasVisiblePasswordInput(html) {
    return /<input\b[^>]*type\s*=\s*['"]?password\b/i.test(String(html || ''));
  }

  function isLoginUrl(url) {
    return /uis\.nwpu\.edu\.cn|\/cas\/login|\/authserver\/login|\/sso-login(?:\?|$)/i.test(String(url || ''));
  }

  function isLoginHtml(html) {
    const s = String(html || '');
    return hasVisiblePasswordInput(s) && /统一身份认证|统一认证|翱翔门户|登录|cas/i.test(s);
  }

  let authExpired = false;

  async function req(u, expectJson, timeoutMs) {
    const ms = timeoutMs || 8000;
    const h = expectJson ? { Accept: 'application/json' } : {};
    if (token) {
      h['x-id-token'] = token;
      h['x-cas-token'] = token;
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(function () {
          try {
            controller.abort();
          } catch (e) {}
        }, ms)
      : null;
    try {
      const fetchOpts = { credentials: 'include', cache: 'no-store', headers: h };
      if (controller) fetchOpts.signal = controller.signal;
      const r = await fetch(u, fetchOpts);
      if (r.status === 401 || isLoginUrl(r.url)) {
        authExpired = true;
        throw new Error('HTTP ' + r.status + ' auth_required');
      }
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + u);
      if (expectJson) return await r.json();
      const text = await r.text();
      if (isLoginHtml(text)) {
        authExpired = true;
        throw new Error('auth_required_html');
      }
      return text;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  function extractSem(html) {
    const m = String(html || '').match(
      /(?:var|const|let)\s+semesters\s*=\s*JSON\.parse\(\s*'([\s\S]*?)'\s*\)/
    );
    if (!m) return [];
    const inner = m[1].replace(/\\'/g, "'");
    try {
      return JSON.parse(JSON.parse('"' + inner + '"'));
    } catch (e) {
      try {
        return JSON.parse(inner);
      } catch (e2) {
        return [];
      }
    }
  }

  function extractSid(html) {
    const s = String(html || '');
    const h =
      s.match(/id=["']studentId["'][^>]*value=["']([^"']+)["']/i) ||
      s.match(/value=["']([^"']+)["'][^>]*id=["']studentId["']/i);
    if (h && h[1]) return h[1];
    const v = s.match(/(?:var|const|let)\s+studentId\s*=\s*["']?([^;"'\s]+)["']?\s*;/);
    return v && v[1] ? v[1] : '';
  }

  function extractStudentInfoKv(html) {
    const out = {};
    try {
      const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
      const cells = doc.querySelectorAll('th,td,dt,dd,label,span');
      for (let i = 0; i < cells.length - 1; i += 1) {
        const k = String(cells[i].textContent || '').replace(/[：:\s]+/g, '').trim();
        if (/^(姓名|学号|院系|学院|所在院系|专业|班级|行政班|校区|年级)$/.test(k)) {
          const v = String(cells[i + 1].textContent || '').replace(/\s+/g, ' ').trim();
          if (v && v.length < 48 && !out[k]) out[k] = v;
        }
      }
    } catch (e) {}
    return out;
  }

  function cleanText(raw) {
    return String(raw || '').replace(/\s+/g, ' ').trim();
  }

  function parseDateTimeFields(rawTime) {
    const s = cleanText(rawTime).replace(/：/g, ':').replace(/[（(]周[一二三四五六日天][)）]/g, ' ');
    let date = '';
    const dm = s.match(/(\d{4})\s*[-/年.]\s*(\d{1,2})\s*[-/月.]\s*(\d{1,2})\s*日?/);
    if (dm) {
      date =
        dm[1] +
        '-' +
        String(dm[2]).padStart(2, '0') +
        '-' +
        String(dm[3]).padStart(2, '0');
    }
    let startTime = '';
    let endTime = '';
    const rm = s.match(/(\d{1,2}:\d{2})(?::\d{2})?\s*(?:~|～|-|–|—|至)\s*(\d{1,2}:\d{2})(?::\d{2})?/);
    if (rm) {
      startTime = rm[1].length === 4 ? '0' + rm[1] : rm[1];
      endTime = rm[2].length === 4 ? '0' + rm[2] : rm[2];
    } else {
      const sm = s.match(/(?:^|\s)(\d{1,2}:\d{2})(?::\d{2})?(?:\s|$)/);
      if (sm) {
        startTime = sm[1].length === 4 ? '0' + sm[1] : sm[1];
      }
    }
    return { date: date, startTime: startTime, endTime: endTime };
  }

  function isPlaceholderText(text) {
    const t = cleanText(text);
    return !t || /^(暂无|没有|无记录|无数据|无考试|暂未安排|序号|课程名称|考试名称)/.test(t);
  }

  function isTimeLike(text) {
    const t = cleanText(text);
    return /\d{4}\s*[-/年.]\s*\d{1,2}\s*[-/月.]\s*\d{1,2}|\d{1,2}[:：]\d{2}|待定|未安排|另行通知/.test(t);
  }

  function pushExamDedup(target, seenMap, candidate) {
    if (!candidate || isPlaceholderText(candidate.name)) return;
    const name = cleanText(candidate.name);
    const type = cleanText(candidate.type) || '考试';
    const rawTime = cleanText(candidate.originalTime || candidate.rawTime || '');
    const date = cleanText(candidate.date || '');
    const startTime = cleanText(candidate.startTime || '');
    const endTime = cleanText(candidate.endTime || '');
    const location = cleanText(candidate.location || '');
    const seat = cleanText(candidate.seat || '');
    const key = [name, type, date || rawTime || 'pending', startTime, location].join('|').toLowerCase();
    if (seenMap[key]) return;
    seenMap[key] = true;
    target.push({
      name: name,
      type: type,
      date: date,
      startTime: startTime,
      endTime: endTime,
      originalTime: rawTime,
      location: location,
      seat: seat,
      finished: Boolean(candidate.finished),
    });
  }

  function extractEmbeddedExamJson(html, out, seenMap) {
    const s = String(html || '');
    const re = /(?:var|const|let)\s+(?:examTakes|studentExamTakes|exams|examList)\s*=\s*(?:JSON\.parse\(\s*'([\s\S]*?)'\s*\)|(\[[\s\S]*?\])\s*;)/gi;
    let m;
    while ((m = re.exec(s)) !== null) {
      let arr = null;
      try {
        if (m[1]) {
          arr = JSON.parse(JSON.parse('"' + m[1].replace(/\\'/g, "'") + '"'));
        } else if (m[2]) {
          arr = JSON.parse(m[2]);
        }
      } catch (e) {
        arr = null;
      }
      if (!Array.isArray(arr)) continue;
      for (let i = 0; i < arr.length; i += 1) {
        const it = arr[i];
        if (!it || typeof it !== 'object') continue;
        const name =
          (it.course && (it.course.nameZh || it.course.name)) ||
          it.courseName ||
          it.nameZh ||
          it.name ||
          '';
        const type =
          (it.examType && (it.examType.nameZh || it.examType.name)) ||
          it.examTypeName ||
          it.type ||
          '考试';
        const rawTime =
          it.examTime ||
          it.time ||
          (it.date ? String(it.date) + ' ' + String(it.startTime || '') + (it.endTime ? '~' + String(it.endTime) : '') : '') ||
          '';
        const parsed = parseDateTimeFields(rawTime);
        const locParts = [];
        const locFields = [it.campus, it.building, it.room, it.examRoom, it.location];
        for (let j = 0; j < locFields.length; j += 1) {
          const v = locFields[j];
          const txt = v && typeof v === 'object' ? (v.nameZh || v.name || '') : String(v || '');
          if (cleanText(txt)) locParts.push(cleanText(txt));
        }
        const seat = String(it.seatNo || it.seat || '').trim();
        pushExamDedup(out, seenMap, {
          name: name,
          type: type,
          date: it.date ? String(it.date).slice(0, 10) : parsed.date,
          startTime: it.startTime || parsed.startTime,
          endTime: it.endTime || parsed.endTime,
          originalTime: rawTime,
          location: locParts.join(' '),
          seat: seat,
          finished: Boolean(it.finished),
        });
      }
    }
  }

  function parseExamRowElement(tr, out, seenMap) {
    const fullRowText = cleanText(tr.textContent);
    if (!fullRowText || /^(暂无|没有|当前学期暂无|未查询到)/.test(fullRowText)) return;
    if (tr.querySelectorAll && tr.querySelectorAll('th').length > 0 && tr.querySelectorAll('td').length === 0) {
      return;
    }

    const te = tr.querySelector ? tr.querySelector('.time') : null;
    const tds = tr.querySelectorAll ? tr.querySelectorAll('td') : [];

    // Raw time discovery: prefer `.time`, else any td matching date/clock/pending
    let rawTime = te ? cleanText(te.textContent) : '';
    let timeCellIdx = -1;
    if (!rawTime) {
      for (let i = 0; i < tds.length; i += 1) {
        const txt = cleanText(tds[i].textContent);
        if (isTimeLike(txt)) {
          rawTime = txt;
          timeCellIdx = i;
          break;
        }
      }
    }
    const parsedTime = parseDateTimeFields(rawTime);

    // Course name & exam type discovery (compatible with td>span, plain td text, and varied columns)
    let name = '';
    let type = '';
    const tagEl = tr.querySelector ? tr.querySelector('.tag-span, .badge, .exam-type') : null;
    if (tagEl) type = cleanText(tagEl.textContent);

    const secondTd = tds.length >= 2 ? tds[1] : (tds.length === 1 ? tds[0] : null);
    if (secondTd && timeCellIdx !== 1) {
      const spanEl = secondTd.querySelector ? secondTd.querySelector('span:not(.tag-span):not(.badge):not(.exam-type)') : null;
      if (spanEl) name = cleanText(spanEl.textContent);
      if (!name) {
        const rawTd = cleanText(secondTd.textContent);
        name = type ? cleanText(rawTd.replace(type, '')) : rawTd;
      }
    }
    if ((!name || isTimeLike(name)) && tds.length >= 1 && timeCellIdx !== 0) {
      const firstRaw = cleanText(tds[0].textContent);
      if (firstRaw && !/^\d+$/.test(firstRaw) && !isTimeLike(firstRaw)) {
        name = type ? cleanText(firstRaw.replace(type, '')) : firstRaw;
      }
    }
    // Strip trailing exam tag if accidentally glued to name
    if (type && name.length > type.length && name.indexOf(type) !== -1) {
      name = cleanText(name.replace(type, ''));
    }

    // Location & seat discovery
    const locParts = [];
    let seat = '';
    if (te && te.parentElement && te.parentElement.querySelectorAll) {
      const extraSpans = te.parentElement.querySelectorAll('div:not(.time) span');
      for (let i = 0; i < extraSpans.length; i += 1) {
        const st = cleanText(extraSpans[i].textContent);
        if (st && st !== type) locParts.push(st);
      }
    }
    if (locParts.length === 0) {
      for (let i = 0; i < tds.length; i += 1) {
        if (i === timeCellIdx) continue;
        const txt = cleanText(tds[i].textContent);
        if (!txt || txt === name || txt === type) continue;
        if (/考场|校区|楼|教室|馆|室|座位|\b[A-Z]\d{2,4}\b/.test(txt)) {
          locParts.push(txt);
        }
      }
    }
    const joinedLoc = locParts.join(' ');
    const seatMatch = joinedLoc.match(/座位[号：:\s]*([A-Za-z0-9-]+)/);
    if (seatMatch && seatMatch[1]) seat = seatMatch[1];

    const finished =
      (tr.classList && tr.classList.contains('finished')) || /已结束|已考完/.test(fullRowText);

    pushExamDedup(out, seenMap, {
      name: name,
      type: type || '考试',
      date: parsedTime.date,
      startTime: parsedTime.startTime,
      endTime: parsedTime.endTime,
      originalTime: rawTime,
      location: joinedLoc,
      seat: seat,
      finished: finished,
    });
  }

  function parseExamCardElement(card, out, seenMap) {
    const text = cleanText(card.textContent);
    if (!text || isPlaceholderText(text)) return;
    const titleEl = card.querySelector ? card.querySelector('.title, .course-name, h3, h4, strong, span') : null;
    const tagEl = card.querySelector ? card.querySelector('.tag-span, .badge, .exam-type') : null;
    const timeEl = card.querySelector ? card.querySelector('.time, .exam-time') : null;
    const locEl = card.querySelector ? card.querySelector('.location, .room, .exam-room') : null;
    const name = cleanText(titleEl ? titleEl.textContent : '');
    const type = cleanText(tagEl ? tagEl.textContent : '') || '考试';
    const rawTime = cleanText(timeEl ? timeEl.textContent : '') || (isTimeLike(text) ? text : '');
    const parsedTime = parseDateTimeFields(rawTime);
    const location = cleanText(locEl ? locEl.textContent : '');
    const finished =
      (card.classList && card.classList.contains('finished')) || /已结束|已考完/.test(text);
    pushExamDedup(out, seenMap, {
      name: name,
      type: type,
      date: parsedTime.date,
      startTime: parsedTime.startTime,
      endTime: parsedTime.endTime,
      originalTime: rawTime,
      location: location,
      finished: finished,
    });
  }

  function parseExamHtmlDocument(html, out, seenMap) {
    extractEmbeddedExamJson(html, out, seenMap);
    try {
      const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
      const primaryRows = doc.querySelectorAll('#exams tbody tr');
      for (let i = 0; i < primaryRows.length; i += 1) {
        parseExamRowElement(primaryRows[i], out, seenMap);
      }
      const allRows = doc.querySelectorAll('table tbody tr');
      for (let i = 0; i < allRows.length; i += 1) {
        parseExamRowElement(allRows[i], out, seenMap);
      }
      const cards = doc.querySelectorAll('.exam-item, .exam-card');
      for (let i = 0; i < cards.length; i += 1) {
        parseExamCardElement(cards[i], out, seenMap);
      }
    } catch (e) {}
  }

  function sortSemestersAndPick(sems) {
    const valid = [];
    for (let i = 0; i < sems.length; i += 1) {
      const s = sems[i];
      if (s && /^\d{4}-\d{2}-\d{2}$/.test(String(s.startDate || ''))) valid.push(s);
    }
    valid.sort(function (a, b) {
      return String(a.startDate).localeCompare(String(b.startDate));
    });
    const today = new Date().toISOString().slice(0, 10);
    let chosen = null;
    for (let i = 0; i < valid.length; i += 1) {
      const s = valid[i];
      if (s.startDate <= today && (!s.endDate || today <= s.endDate)) {
        chosen = s;
        break;
      }
    }
    if (!chosen) {
      for (let i = 0; i < valid.length; i += 1) {
        if (valid[i].startDate > today) {
          chosen = valid[i];
          break;
        }
      }
    }
    if (!chosen && valid.length > 0) chosen = valid[valid.length - 1];
    return chosen;
  }

  try {
    let accountInfo = null;
    try {
      accountInfo = await req('/student/home/get-account-login-info', true);
    } catch (e) {}
    let stdInfo = null;
    try {
      stdInfo = await req('/student/for-std/student-portrait/getStdInfo', true);
    } catch (e) {}

    const sheetHtml = await req('/student/for-std/grade/sheet/', false);
    const sid =
      extractSid(sheetHtml) ||
      (stdInfo && stdInfo.student && String(stdInfo.student.id || '')) ||
      '';
    if (!sid) {
      if (authExpired) {
        return { phase: 'needs_login', message: '教务统一认证会话已过期，请使用官方网页登录' };
      }
      throw new Error('未获取到教务学生 ID');
    }

    let studentInfoKv = {};
    try {
      const siHtml = await req('/student/for-std/student-info/info/' + encodeURIComponent(sid), false);
      studentInfoKv = extractStudentInfoKv(siHtml);
    } catch (e) {}

    const semesters = extractSem(sheetHtml);
    const gradeResponses = [];
    for (let i = 0; i < semesters.length; i += 4) {
      const batch = [];
      for (let j = i; j < Math.min(semesters.length, i + 4); j += 1) {
        if (semesters[j] && semesters[j].id) batch.push(semesters[j]);
      }
      const arr = await Promise.all(
        batch.map(function (sem) {
          return req(
            '/student/for-std/grade/sheet/info/' +
              encodeURIComponent(sid) +
              '?semester=' +
              encodeURIComponent(sem.id),
            true
          ).catch(function () {
            return null;
          });
        })
      );
      for (let k = 0; k < arr.length; k += 1) {
        if (arr[k]) gradeResponses.push(arr[k]);
      }
    }

    let gpaResponse = null;
    try {
      gpaResponse = await req(
        '/student/for-std/student-portrait/getMyGpa?studentAssoc=' + encodeURIComponent(sid),
        true
      );
    } catch (e) {}
    let rankResponse = null;
    try {
      rankResponse = await req(
        '/student/for-std/student-portrait/getMyGradesByProgram?studentAssoc=' + encodeURIComponent(sid),
        true
      );
    } catch (e) {}

    // Course table & active semester discovery first so exam-arrange can also query chosen semester
    let scheduleSemester = null;
    let schedulePrintData = null;
    let chosen = null;
    try {
      const ctHtml = await req('/student/for-std/course-table', false);
      chosen = sortSemestersAndPick(extractSem(ctHtml));
      if (chosen) {
        scheduleSemester = chosen;
        try {
          scheduleSemester = await req('/student/ws/semester/get/' + encodeURIComponent(chosen.id), true);
        } catch (e) {}
        schedulePrintData = await req(
          '/student/for-std/course-table/semester/' +
            encodeURIComponent(chosen.id) +
            '/print-data/' +
            encodeURIComponent(sid),
          true
        );
      }
    } catch (e) {}

    // Multi-source exam harvesting (default page + explicit active semester + fallback index page)
    const examRows = [];
    const examSeen = {};
    let examFetchOk = false;
    let examSemesters = [];

    try {
      const examHtml = await req('/student/for-std/exam-arrange/info/' + encodeURIComponent(sid), false);
      examFetchOk = true;
      examSemesters = extractSem(examHtml);
      parseExamHtmlDocument(examHtml, examRows, examSeen);
    } catch (e) {}

    const examTargetSem = (chosen && chosen.id) ? chosen : sortSemestersAndPick(examSemesters);
    if (examTargetSem && examTargetSem.id) {
      try {
        const semExamHtml = await req(
          '/student/for-std/exam-arrange/info/' +
            encodeURIComponent(sid) +
            '?semester=' +
            encodeURIComponent(examTargetSem.id),
          false
        );
        examFetchOk = true;
        parseExamHtmlDocument(semExamHtml, examRows, examSeen);
      } catch (e) {}
    }

    if (examRows.length === 0) {
      try {
        const fallbackExamHtml = await req('/student/for-std/exam-arrange', false);
        examFetchOk = true;
        parseExamHtmlDocument(fallbackExamHtml, examRows, examSeen);
      } catch (e) {}
    }

    if (!examFetchOk && !schedulePrintData && gradeResponses.length === 0 && authExpired) {
      return { phase: 'needs_login', message: '教务统一认证会话已过期，请使用官方网页登录' };
    }

    return {
      phase: 'done',
      studentId: sid,
      accountInfo: accountInfo,
      stdInfo: stdInfo,
      studentInfoKv: studentInfoKv,
      gradeResponses: gradeResponses,
      gpaResponse: gpaResponse,
      rankResponse: rankResponse,
      examRows: examRows,
      examFetchOk: examFetchOk,
      scheduleSemester: scheduleSemester,
      schedulePrintData: schedulePrintData,
    };
  } catch (err) {
    if (authExpired) {
      return { phase: 'needs_login', message: '教务统一认证会话已过期，请使用官方网页登录' };
    }
    return { phase: 'error', message: String((err && err.message) || err || '教务采集失败') };
  }
}
