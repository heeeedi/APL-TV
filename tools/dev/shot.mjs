#!/usr/bin/env node
// A screenshot of any screen, from the command line (needs Playwright: npm i -D playwright, or it is global).
//   node tools/dev/shot.mjs --go "search,down,right,right" --out /tmp/search.png
//   --go     keys and pages played after start-up (same as ?go= in the browser)
//   --out    the picture (default shot.png)     --scale   2 for a sharper picture (default 1)
//   --url    a running dev server (default: starts its own)     --wait   ms to wait after the keys (default 600)
//   --log    prints the page's errors and console messages
import { start } from "./serve.mjs";

const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
let chromium;
try { ({ chromium } = await import("playwright")); } catch { try { ({ chromium } = (await import("node:module")).createRequire(import.meta.url)("playwright")); } catch { console.error("Playwright is missing: npm i -D playwright"); process.exit(1); } }

const own = arg("url") ? null : await start({ port: 0 + parseInt(arg("port", "5199"), 10), quiet: true });
const base = arg("url", `http://localhost:${own && own.port}`);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: parseFloat(arg("scale", "1")) });
if (process.argv.includes("--log")) { page.on("console", (m) => console.log("console:", m.text())); }
page.on("pageerror", (e) => console.log("ERROR:", e.message));
const go = arg("go", "");
await page.goto(`${base}/?scale=1${arg("fresh") ? "&reset" : ""}${go ? "&go=" + encodeURIComponent(go) : ""}`);
await page.waitForFunction(() => window.__devReady, null, { timeout: 60000 });
await page.waitForTimeout(parseInt(arg("wait", "600"), 10));
await page.screenshot({ path: arg("out", "shot.png") });
console.log("saved", arg("out", "shot.png"));
await browser.close();
if (own) own.close();
