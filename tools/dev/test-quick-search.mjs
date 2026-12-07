#!/usr/bin/env node
// The quick search from the tabs: the magnifier left of the filters (Movies, Series, Live TV) and the remote's yellow key.
// Plays real key presses.   node tools/dev/test-quick-search.mjs
import { start } from "./serve.mjs";
let chromium;
try { ({ chromium } = await import("playwright")); } catch { ({ chromium } = (await import("node:module")).createRequire(import.meta.url)("playwright")); }
const srv = await start({ port: 5199, quiet: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
let failed = 0;
page.on("pageerror", (e) => { console.log("ERROR:", e.message); failed++; });
await page.goto("http://localhost:5199/?scale=1&reset");
await page.waitForFunction(() => window.__devReady, null, { timeout: 60000 });
const state = () => page.evaluate(() => ({ tab: TV.shell.current(), focus: TV.shell.focusOn(), lens: !!document.querySelector(".chip--lens.is-focused"), key: (document.querySelector(".kb1__key.is-on") || {}).textContent || "",
    chip: (document.querySelector(".vod__chipstrip .chip.is-focused, .lv__chipstrip .chip.is-focused, .guide__cat .chip:not(.chip--lens).is-focused") || {}).textContent || "" }));
const tap = async (k, n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press(k); await page.waitForTimeout(260); } };
const key = async (code) => { await page.evaluate((c) => { const e = new KeyboardEvent("keydown", { bubbles: true, cancelable: true }); Object.defineProperty(e, "keyCode", { get: () => c }); window.dispatchEvent(e); }, code); await page.waitForTimeout(260); };
const check = (name, ok, s) => { console.log((ok ? "ok    " : "FAIL  ") + name + (ok ? "" : "   " + JSON.stringify(s))); if (!ok) failed++; };
const goTab = async (id) => { await page.evaluate((t) => TV.shell.go(t, true), id); await page.waitForTimeout(400); };

for (const [id, label] of [["movies", "Movies"], ["series", "Series"], ["live", "Live TV"], ["guide", "Guide"]]) {
    await goTab(id);
    await tap("ArrowUp");                                   // grid/cards -> the chips
    let s = await state();
    check(label + ": the chips are focused", s.tab === id && s.focus === "view" && !s.lens && s.chip !== "", s);
    const before = s.chip;
    await tap("ArrowLeft", 12);                             // all the way left: the magnifier, then the edge
    s = await state();
    check(label + ": far left is the magnifier", s.lens, s);
    await tap("ArrowLeft");
    s = await state();
    check(label + ": nothing left of it", s.lens && s.tab === id, s);
    await tap("ArrowRight");
    s = await state();
    check(label + ": right again, the first filter", !s.lens && s.tab === id && s.chip !== "", s);
    await tap("ArrowLeft", 12);
    await tap("ArrowDown");
    s = await state();
    check(label + ": Down from the magnifier goes to the list, no magnifier left focused", !s.lens && s.tab === id, s);
    await tap("ArrowUp"); await tap("ArrowLeft", 12);
    await tap("Enter");
    s = await state();
    check(label + ": OK on the magnifier opens the quick search, keys ready", s.tab === "search" && s.key !== "", s);
    await tap("a"); await tap("b");
    await tap("Escape");
    s = await state();
    check(label + ": Back returns to the tab it came from", s.tab === id, s);
    // the yellow key
    await key(405);
    s = await state();
    check(label + ": the yellow key opens the quick search", s.tab === "search" && s.key !== "", s);
    await tap("Escape");
    s = await state();
    check(label + ": Back returns again", s.tab === id, s);
}
// functions by name (Vetro, APL Launcher, a script) and free key mapping
await goTab("movies");
let a = await page.evaluate(() => ({ list: TV.actions(), r: TV.action("search"), tab: TV.shell.current(), bad: TV.action("nonsense"), fixed: TV.mapKey(13, "search") }));
check("TV.action(\"search\") opens the quick search; unknown names and OK/Back/arrows are refused", a.r === true && a.tab === "search" && a.bad === false && a.fixed === false && a.list.includes("search") && a.list.includes("tab:series"), a);
await page.evaluate(() => TV.action("tab:series")); await page.waitForTimeout(300);
let s2 = await state();
check("tab:series goes to the Series tab", s2.tab === "series", s2);
await page.evaluate(() => { TV.shell.go("home", true); TV.mapKey(406, "tab:movies"); }); await page.waitForTimeout(300);
await key(406); s2 = await state();
check("a key you map (blue to tab:movies) runs it", s2.tab === "movies", s2);
await page.evaluate(() => TV.mapKey(405, "")); await goTab("home"); await key(405); s2 = await state();
check("a key given back (yellow) does nothing", s2.tab === "home", s2);
await page.evaluate(() => { TV.mapKey(405, null); TV.mapKey(406, null); });
await goTab("home");
await key(405);
let s = await state();
check("Home: the yellow key opens the quick search", s.tab === "search", s);
await key(405);
s = await state();
check("in the search itself the key does nothing more", s.tab === "search", s);
await tap("Escape"); await tap("Escape");
s = await state();
check("Back from a search opened on Home goes back to Home", s.tab === "home" || s.focus === "tabs", s);
console.log(failed ? `\n${failed} failed` : "\nall passed");
await browser.close(); srv.close();
process.exit(failed ? 1 : 0);
