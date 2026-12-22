import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { mergeBuctCourses, parseBuctExamsPayload, parseBuctSchedulePayload } from '../src/services/buctParsers.ts';

const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');
const code = read('android/app/src/main/assets/buct-jw.js');
const base = 'https://jwglxt.buct.edu.cn/jwglxt/';
const row = { kcmc:'模拟课程', xqj:'2', jcs:'0304', zcd:'1-18周', cdmc:'教室一' };

async function collect(kind, academic = true) {
  const calls = [];
  let data;
  const document = { body:{ innerText:'当前第16周', textContent:'' },
    querySelector: selector => selector.startsWith('#xnm') ? {value:'2026'} :
      selector.startsWith('#xqm') ? {value:'3'} : null, querySelectorAll:()=>[] };
  const bridge = {postResult: value => {data = JSON.parse(value)},postError: message => {throw Error(message)}};
  const fetch = async (url, options) => {
    assert.ok(url.startsWith(base));
    const path = url.slice(base.length);
    calls.push(path);
    if (kind === 'expired') return new Response('<html><input type="password"></html>');
    if (kind === 'invalid') return new Response('<html>维护</html>', {status: 500});
    if (path.startsWith('kwgl/') && kind === 'examDown') throw Error('offline');
    if (path.startsWith('cjcx/') && kind === 'gradeDown') throw Error('offline');
    if (path.startsWith('kbcx/') && options.method === 'POST') {
      const form = new URLSearchParams(options.body);
      if (form.get('xnm') !== '2026' || form.get('xqm') !== '3') throw Error('bad term');
      return Response.json(kind === 'portal' ? {kbList:[row]} : {kbList:[],items:[row]});
    }
    if (path.startsWith('kwgl/') && options.method === 'POST') {
      return Response.json({items:[{kcmc:'模拟考试',kssj:'2026-12-22(14:00-16:00)'}]});
    }
    return Response.json({items:[]});
  };
  // Match the callbacks used by the real Zhengfang page, only inside the VM.
  const portal = kind !== 'portal' ? '' : `
    Array.prototype.filter = function(test) {
      const out = [];
      for(let i=0;i<this.length;i++) if(test(i,this[i],this)) out.push(this[i]);
      return out;
    };
    Array.prototype.some = function(test) {
      for(let i=0;i<this.length;i++) if(test(i,this[i],this)) return true;
      return false;
    };
  `;
  await vm.runInNewContext(portal+'('+code+'\n)('+JSON.stringify(base)+',true,'+academic+');', {
    document, location:{href:base+'xtgl/index_initMenu.html'}, UnixBuctBridge:bridge,
    DOMParser:class { parseFromString(){return document} }, URLSearchParams, AbortController,
    setTimeout, clearTimeout, fetch
  });
  return { data, calls };
}

test('BUCT still reads timetable and exam times with index-first portal callbacks', async () => {
  const {data,calls} = await collect('portal');
  assert.equal(data.ok,true);
  assert.equal(parseBuctSchedulePayload(data.schedulePayload).courses.length,1);
  assert.equal(calls.filter(p=>p.includes('cxXsgrkb')).length,1);
  assert.ok(data.gradesPayload);
  const [exam] = parseBuctExamsPayload(data.examsPayload);
  assert.deepEqual([exam.date,exam.startTime,exam.endTime],['2026-12-22','14:00','16:00']);
});

test('BUCT imports independently of grades and exams, requests only timetable when requested', async () => {
  for (const kind of ['normal','examDown','gradeDown']) {
    const {data} = await collect(kind);
    assert.equal(data.ok, true);
    assert.equal(parseBuctSchedulePayload(data.schedulePayload).courses.length, 1);
    assert.equal(!!data.examsPayload,kind !== 'examDown');
    assert.equal(!!data.gradesPayload,kind !== 'gradeDown');
  }
  const {calls,data} = await collect('normal',false);
  assert.ok(calls.every(p=>p.startsWith('kbcx/')));
  assert.equal(data.ok,true);
});
test('BUCT distinguishes login HTML from maintenance and never treats either as success', async () => {
  const expired = await collect('expired');
  const down = await collect('invalid');
  assert.equal(expired.data.ok,false);
  assert.equal(expired.data.needsInteractiveLogin,true);
  assert.equal(down.data.ok,false);
  assert.equal(down.data.needsInteractiveLogin,false);
});
test('BUCT repeated refresh preserves user entries and removes outdated portal entries', () => {
  const original = parseBuctSchedulePayload({data:{kbList:[row]}}).courses;
  const manual = {...original[0],title:'自己添加',id:'manual',tone:'ink'};
  const first = mergeBuctCourses([manual],original);
  assert.equal(first.length,2);
  assert.deepEqual(mergeBuctCourses(first,original),first);
  assert.deepEqual(mergeBuctCourses(first,[]),first);
  const moved = mergeBuctCourses(first,[{...original[0], room:'教室二'}]);
  assert.equal(moved.length,2);
  assert.equal(moved[0].id,'manual');
  assert.equal(moved[1].room,'教室二');
});

test('BUCT retains cached results on error, respects login cancellation, cooldown and session invalidation', async () => {
  let storage;
  const oldWindow = globalThis.window;
  globalThis.window = {localStorage:{getItem:()=>storage, setItem:(_,value)=>{storage=value}}};
  let response;
  globalThis.buctTestBridge = {
    syncJwglxtBundle: async () => response, loginWithCredentials: async () => ({authenticated:false}),
    logout: async () => {}
  };
  try {
    const src = read('src/services/buctPortal.ts')
      .replace(/import .* from '@capacitor\/core';/,'const Capacitor={isNativePlatform:()=>true}; const registerPlugin=()=>globalThis.buctTestBridge;')
      .replace("'./buctParsers'",JSON.stringify(new URL('../src/services/buctParsers.ts',import.meta.url).href));
    const api = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(src)).toString('base64'));
    const options = {includeMeol:false,owner:'guest-local',autoSchedule:true};
    response = (await collect('invalid')).data;
    const stalled = await api.syncAllBuctData(options);
    assert.equal(stalled.snapshot.connected,false);
    assert.equal(stalled.snapshot.awaitingData,true);
    assert.equal(stalled.snapshot.autoAcademic,true);
    assert.equal(stalled.needsInteractiveLogin,false);
    assert.match(stalled.snapshot.scheduleMessage,/HTTP 500/);
    response = (await collect('normal')).data;
    const ok = await api.syncAllBuctData(options);
    assert.equal(ok.courses.length,1);
    assert.equal(ok.snapshot.awaitingData,false);
    assert.equal(ok.snapshot.exams.length,1);
    assert.equal(api.canAutoSyncBuct('guest-local',false),false);
    assert.equal(api.canAutoSyncBuct('other',true),false);
    response = (await collect('examDown')).data;
    const partial = await api.syncAllBuctData(options);
    assert.equal(partial.courses.length,1);
    assert.equal(partial.snapshot.exams.length,1);
    assert.match(partial.snapshot.examMessage,/读取失败/);
    response = (await collect('expired')).data;
    const expired = await api.syncAllBuctData(options);
    assert.equal(expired.snapshot.connected,false);
    assert.equal(expired.snapshot.awaitingData,false);
    assert.equal(expired.snapshot.exams.length,1);
    await assert.rejects(api.loginBuctWithCredentials({username:'demo',password:'unused',networkMode:'direct'}), /未完成/);
    assert.equal(api.loadBuctSnapshot().exams.length,1);
    let finish;
    response = new Promise(resolve => {finish = resolve});
    const pending = api.syncAllBuctData(options);
    await api.logoutBuctPortal();
    finish((await collect('normal')).data);
    await assert.rejects(pending,/取消/);
    assert.equal(api.loadBuctSnapshot().connected,false);
  } finally {
    globalThis.window = oldWindow;
    delete globalThis.buctTestBridge;
  }
});

test('BUCT login waits for explicit confirmation and reuses the WebView on the same account', () => {
  const java = read('android/app/src/main/java/com/zhixiaoyuan/stage3/BuctPortalPlugin.java');
  const interactive = java.slice(java.indexOf('private void openInteractiveWebViewInternal'), java.indexOf('private void scheduleCasAutoFill'));
  const finished = interactive.slice(interactive.indexOf('public void onPageFinished'), interactive.indexOf('doneBtn.setOnClickListener'));
  assert.ok(finished.includes('jwVerified.set(true)'));
  assert.doesNotMatch(finished, /finishSuccess|dialog\.dismiss/);
  assert.match(interactive,/if \(switchingUser\) \{\s*new Thread\(\(\) -> \{\s*clearWebViewCookiesBlocking/);
  assert.match(interactive,/pendingJw = webView/);
  assert.match(java,/reuse \? pendingJw : new WebView/);
  assert.match(java,/silentSsoTried\.compareAndSet/);
});
