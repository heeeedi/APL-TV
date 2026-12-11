// Integration test of APL TV with APL Launcher, without a screen: APL TV's own page (app/index.html) in
// Chromium, with the Tizen / webOS / Android interfaces replaced by recorders. It checks what APL TV does
// with the launcher's Home request (tab=homekey) and with Back in the player (Settings › Playback ›
// Back Keeps Playing). It does NOT test the launcher's side (APL Overlay, Vetro, LG's Home page, Android's
// Home Button module) nor real playback on the screen (AVPlay): see docs/integration-testing.md.
//
//   cd tools/integration-test
//   npm install                 (once: Playwright)
//   npx playwright install chromium   (once, unless a Chromium is given with APL_CHROMIUM)
//   node run.js                 (Tizen only)
//   node run.js tizen webos android
//   node run.js serve           (only serves the test playlist on port 8088, for the emulator or a screen)
//
// Writes screenshots to tools/integration-test/out/ and exits with 1 when a check fails.
'use strict';
const path = require('path'), fs = require('fs'), http = require('http'), { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const HERE = __dirname;
const APP = pathToFileURL(path.join(HERE, '..', '..', 'app', 'index.html')).href;
const OUT = path.join(HERE, 'out');
const MODES = process.argv.slice(2).filter(m => /^(tizen|webos|android)$/.test(m));
if (!MODES.length) MODES.push('tizen');
fs.mkdirSync(OUT, { recursive: true });

// ---------- a local "IPTV provider": two channels on the same 30 s test stream ----------
function serve(port, host) {
  return new Promise(res => {
    const srv = http.createServer((q, r) => {
      const u = decodeURIComponent(q.url.split('?')[0]);
      r.setHeader('Access-Control-Allow-Origin', '*');
      if (u === '/list.m3u') {
        const base = 'http://' + (q.headers.host || '127.0.0.1:' + srv.address().port);
        r.setHeader('Content-Type', 'audio/x-mpegurl');
        return r.end('#EXTM3U\n' + [1, 2].map(n => `#EXTINF:-1 tvg-id="c${n}" group-title="Test",Test ${n}\n${base}/ch${n}/ch.m3u8`).join('\n') + '\n');
      }
      const f = path.join(HERE, 'media', path.basename(u));
      if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
      r.setHeader('Content-Type', f.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t');
      fs.createReadStream(f).pipe(r);
    });
    srv.listen(port || 0, host || '127.0.0.1', () => res(srv));
  });
}

const results = [];
function check(mode, name, ok, detail) {
  results.push({ ok: !!ok, line: `${ok ? 'PASS' : 'FAIL'}  ${mode.padEnd(7)} ${name}${ok ? '' : '  -> ' + JSON.stringify(detail)}` });
}

async function open(browser, list, prefs) {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  p.errors = []; p.on('pageerror', e => p.errors.push(e.message));
  await p.addInitScript(({ list, prefs }) => {
    localStorage.setItem('apltv.sources', JSON.stringify([{ type: 'm3u', id: 't1', name: 'Test', url: list }]));
    localStorage.setItem('apltv.prefs', JSON.stringify(Object.assign({ setupDone: 1, whoAtStart: false }, prefs)));
  }, { list, prefs });
  await p.goto(APP);
  await p.waitForFunction(() => window.TV && TV.data && TV.data.catalog() && TV.data.catalog().live.chans.length > 0, null, { timeout: 30000 });
  await p.waitForTimeout(2000);
  // close anything open at start (tips, a crash notice)
  await p.evaluate(() => { for (let i = 0; i < 5; i++) { const a = document.getElementById('alert'); if (a && a.classList.contains('is-open')) document.dispatchEvent(new KeyboardEvent('keydown', { keyCode: 27, bubbles: true })); } });
  return p;
}

// The platform as APL TV sees it: what it is handed (the request) and what it calls (recorded in __calls)
async function fakePlatform(p, mode) {
  await p.evaluate((mode) => {
    window.__calls = []; window.__req = [];
    TV.TIZEN = mode === 'tizen'; TV.WEBOS = mode === 'webos'; TV.ANDROID = mode === 'android';
    if (mode === 'tizen') {
      window.tizen = {
        ApplicationControl: function (op, u, m, c, data) { this.operation = op; this.data = data || []; },
        ApplicationControlData: function (k, v) { this.key = k; this.value = v; },
        application: {
          getCurrentApplication: () => ({ getRequestedAppControl: () => ({ appControl: { data: window.__req } }) }),
          launchAppControl: (ctl, id, ok) => { __calls.push({ api: 'launchAppControl', id, data: ctl.data.map(d => d.key + '=' + d.value[0]) }); ok && ok(); },
          launch: (id) => __calls.push({ api: 'launch', id })
        }
      };
    }
    if (mode === 'webos') TV.luna = (uri, params, cb) => { __calls.push({ api: 'luna', uri, params }); cb && cb({}); };
    if (mode === 'android') window.APLAndroid = Object.assign(window.APLAndroid || {}, { request: () => { const r = window.__androidReq || ''; window.__androidReq = ''; return r; }, background: () => __calls.push({ api: 'background' }) });
  }, mode);
}

const LAUNCHER = { tizen: 'APLauncher.Home', webos: 'com.knikt.apllauncher', android: '' };

// A call that brings the launcher to the front, as each platform does it
function toLauncher(mode, calls) {
  if (mode === 'tizen') return calls.some(c => (c.api === 'launchAppControl' && c.id === LAUNCHER.tizen && c.data.includes('SkipReload=Yes')) || (c.api === 'launch' && c.id === LAUNCHER.tizen));
  if (mode === 'webos') return calls.some(c => c.api === 'luna' && /applicationManager\/launch/.test(c.uri) && c.params && c.params.id === LAUNCHER.webos);
  return calls.some(c => c.api === 'background');
}

async function homeTest(browser, list, mode) {
  const p = await open(browser, list, {});
  await fakePlatform(p, mode);
  const home = async () => {
    await p.evaluate(({ mode, back }) => {
      const data = { tab: 'homekey', back };
      if (mode === 'tizen') { window.__req = Object.keys(data).map(k => ({ key: k, value: [data[k]] })); window.dispatchEvent(new Event('appcontrol')); }
      if (mode === 'webos') { data.at = String(Date.now() + Math.random()); document.dispatchEvent(new CustomEvent('webOSRelaunch', { detail: data })); }
      if (mode === 'android') { window.__androidReq = JSON.stringify({ tab: 'homekey' }); window.dispatchEvent(new Event('appcontrol')); }
    }, { mode, back: LAUNCHER[mode] });
    await p.waitForTimeout(1200);
  };
  const state = () => p.evaluate(() => ({
    tab: [...document.querySelectorAll('.view.is-on')].map(v => v.id).join(),
    full: TV.osd.isOpen(), pip: TV.osd.pip.on(), playing: TV.osd.playing(), calls: __calls.splice(0)
  }));
  const video = () => p.evaluate(() => { const v = document.querySelector('video'); return v ? { t: v.currentTime, paused: v.paused } : null; });

  let s;
  await state();
  await home(); s = await state();
  check(mode, 'Home on APL TV\'s start page opens the launcher', toLauncher(mode, s.calls), s);

  await p.evaluate(() => TV.shell.openTab('movies')); await p.waitForTimeout(800); await state();
  await home(); s = await state();
  check(mode, 'Home on the Movies tab goes to APL TV\'s start page, not the launcher', s.tab === 'v-home' && !toLauncher(mode, s.calls), s);

  await p.evaluate(() => TV.shell.openTab('live')); await p.waitForTimeout(800);
  await p.evaluate(() => TV.live.play(TV.data.catalog().live.chans[1])); await p.waitForTimeout(4000);
  s = await state();
  check(mode, 'a channel plays full screen from the Live TV tab', s.full && s.playing, s);
  await home(); s = await state(); await p.screenshot({ path: path.join(OUT, `${mode}-home-from-live-tab.png`) });
  check(mode, 'Home from the Live TV tab: start page, channel keeps playing in the corner', s.tab === 'v-home' && !s.full && s.pip && s.playing && !toLauncher(mode, s.calls), s);
  await p.evaluate(() => TV.osd.pip.end()); await p.waitForTimeout(800); await state();

  await p.evaluate(() => TV.live.play(TV.data.catalog().live.chans[0])); await p.waitForTimeout(4000); await state();
  await home(); s = await state(); await p.screenshot({ path: path.join(OUT, `${mode}-home-video-in-corner.png`) });
  check(mode, 'Home from the player: start page with the channel in the corner', s.tab === 'v-home' && !s.full && s.pip && s.playing && !toLauncher(mode, s.calls), s);
  const v1 = await video(); await p.waitForTimeout(2500); const v2 = await video();
  check(mode, 'the video in the corner keeps running (not paused)', v1 && v2 && !v2.paused && v2.t > v1.t, { v1, v2 });

  await home(); s = await state();
  check(mode, 'a second Home (start page, video in the corner) opens the launcher', toLauncher(mode, s.calls), s);

  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(800); s = await state();
  check(mode, 'the same request read again on coming back does nothing', s.calls.length === 0, s);
  check(mode, 'no page errors (Home)', p.errors.length === 0, p.errors.slice(0, 5));
  await p.close();
}

async function backTest(browser, list, mode, on) {
  const p = await open(browser, list, on ? { backToCorner: true } : {});   // off = never touched: the default
  await p.evaluate((mode) => { TV.TIZEN = mode === 'tizen'; TV.WEBOS = mode === 'webos'; TV.ANDROID = mode === 'android'; }, mode);
  const key = (c) => p.evaluate((c) => document.dispatchEvent(new KeyboardEvent('keydown', { keyCode: c, bubbles: true })), c);
  const st = () => p.evaluate(() => { const all = document.querySelectorAll('.is-focused'), f = all[all.length - 1]; return { full: TV.osd.isOpen(), pip: TV.osd.pip.on(), playing: TV.osd.playing(), tab: document.querySelector('.view.is-on').id, focus: f ? (f.id || f.className) + '|' + (f.textContent || '').trim().slice(0, 30) : '', pref: TV.pref('backToCorner') }; });
  const label = `Back Keeps Playing ${on ? 'ON ' : 'OFF'}:`;
  await p.evaluate(() => TV.live.play(TV.data.catalog().live.chans[0])); await p.waitForTimeout(3500);
  const before = await st();
  if (!on) check(mode, 'Back Keeps Playing is off by default', before.pref === false, before);
  await key(27); await p.waitForTimeout(400);
  let after = await st(); if (after.full) { await key(27); await p.waitForTimeout(600); after = await st(); }   // the bar first, when shown
  if (on) {
    await p.screenshot({ path: path.join(OUT, `${mode}-back-video-in-corner.png`) });
    check(mode, `${label} Back sends the channel into the corner, still playing`, !after.full && after.pip && after.playing, after);
    await key(39); await p.waitForTimeout(400); const moved = await st();
    check(mode, `${label} the menu works beside it (Right moves the focus)`, moved.pip && moved.focus !== after.focus, { after, moved });
    await key(413); await p.waitForTimeout(600); const stopped = await st();
    check(mode, `${label} Stop closes the corner`, !stopped.pip && !stopped.playing, stopped);
  } else {
    check(mode, `${label} Back stops playback as before`, !after.full && !after.pip && !after.playing, after);
  }
  check(mode, `no page errors (${label.slice(0, -1)})`, p.errors.length === 0, p.errors.slice(0, 5));
  await p.close();
}

(async () => {
  if (process.argv.includes('serve')) {   // for the Tizen emulator: the PC is 10.0.2.2 there
    await serve(8088, '0.0.0.0');
    console.log('Playlist: http://10.0.2.2:8088/list.m3u (emulator), http://<this PC>:8088/list.m3u (screen). Ctrl+C stops.');
    return;
  }
  const srv = await serve();
  const list = `http://127.0.0.1:${srv.address().port}/list.m3u`;
  const browser = await chromium.launch(process.env.APL_CHROMIUM ? { executablePath: process.env.APL_CHROMIUM } : {});
  try {
    for (const mode of MODES) {
      await homeTest(browser, list, mode);
      await backTest(browser, list, mode, false);
      await backTest(browser, list, mode, true);
    }
  } catch (e) {
    results.push({ ok: false, line: 'FAIL  ' + (e && e.stack || e) });
  } finally {
    await browser.close(); srv.close();
  }
  for (const r of results) console.log(r.line);
  const failed = results.filter(r => !r.ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed. Screenshots: ${OUT}`);
  process.exit(failed ? 1 : 0);
})();
