#!/usr/bin/env node
// The fingerprint for portals and media servers (took): the same titles again keep the catalog; one changed title replaces it.
import { start } from "./serve.mjs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const srv = await start({ port: 5198, quiet: true });
const b = await chromium.launch(), p = await b.newPage();
const logs = []; p.on("console", (m) => { if (m.text().startsWith("[APL TV]")) logs.push(m.text()); });
await p.goto("http://localhost:5198/?scale=1&reset&size=20000&xtream");
await p.waitForFunction(() => window.__devReady, null, { timeout: 120000 });
let failed = 0; const check = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (ok ? "" : "  " + JSON.stringify(d))); if (!ok) failed++; };
const r = await p.evaluate(async () => {
    const D = TV.data, src = D.sources()[0];
    D.updateSource ? 0 : 0;
    const copy = () => { const c = D.catalogOf("demo"); const cl = (a) => a.map((x) => { const o = Object.assign({}, x); delete o._f; delete o._fn; delete o._fo; return o; });
        return { id: "demo", v: c.v, at: Date.now(), type: "stalker", live: { cats: c.live.cats.slice(), chans: cl(c.live.chans) }, movies: { cats: c.movies.cats.slice(), items: cl(c.movies.items) }, series: { cats: c.series.cats.slice(), items: cl(c.series.items) }, failed: {} }; };
    const s = Object.assign({}, src, { type: "stalker" });
    const out = {};
    await D.took(s, copy());                        // no signature before: merged and saved
    const first = D.catalogOf("demo"); out.sig1 = !!first.sig;
    await D.took(s, copy());                        // the same titles
    out.sameObj = D.catalogOf("demo") === first;
    const c3 = copy(); c3.movies.items[5].name += " II";
    await D.took(s, c3);                            // one title changed
    out.replaced = D.catalogOf("demo") !== first && D.catalogOf("demo").movies.items[5].name.endsWith(" II");
    return out;
});
check("a first catalog is merged and gets a fingerprint", r.sig1, r);
check("the same titles again: the kept catalog stays", r.sameObj, r);
check("one changed title: the new catalog replaces it", r.replaced, r);
check("said in the log", logs.some((l) => l.includes("the same titles as before")), logs.slice(-5));
await b.close(); srv.close();
console.log(failed ? failed + " FAILED" : "all passed"); process.exit(failed ? 1 : 0);
