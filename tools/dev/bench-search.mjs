#!/usr/bin/env node
// How fast is the search on a big catalog? Runs D.search for typical queries in the browser (Chromium via Playwright).
//   node tools/dev/bench-search.mjs [--size 200000] [--slow 6]      --slow 6 = a CPU six times slower (a TV's)
import { start } from "./serve.mjs";
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
let chromium;
try { ({ chromium } = await import("playwright")); } catch { ({ chromium } = (await import("node:module")).createRequire(import.meta.url)("playwright")); }
const size = parseInt(arg("size", "200000"), 10), slow = parseFloat(arg("slow", "1"));
const srv = await start({ port: 5197, quiet: true });
const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on("pageerror", (e) => console.log("ERROR:", e.message));
const t0 = Date.now();
await page.goto(`http://localhost:5197/?scale=1&reset&size=${size}`);
await page.waitForFunction(() => window.__devReady, null, { timeout: 300000 });
console.log(`catalog of ${size} titles ready after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const cdp = await page.context().newCDPSession(page);
if (slow > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: slow });
const res = await page.evaluate(async () => {
    const D = TV.data, cat = D.catalog(), out = { sizes: [cat.live.chans.length, cat.movies.items.length, cat.series.items.length] };
    const heap = () => (performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0);
    const h0 = heap(), t0 = performance.now();
    D.prefold();                                        // the searchable forms (and the index, where there is one)
    const wait = async () => { for (let i = 0; i < 4000; i++) { if (!D.indexBusy || !D.indexBusy()) return; await new Promise((r) => setTimeout(r, 25)); } };
    D.search("zzzzzz", 40);
    await new Promise((r) => setTimeout(r, 200));       // prefold works in slices
    for (let i = 0; i < 4000; i++) { if (D.searchReady ? D.searchReady() : i > 20) break; await new Promise((r) => setTimeout(r, 25)); }
    out.prepare = Math.round(performance.now() - t0); out.heapMB = Math.round(heap() - h0);
    const queries = ["d", "de", "de", "dea", "dead", "silent", "silent har", "zq", "xyzzy", "harbor 2021", "the", "ciné", "tv news", "s01e05", "q", "qu", "quiet orchard", "ocean returns"];
    out.rows = [];
    for (const q of [...new Set(queries)]) {
        const times = []; let n = 0;
        for (let k = 0; k < 5; k++) { const a = performance.now(); const r = D.search(q, 40); times.push(performance.now() - a); n = r.live.length + r.movies.length + r.series.length; }
        times.sort((a, b) => a - b); out.rows.push([q, n, +times[2].toFixed(1)]);
    }
    // the index must give exactly the results of the scan (same titles, same order)
    const key = (r) => JSON.stringify([r.live.map((x) => x.id), r.movies.map((g) => g.item ? g.item.id : g.id), r.series.map((g) => g.item ? g.item.id : g.id)]);
    out.same = 0; out.diff = [];
    const words = ["dea", "silent", "harbor", "orchard", "ocean", "tv", "news", "the", "of", "ret", "ing", "ver", "ire", "nor", "cine", "zzz", "kin", "ing 20", "gold riv", "la", "x", "capt", "xq", "mir ror"];
    for (const q of words) { D.searchOff(false); const a = key(D.search(q, 40)); D.searchOff(true); const b = key(D.search(q, 40)); D.searchOff(false); if (a === b) out.same++; else out.diff.push(q); }
    return out;
});
console.log(`sizes (live, movies, series): ${res.sizes.join(", ")}   preparing: ${res.prepare} ms   heap +${res.heapMB} MB${slow > 1 ? `   (CPU ${slow}x slower)` : ""}`);
console.log(`index equals the scan: ${res.same} of ${res.same + res.diff.length} queries${res.diff.length ? "  DIFFERENT: " + res.diff.join(", ") : ""}`);
console.log("query".padEnd(16) + "hits".padEnd(7) + "ms (median of 5)");
for (const [q, n, t] of res.rows) console.log(q.padEnd(16) + String(n).padEnd(7) + t);
await browser.close(); srv.close();
