#!/usr/bin/env node
// Where does the time of a catalog refresh go? (download, reading the list, saving, the rest)   node tools/dev/bench-refresh.mjs [--size 200000] [--slow 6]
import { start } from "./serve.mjs";
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
let chromium;
try { ({ chromium } = await import("playwright")); } catch { ({ chromium } = (await import("node:module")).createRequire(import.meta.url)("playwright")); }
const size = parseInt(arg("size", "200000"), 10), slow = parseFloat(arg("slow", "1"));
const srv = await start({ port: 5195, quiet: true });
const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on("pageerror", (e) => console.log("ERROR:", e.message));
await page.goto(`http://localhost:5195/?scale=1&reset&size=${size}`);
await page.waitForFunction(() => window.__devReady, null, { timeout: 300000 });
const cdp = await page.context().newCDPSession(page);
if (slow > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: slow });
const r = await page.evaluate(async () => {
    const t = { fetch: 0, idb: 0, idbCalls: 0 };
    const f = TV.fetchText; TV.fetchText = function () { const a = performance.now(); return f.apply(this, arguments).then((x) => { t.fetch += performance.now() - a; return x; }); };
    const s = TV.idb.set; TV.idb.set = function () { const a = performance.now(); t.idbCalls++; return s.apply(this, arguments).then((x) => { t.idb += performance.now() - a; return x; }); };
    const D = TV.data, out = {};
    const a = performance.now();
    await D.refresh();                                  // the whole refresh of every playlist, then the merge in memory
    out.total = performance.now() - a;
    const b = performance.now(); D.rebuild(); out.rebuild = performance.now() - b;
    out.fetch = t.fetch; out.idb = t.idb; out.idbCalls = t.idbCalls;
    out.rest = out.total - t.fetch - t.idb - out.rebuild;
    return out;
});
const ms = (x) => Math.round(x) + " ms";
console.log(`${size} titles${slow > 1 ? `, CPU ${slow}x slower` : ""}: refresh ${ms(r.total)}  =  download ${ms(r.fetch)}  +  saving (${r.idbCalls} writes) ${ms(r.idb)}  +  reading the list, merging etc. ${ms(r.rest)}`);
console.log(`merge in memory alone (rebuild): ${ms(r.rebuild)}`);
await browser.close(); srv.close();
