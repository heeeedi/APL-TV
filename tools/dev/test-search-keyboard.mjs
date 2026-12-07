#!/usr/bin/env node
// Search keyboards, one at a time: the one-row keyboard types, the TV's own keyboard opens only when OK is held on the field,
// and never both together. Plays real key presses (a held OK sends repeats, like a remote).   node tools/dev/test-search-keyboard.mjs
import { start } from "./serve.mjs";
let chromium;
try { ({ chromium } = await import("playwright")); } catch { ({ chromium } = (await import("node:module")).createRequire(import.meta.url)("playwright")); }
const srv = await start({ port: 5196, quiet: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
let failed = 0;
page.on("pageerror", (e) => { console.log("ERROR:", e.message); failed++; });
await page.goto("http://localhost:5196/?scale=1&reset");
await page.waitForFunction(() => window.__devReady, null, { timeout: 60000 });
await page.evaluate(() => {
    window.__log = []; const open = TV.editText;
    TV.editText = function (o) { window.__log.push("open"); const d = o.onDone, c = o.onCancel; o.onDone = (v) => { window.__log.push("done"); return d && d(v); }; o.onCancel = () => { window.__log.push("cancel"); return c && c(); }; return open.apply(this, arguments); };
    TV.shell.go("search", true);
});
const state = () => page.evaluate(() => ({ log: window.__log.join(","), field: document.querySelector(".search__field").textContent, focus: document.activeElement.id || document.activeElement.tagName,
    sys: document.getElementById("v-search").classList.contains("is-sys"), key: (document.querySelector(".kb1__key.is-on") || {}).textContent || "" }));
const tap = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(250); };
const hold = async (n = 24) => { await page.keyboard.down("Enter"); for (let i = 0; i < n; i++) { await page.waitForTimeout(45); await page.keyboard.down("Enter"); } await page.keyboard.up("Enter"); await page.waitForTimeout(300); };
const check = (name, ok, s) => { console.log((ok ? "ok    " : "FAIL  ") + name + (ok ? "" : "   " + JSON.stringify(s))); if (!ok) failed++; };

let s;
await tap("Enter"); await tap("Enter"); s = await state();
check("OK on the keys types, no system keyboard", s.field === "aa" && s.log === "" && s.focus === "BODY", s);
await hold(); s = await state();
check("OK held on a letter types one letter, no system keyboard", s.field === "aaa" && s.log === "", s);
await tap("ArrowUp"); await tap("ArrowUp"); await tap("Enter"); s = await state();
check("OK on the field goes back to the keys (system keyboard stays closed)", s.log === "" && s.key !== "" && s.field === "aaa", s);
await tap("ArrowUp"); await tap("ArrowUp"); await hold(); s = await state();
check("OK held on the field opens the system keyboard and keeps it open while OK is still held", s.log === "open" && s.focus === "ime" && s.sys, s);
await page.keyboard.press("ArrowRight"); await page.keyboard.type("zz"); await page.waitForTimeout(300); s = await state();
check("while it is open, keys go to it only: the one-row keyboard is off and dimmed", s.field === "aaazz" && s.key === "" && s.sys, s);
await tap("Escape"); s = await state();
check("Back cancels: the text from before, one-row keyboard back", s.log === "open,cancel" && s.field === "aaa" && !s.sys && s.key !== "", s);
await tap("ArrowUp"); await tap("ArrowUp"); await hold(); await page.keyboard.type("b"); await page.keyboard.press("Enter"); await page.waitForTimeout(600); s = await state();
check("Done keeps the text, closes the system keyboard, one-row keyboard back", s.log === "open,cancel,open,done" && s.field === "aaab" && !s.sys && s.focus === "BODY", s);
await tap("Enter"); s = await state();
check("the one-row keyboard types again after it", s.field === "aaabb" || s.field === "aaaba", s);

console.log(failed ? `\n${failed} failed` : "\nall passed");
await browser.close(); srv.close();
process.exit(failed ? 1 : 0);
