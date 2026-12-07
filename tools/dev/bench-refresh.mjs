#!/usr/bin/env node
// Where does the time of a catalog refresh go? (download, reading the list, saving, the rest), for a list that changed and for one that did not   node tools/dev/bench-refresh.mjs [--size 200000] [--slow 6]
import { start } from "./serve.mjs";
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
let chromium;
try { ({ chromium } = await import("playwright")); } catch { ({ chromium } = (await import("node:module")).createRequire(import.meta.url)("playwright")); }
const size = parseInt(arg("size", "200000"), 10), slow = parseFloat(arg("slow", "1")), xt = process.argv.includes("--xtream");
const srv = await start({ port: 5195, quiet: true });
const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on("pageerror", (e) => console.log("ERROR:", e.message));
await page.goto(`http://localhost:5195/?scale=1&reset&size=${size}${xt ? "&xtream" : ""}`);
await page.waitForFunction(() => window.__devReady, null, { timeout: 300000 });
const cdp = await page.context().newCDPSession(page);
if (slow > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: slow });
const r = await page.evaluate(async ({ size, xt }) => {
    const t = { fetch: 0, idb: 0, idbCalls: 0 };
    const f = TV.fetchText; TV.fetchText = function () { const a = performance.now(); return f.apply(this, arguments).then((x) => { t.fetch += performance.now() - a; return x; }); };
    const s = TV.idb.set; TV.idb.set = function () { const a = performance.now(); t.idbCalls++; return s.apply(this, arguments).then((x) => { t.idb += performance.now() - a; return x; }); };
    const D = TV.data, runs = {};
    async function run(name, url, user) {
        if (url) D.updateSource("demo", { url });
        if (user) D.updateSource("demo", { user });
        t.fetch = t.idb = t.idbCalls = 0;
        let longest = 0, last = performance.now(), on = true;                // the longest stretch the page was blocked (a key press waits that long)
        (function tick() { const n = performance.now(); longest = Math.max(longest, n - last - 10); last = n; if (on) setTimeout(tick, 10); })();
        const a = performance.now();
        await D.refresh();
        const cat = D.catalog(); runs[name] = { titles: cat.live.chans.length + cat.movies.items.length + cat.series.items.length, index: D.searchReady(), total: performance.now() - a, fetch: t.fetch, idb: t.idb, idbCalls: t.idbCalls, blocked: longest };
        on = false;
    }
    D.prefold(); for (let i = 0; i < 4000 && !D.searchReady(); i++) await new Promise((r) => setTimeout(r, 25));   // the search index is there
    if (xt) {                                                                  // an account: each list (channels, movies, series) is judged by itself
        await run("unchanged");
        await run("channels changed", null, "demo-live");
        await run("movies changed", null, "demo-live-movies");
        await run("unchanged again");
    } else {
        await run("unchanged");
        await run("changed", location.origin + "/demo/playlist.m3u?n=" + (size + 1));   // one title more
        await run("unchanged again");
    }
    const b = performance.now(); D.rebuild(); runs.rebuild = performance.now() - b;
    return runs;
}, { size, xt });
const ms = (x) => Math.round(x) + " ms";
console.log(`${size} titles${slow > 1 ? `, CPU ${slow}x slower` : ""}   (refresh = download + saving + reading the list, merging etc.; "blocked" = the longest time the page did not answer)`);
for (const k of Object.keys(r).filter((k) => k !== "rebuild")) { const x = r[k]; console.log(k.padEnd(18) + "refresh " + ms(x.total).padEnd(9) + "download " + ms(x.fetch).padEnd(8) + "saving " + ms(x.idb).padEnd(8) + "(" + x.idbCalls + " writes)  blocked " + ms(x.blocked) + "  titles " + x.titles + "  search index kept: " + (x.index ? "yes" : "no")); }
console.log("merge in memory alone (rebuild): " + ms(r.rebuild));
await browser.close(); srv.close();
