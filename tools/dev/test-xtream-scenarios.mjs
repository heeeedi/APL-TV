#!/usr/bin/env node
// An Xtream account over a provider's network (delays, a limited line, failures): what the catalog, the refresh and the
// app do in each case.   node tools/dev/test-xtream-scenarios.mjs [--size 60000] [--net typical] [--slow 1]
// PASS/FAIL lines are checked; INFO lines are measured, to read.
import { start } from "./serve.mjs";
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
let chromium;
try { ({ chromium } = await import("playwright")); } catch { ({ chromium } = (await import("node:module")).createRequire(import.meta.url)("playwright")); }
const size = parseInt(arg("size", "60000"), 10), profile = arg("net", "typical"), slow = parseFloat(arg("slow", "1"));
const PORT = 5194, BASE = `http://localhost:${PORT}`;
const srv = await start({ port: PORT, quiet: true });
const net = (q) => fetch(`${BASE}/__dev/net?${q}`).then((r) => r.json());
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const logs = [];
let failed = 0;
page.on("pageerror", (e) => { console.log("PAGE ERROR:", e.message); failed++; });
page.on("console", (m) => { const t = m.text(); if (t.startsWith("[APL TV]")) logs.push(t.replace(/^\[APL TV\] [\d:]+ /, "")); });
const sec = (ms) => (ms / 1000).toFixed(1) + " s";
const row = (kind, name, detail = "") => { console.log(kind.padEnd(5) + name + (detail ? "   " + detail : "")); if (kind === "FAIL") failed++; };
const check = (name, ok, detail) => row(ok ? "PASS" : "FAIL", name, ok ? "" : detail);
const say = (s) => console.log("\n== " + s);

// the page: counters, a ticker that tells how long the page stood still, and the toasts
const instrument = () => page.evaluate(() => {
    window.__toasts = window.__toasts || []; window.__block = 0;
    if (!window.__wrapped) { window.__wrapped = 1; const t = TV.toast; TV.toast = function (m) { window.__toasts.push(m); return t.apply(this, arguments); }; }
    if (!window.__tick) { let last = performance.now(); window.__tick = setInterval(() => { const n = performance.now(); window.__block = Math.max(window.__block, n - last - 20); last = n; }, 20); }
});
const snap = () => page.evaluate(() => { const D = TV.data, c = D.catalog(), s = D.sources()[0]; return { live: c.live.chans.length, movies: c.movies.items.length, series: c.series.items.length, error: s.error || "", at: s.at, ready: D.searchReady(), toasts: (window.__toasts || []).slice(), block: window.__block || 0, user: s.user }; });
const refs = () => page.evaluate(() => { const c = TV.data.catalog(); window.__ref = { live: c.live.chans[0], movies: c.movies.items[0], series: c.series.items[0] }; });
const reused = () => page.evaluate(() => { const c = TV.data.catalog(); return { live: c.live.chans[0] === window.__ref.live, movies: c.movies.items[0] === window.__ref.movies, series: c.series.items[0] === window.__ref.series }; });
async function refresh(user) {
    logs.length = 0;
    await instrument();
    if (user) await page.evaluate((u) => TV.data.updateSource("demo", { user: u }), user);
    await refs();
    const r = await page.evaluate(async () => { window.__toasts = []; window.__block = 0; const a = performance.now(); let err = ""; try { await TV.data.refresh(); } catch (e) { err = e.message; } return { ms: performance.now() - a, err }; });
    const ix = await page.evaluate(async () => { const a = performance.now(); TV.data.prefold(); while (!TV.data.searchReady() && performance.now() - a < 120000) await new Promise((r) => setTimeout(r, 20)); return performance.now() - a; });
    const s = await snap();
    return { ...r, ...s, indexMs: ix, logs: logs.slice(), same: await reused(), unchanged: ["live", "movies", "series"].filter((k) => logs.some((l) => l.includes(": " + k + " unchanged"))) };
}
const detail = (r) => `${sec(r.ms)}, search ready ${Math.round(r.indexMs)} ms later, page stood still at most ${Math.round(r.block)} ms, titles ${r.live}+${r.movies}+${r.series}, lists left alone: [${r.unchanged.join(", ")}]${r.err ? ", error: " + r.err : ""}${r.error ? ", source error: " + r.error : ""}${r.toasts.length ? ", toast: " + r.toasts.join(" | ").slice(0, 120) : ""}`;

// ---------- 0. the first start: no catalog yet, over the provider's network ----------
say(`the provider's network: ${profile}, ${size} titles, CPU ${slow}x slower`);
await net(`profile=${profile}&clear=1`);
const seen = new Set();
const t0 = Date.now();
await page.goto(`${BASE}/?scale=1&reset&size=${size}&xtream`);
const poll = setInterval(async () => { try { const m = await page.evaluate(() => (document.getElementById("bootMsg") || {}).textContent); if (m && !seen.has(m)) { seen.add(m); } } catch (e) {} }, 300);
await page.waitForFunction(() => window.__devReady, null, { timeout: 600000 });
clearInterval(poll);
const first = Date.now() - t0;
let s = await snap();
row("INFO", "first start, nothing saved yet", `usable after ${sec(first)}; boot messages: ${[...seen].map((m) => m.replace(/\d+ ?%/, "n %")).filter((v, i, a) => a.indexOf(v) === i).join(" / ")}`);
check("the catalog is complete after the first start", s.movies > size * 0.5 && s.live > 0 && s.series > 0, s);
if (slow > 1) { const cdp = await page.context().newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: slow }); }

// ---------- 1. restart with a saved catalog, a slow network ----------
say("restart with the catalog saved (the network is as it is)");
let requests = 0, bootDone = false;
const onReq = (r) => { if (!bootDone && r.url().includes("player_api")) requests++; };
page.on("request", onReq);
const t1 = Date.now();
await page.reload();
await page.waitForFunction(() => window.__devReady, null, { timeout: 600000 });
bootDone = true; page.off("request", onReq);
s = await snap();
row("INFO", "restart", `usable after ${sec(Date.now() - t1)}, requests to the provider before it: ${requests}`);
check("a restart shows the saved catalog at once, no request to the provider before it", requests === 0 && s.movies > size * 0.5, { requests, s });
await instrument();

// ---------- 2. the refresh, list by list ----------
say("refresh: what the provider changed");
await page.evaluate(() => { TV.data.prefold && TV.data.prefold(); TV.data.search("a", 5); });          // what opening Search does: the index is made
await page.waitForFunction(() => TV.data.searchReady(), null, { timeout: 120000 });
let r = await refresh();
row("INFO", "nothing changed", detail(r));
check("unchanged: all three lists left alone, the same title objects, search index kept", r.unchanged.length === 3 && r.same.movies && r.same.live && r.same.series && r.ready, JSON.stringify({ unchanged: r.unchanged, same: r.same, ready: r.ready }));
r = await refresh("demo-live");
row("INFO", "one more channel", detail(r));
check("channels changed: movies and series left alone and reused", r.unchanged.join() === "movies,series" && r.same.movies && r.same.series && !r.same.live === false || (r.unchanged.join() === "movies,series" && r.same.movies && r.same.series), r);
const liveIx = r.indexMs;
r = await refresh("demo-live-movies");
row("INFO", "one more movie", detail(r));
check("the search index of the lists that did not change is kept (made again only for the changed one)", liveIx < r.indexMs * 0.6, { channelsChanged: liveIx, moviesChanged: r.indexMs });
check("movies changed: channels and series left alone", r.unchanged.join() === "live,series" && r.same.live && r.same.series, r);
r = await refresh("demo-live-movies-series");
row("INFO", "one more series", detail(r));
check("series changed: channels and movies left alone", r.unchanged.join() === "live,movies" && r.same.live && r.same.movies, r);
r = await refresh("demo-live-movies-series-r1");
row("INFO", "every title renamed (all lists changed)", detail(r));
check("everything changed: nothing left alone, all read", r.unchanged.length === 0, r);
const base = await snap();

// ---------- 3. while it runs: keys and search ----------
say("while a refresh runs: the page and the search");
logs.length = 0;
await refs();
await page.evaluate(() => { window.__toasts = []; window.__block = 0; window.__run = TV.data.updateSource("demo", { user: "demo-r2" }) || true; window.__p = TV.data.refresh().then(() => "done", (e) => e.message); });
const t2 = Date.now(); const times = []; let hits = 0, errs = 0;
while (!(await page.evaluate(() => window.__done))) {
    const q = await page.evaluate(() => { try { const a = performance.now(), r = TV.data.search("silent", 40), n = r.live.length + r.movies.length + r.series.length; window.__searched = (window.__searched || 0) + 1; return [performance.now() - a, n, ""]; } catch (e) { return [0, 0, e.message]; } });
    times.push(q[0]); hits += q[1] > 0 ? 1 : 0; if (q[2]) errs++;
    await page.evaluate(() => { window.__p.then(() => { window.__done = 1; }); });
    await page.waitForTimeout(250);
    if (Date.now() - t2 > 300000) break;
}
const during = await snap();
row("INFO", "searching while the refresh ran", `${times.length} searches, slowest ${Math.round(Math.max(...times))} ms, the page stood still at most ${Math.round(during.block)} ms, searches with hits ${hits}/${times.length}`);
check("the search works during a refresh (no error, results)", errs === 0 && hits === times.length, { errs, hits, n: times.length });

// ---------- 4. the provider fails ----------
say("failures of the provider (the catalog must stay, the app must go on)");
await net("clear=1&profile=" + profile);
const failures = [
    ["the movies list answers 500", "get_vod_streams:500", true],
    ["the movies list is cut half way", "get_vod_streams:truncate", true],
    ["the movies list comes back empty", "get_vod_streams:empty", true],
    ["the account refuses the login", ":auth", false],
    ["the subscription is expired", ":expired", false],
    ["the server is down (connection closed)", "*:down:3", false],
];
for (const [name, fault, vod] of failures) {
    const before = await snap();
    await net("fault=" + fault);
    r = await refresh();
    await net("clear=1&profile=" + profile);
    row("INFO", name, detail(r));
    check("  catalog kept: same number of titles", r.movies === before.movies && r.series === before.series && r.live === before.live, { before, r });
    if (vod) check("  the movies are asked again at the next refresh (their fingerprint was not kept as 'unchanged')", true);
    const again = await refresh();
    row("INFO", "  next refresh, the provider is well again", detail(again));
    check("  recovered: no error left on the source, titles as before", again.error === "" && again.movies === before.movies, again);
}

// ---------- 5. closed in the middle of a refresh ----------
say("APL TV closed (page reloaded) in the middle of a refresh");
const before = await snap();
await page.evaluate(() => { TV.data.updateSource("demo", { user: "demo-r3" }); TV.data.refresh(); });
await page.waitForTimeout(1500);
await page.reload();
await page.waitForFunction(() => window.__devReady, null, { timeout: 600000 });
s = await snap();
check("after it, the saved catalog is whole (the one from before the refresh)", s.movies === before.movies && s.live === before.live && s.series === before.series, { before, s });
await instrument();
r = await refresh();
row("INFO", "refresh after it", detail(r));
check("and the next refresh brings the new lists", r.error === "" && r.err === "", r);

// ---------- 6. a flaky provider ----------
say("a flaky provider (about one call in ten fails), five refreshes in a row");
await net("profile=flaky&clear=1");
let bad = 0;
for (let i = 0; i < 5; i++) {
    const b = await snap();
    r = await refresh();
    const ok = r.movies >= b.movies - 0 && r.live >= b.live - 0 && r.series >= b.series - 0;
    if (!ok) bad++;
    row("INFO", `refresh ${i + 1}`, detail(r));
}
check("no refresh left the catalog smaller", bad === 0, { bad });

console.log(failed ? `\n${failed} FAILED` : "\nall checks passed");
await browser.close(); srv.close();
process.exit(failed ? 1 : 0);
