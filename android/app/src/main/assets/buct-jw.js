// Loaded by BuctPortalPlugin in the authenticated JWGLXT WebView.
async function collectBuct(base, includeSchedule, includeAcademic) {
  const result = { ok: false, homeProfile: {}, jwNotices: [] };
  let expired = false;
  let scheduleError = '';
  const note = (path, reason) => {
    if (!scheduleError && path.startsWith('kbcx/')) scheduleError = reason;
  };
  const loginPage = text => /<input\b[^>]*type\s*=\s*['"]?password\b|<title[^>]*>[^<]*(?:登录|统一身份认证)/i.test(text);
  const parser = new DOMParser();
  const parse = text => parser.parseFromString(text || '', 'text/html');
  const query = { _search: 'false', nd: String(Date.now()), 'queryModel.showCount': '200',
    'queryModel.currentPage': '1', 'queryModel.sortName': '', 'queryModel.sortOrder': 'asc', time: '0' };

  async function request(path, params, ms = 5500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
      const options = { credentials: 'include', cache: 'no-store', signal: controller.signal };
      if (params) Object.assign(options, { method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: new URLSearchParams(params).toString() });
      const r = await fetch(base + path, options);
      if (r.status === 401 || /\/(?:login(?:_slogin)?(?:\.html)?|users\/sign_in)(?:[?#]|$)/i.test(r.url)) {
        expired = true;
        return null;
      }
      if (!r.ok) { note(path, 'HTTP ' + r.status); return null; }
      const text = (await r.text()).trim();
      if (text.startsWith('<') && loginPage(text) && (params || !/\b(?:xnm|xqm|ajaxForm)\b/.test(text))) {
        expired = true;
        return null;
      }
      if (!params) return text;
      if (text.startsWith('<')) { note(path, '返回网页'); return null; }
      const data = JSON.parse(text);
      if (!data || data.success === false || data.ok === false || data.error) return null;
      return data;
    } catch (error) {
      note(path, error.name === 'AbortError' ? '请求超时' : error.name === 'SyntaxError' ? '响应格式异常' : '网络请求失败');
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  function fields(doc) {
    const form = doc.querySelector('#ajaxForm, form');
    const values = {};
    if (form) for (const input of form.querySelectorAll('input[name],select[name]')) {
      if (input.disabled || /^(submit|button|password|file)$/i.test(input.type)) continue;
      if (/^(radio|checkbox)$/i.test(input.type) && !input.checked) continue;
      values[input.name] = input.value || '';
    }
    return values;
  }

  // Use only the user's visible personal timetable, including same-origin
  // portal frames. Do not scrape unrelated tables or infer missing weeks.
  function openSchedule(doc, depth = 0) {
    if (depth > 3) return null;
    for (const frame of doc.querySelectorAll('iframe')) {
      try {
        if (!frame.getClientRects().length || !frame.contentDocument) continue;
        const found = openSchedule(frame.contentDocument, depth + 1);
        if (found) return found;
      } catch { /* cross-origin frames are outside this portal */ }
    }
    const grid = doc.querySelector('#kbtable, #kbTable, table.kbtable, table#table1');
    if (!grid || !grid.querySelectorAll || !grid.getClientRects().length) return null;
    const list = [];
    for (const cell of grid.querySelectorAll('td[id],td[data-xqj]')) {
      const day = cell.dataset.xqj || cell.id.match(/^([1-7])[-_]\d+$/)?.[1];
      if (!day) continue;
      const blocks = cell.querySelectorAll('.timetable_con, .kbcontent, .timetable_con_text');
      for (const el of blocks) {
        if (el.closest('.timetable_con') && !el.matches('.timetable_con')) continue;
        const field = selector => el.querySelector(selector)?.textContent?.trim() || '';
        const title = field('.title,.kcmc,[title="课程名称"]');
        const text = (el.innerText || el.textContent || '').normalize('NFKC').replace(/\s+/g,'');
        const period = text.match(/(\d{1,2}(?:[-~—至]\d{1,2})?)节/);
        const weeks = text.match(/\d{1,2}(?:[-~—至]\d{1,2})?(?:[,，、]\d{1,2}(?:[-~—至]\d{1,2})?)*周(?:\([单双]\))?(?:[,，、]\d{1,2}(?:[-~—至]\d{1,2})?周(?:\([单双]\))?)*/);
        if (!title || !period || !weeks) continue;
        list.push({ kcmc:title, xqj:day, jcs:period[1], zcd:weeks[0],
          xm:field('[title="教师"],[title="任课教师"],.teacher'),
          cdmc:field('[title="教室"],[title="上课地点"],.place') });
      }
    }
    return list.length ? {doc, list} : null;
  }

  function moduleCode(pattern, fallback) {
    for (const el of document.querySelectorAll('a, [data-gnmkdm]')) {
      if (!pattern.test(el.textContent.trim())) continue;
      const code = [el.getAttribute('data-gnmkdm'), el.id, el.getAttribute('href'), el.getAttribute('onclick')]
        .join(' ').match(/\bN\d{4,9}\b/);
      if (code) return code[0];
    }
    return fallback;
  }

  // The university page replaces Array#filter and #some with index-first
  // callbacks. Keep these checks independent of the page's array helpers.
  function hasRows(p) {
    if (!p) return false;
    for (const list of [p, p.items, p.rows, p.data, p.data?.items, p.data?.rows]) {
      if (Array.isArray(list)) return true;
    }
    return false;
  }
  function scheduleLists(p) {
    const lists = [];
    if (p) for (const list of [p, p.kbList, p.items, p.rows, p.data, p.sjkList, p.data?.kbList, p.data?.items, p.data?.rows]) {
      if (Array.isArray(list)) lists.push(list);
    }
    return lists;
  }
  function passwordVisible() {
    for (const input of document.querySelectorAll('input[type=password]')) {
      if (input.getClientRects().length) return true;
    }
    return false;
  }
  function week(text) {
    const m = String(text || '').match(/(?:当前(?:为|是)?|本学期(?:当前)?|现在(?:是)?|教学周次?[:：])\s*第?\s*(\d{1,2})\s*(?:教学)?周/);
    return m && +m[1] >= 1 && +m[1] <= 24 ? +m[1] : null;
  }

  try {
    if (!location.href.startsWith(base) || passwordVisible()) {
      UnixBuctBridge.postResult(JSON.stringify({ok:false, needsInteractiveLogin:true, message:'请先进入北化教务管理系统'}));
      return;
    }
    const name = document.querySelector('#userName,.user-name,.media-heading')?.textContent?.trim();
    const studentId = document.querySelector('#xh,#studentId,[name="xh"]')?.value?.trim();
    if (name && name.length < 30) result.homeProfile.name = name;
    if (studentId) result.homeProfile.studentId = studentId;
    const kbCode = moduleCode(/^(?:学生|个人)课表查询$/, 'N2151');
    const examCode = moduleCode(/^(?:学生)?考试信息查询$/, 'N358105');
    const visible = includeSchedule ? openSchedule(document) : null;
    const index = visible?.doc || parse(await request('kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=' + kbCode + '&layout=default'));
    const defaults = fields(index);
    if (visible) result.schedulePayload = {kbList:visible.list};
    const now = new Date();
    const xnm = index.querySelector('#xnm,[name=xnm]')?.value || defaults.xnm || String(now.getFullYear() - (now.getMonth() < 7 ? 1 : 0));
    const xqm = index.querySelector('#xqm,[name=xqm]')?.value || defaults.xqm || (now.getMonth() >= 1 && now.getMonth() <= 6 ? '12' : '3');
    const term = { xnm, xqm };
    Object.assign(result, term);
    const jobs = [];
    if (includeSchedule) {
      jobs.push((async () => {
        if (visible) return;
        const paths = [
          ['kbcx/xskbcx_cxXsgrkb.html?gnmkdm=' + kbCode, { ...defaults, ...term, kzlx: 'ck' }],
          ['kbcx/xskbcx_cxXsgrkb.html', term],
          ['kbcx/xskbcx_cxXsKb.html?gnmkdm=' + kbCode, term],
        ];
        for (const [path, args] of paths) {
          const p = await request(path, args);
          const lists = scheduleLists(p);
          if (lists.length) result.schedulePayload = p;
          for (const list of lists) if (list.length) return;
        }
      })());
      jobs.push((async () => {
        result.currentWeek = week(document.body?.innerText) ||
          week(parse(await request('xtgl/index_cxAreaFive.html', null, 3000)).body.textContent);
      })());
    }
    if (includeAcademic) {
      jobs.push((async () => {
        const path = 'kwgl/kscx_cxXsksxxIndex.html';
        const form = fields(parse(await request(path + '?gnmkdm=' + examCode + '&layout=default')));
        const data = await request(path + '?doType=query&gnmkdm=' + examCode, { ...form, ...term, ...query });
        if (hasRows(data)) result.examsPayload = data;
      })());
      jobs.push((async () => {
        for (const endpoint of ['cxDgXscj','cxXsgrcj']) {
          const data = await request('cjcx/cjcx_' + endpoint + '.html?doType=query&gnmkdm=N305005', {xnm:'', xqm:'', sfzgcj:'', ...query});
          if (hasRows(data)) { result.gradesPayload = data; break; }
        }
      })());
      jobs.push((async () => {
        const gpa = parse(await request('xsxy/xsxyqk_cxXsxyqkIndex.html?gnmkdm=N105515&layout=default'));
        const node = gpa.querySelector('a[name="showGpa"]')?.nextElementSibling;
        const match = node?.textContent.match(/([0-4](?:\.\d{1,3})?)/)
          || gpa.body.textContent.match(/(?:GPA|平均学分绩点|平均绩点)\s*[:：）)]*\s*([0-4](?:\.\d{1,3})?)/i);
        if (match) result.officialGpa = Number(match[1]);
      })());
      jobs.push((async () => {
        const data = await request('xtgl/index_cxDbsy.html?doType=query', {...query, 'queryModel.showCount':'20'});
        const rows = data?.items || data?.rows || data?.data;
        if (Array.isArray(rows)) for (const r of rows) {
          const title = String(r.xxbt || r.bt || r.title || r.nr || '').trim();
          if (title) result.jwNotices.push({title, date:r.fbsj || r.cjsj || r.date || '', source:'jwglxt'});
          if (result.jwNotices.length >= 15) break;
        }
      })());
    }
    await Promise.allSettled(jobs);
    if (includeSchedule && !result.schedulePayload && scheduleError) result.scheduleError = scheduleError;
    result.ok = !!(result.schedulePayload || result.gradesPayload || result.examsPayload);
    if (!result.ok) {
      result.needsInteractiveLogin = expired;
      result.message = expired ? '教务会话已过期，请重新登录' : '未读取到教务数据' + (scheduleError ? '（' + scheduleError + '）' : '') + '，可直接重试';
    }
    UnixBuctBridge.postResult(JSON.stringify(result));
  } catch {
    UnixBuctBridge.postError('教务页面格式异常，请从正方教务核对课表');
  }
}
