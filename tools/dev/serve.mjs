#!/usr/bin/env node
// APL TV in the browser, with live reload and a demo playlist: no install, no account, nothing but Node 18+.
//   node tools/dev/serve.mjs [--port 5173]        then open http://localhost:5173
// See tools/dev/README.md.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import * as demo from "./demo.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, "../../app");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml",
                ".png": "image/png", ".jpg": "image/jpeg", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".mp4": "video/mp4", ".xml": "application/xml", ".wav": "audio/wav" };

/* A provider's network, for the tests: a delay before the first byte, the server's own thinking time on big lists
   (per MB), a bandwidth, and failures. Set with /__dev/net?profile=typical (or fast, slow, flaky) and, for one failure at a
   time, /__dev/net?fault=get_vod_streams:500 (modes: 500, truncate, empty, auth, expired, down; ":n" = how many requests).
   The numbers are assumptions of a home line (about 25 Mbit/s) and a busy IPTV panel, not measurements of a provider. */
const PROFILES = {
    fast: { latency: [0, 0], thinkPerMB: 0, mbps: 0, errorRate: 0 },
    typical: { latency: [120, 350], thinkPerMB: 90, mbps: 3, errorRate: 0 },
    slow: { latency: [400, 900], thinkPerMB: 250, mbps: 0.7, errorRate: 0.04 },
    flaky: { latency: [120, 350], thinkPerMB: 90, mbps: 3, errorRate: 0.1 },
};
const net = { ...PROFILES.fast, name: "fast", faults: [], log: [] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = ([a, b]) => a + Math.random() * (b - a);
async function slowSend(res, req, headers, body, type, action) {
    // a fault asked for this call (the action's name, or * for any)
    const fi = net.faults.findIndex((f) => (f.action === "*" || f.action === action) && f.left > 0);
    const fault = fi >= 0 ? net.faults[fi] : null;
    if (fault) { fault.left--; net.log.push(`${action}: ${fault.mode}`); }
    await sleep(rand(net.latency));
    if (res.destroyed) return;
    if (fault && fault.mode === "down") { req.socket.destroy(); return; }
    if (fault && fault.mode === "500") { res.writeHead(500, { ...headers, "Content-Type": "text/plain" }); res.end("Internal Server Error"); return; }
    if (!fault && net.errorRate && Math.random() < net.errorRate) { net.log.push(`${action}: random 503`); res.writeHead(503, { ...headers, "Content-Type": "text/plain" }); res.end("Service Unavailable"); return; }
    if (fault && fault.mode === "auth") body = JSON.stringify({ user_info: { auth: 0 } });
    if (fault && fault.mode === "expired" && !action) body = JSON.stringify({ user_info: { auth: 1, status: "Expired", exp_date: String(Math.floor(Date.now() / 1000) - 86400) } });
    if (fault && fault.mode === "empty" && action) body = "[]";
    const buf = Buffer.from(body);
    await sleep(net.thinkPerMB * buf.length / 1e6);
    if (res.destroyed) return;
    res.writeHead(200, { ...headers, "Content-Type": type, "Content-Length": buf.length });
    const cut = fault && fault.mode === "truncate" ? Math.floor(buf.length / 2) : buf.length;
    const chunk = 65536, bps = net.mbps * 1e6;
    for (let o = 0; o < cut; o += chunk) {
        if (res.destroyed) return;
        res.write(buf.subarray(o, Math.min(cut, o + chunk)));
        if (bps) await sleep(chunk / bps * 1000);
    }
    if (cut < buf.length) { req.socket.destroy(); return; }          // the connection drops half way
    res.end();
}
const xjson = new Map();            // the text of an answer, made once (the server's own work must not weigh on the page)

export function start({ port = 5173, quiet = false } = {}) {
    const clients = new Set();
    const send = (o) => { for (const c of clients) c.write(`data: ${JSON.stringify(o)}\n\n`); };

    // a short test picture for every stream (made once, if ffmpeg is there)
    const VIDEO = path.join(process.env.TMPDIR || "/tmp", "apltv-dev-demo.mp4");
    if (!fs.existsSync(VIDEO)) {
        spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=25", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "30", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", "-shortest", "-y", VIDEO], { stdio: "ignore" });
    }

    // what changed in app/: styles swap in place, anything else reloads the page
    const seen = new Map();
    const walk = (d, f) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!/^(node_modules|\.git)$/.test(e.name)) walk(p, f); } else f(p); } };
    const scan = (first) => {
        const changed = [];
        walk(APP, (p) => { if (/\.(png|jpe?g|woff2?|otf|ttf|wav)$/i.test(p)) return; const m = fs.statSync(p).mtimeMs; if (!first && seen.get(p) !== m) changed.push(p); seen.set(p, m); });
        if (changed.length) {
            const cssOnly = changed.every((p) => p.endsWith(".css"));
            if (!quiet) console.log((cssOnly ? "css    " : "reload ") + changed.map((p) => path.relative(APP, p)).join(", "));
            send({ type: cssOnly ? "css" : "reload" });
        }
    };
    scan(true);
    const timer = setInterval(() => { try { scan(false); } catch (e) {} }, 400);

    const server = http.createServer((req, res) => {
        const url = new URL(req.url, "http://x");
        const origin = `http://${req.headers.host}`;
        let p = decodeURIComponent(url.pathname), m;
        const headers = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" };

        if (p === "/__dev/events") {
            res.writeHead(200, { ...headers, "Content-Type": "text/event-stream", Connection: "keep-alive" });
            res.write(": hi\n\n"); clients.add(res); req.on("close", () => clients.delete(res)); return;
        }
        if (p === "/__dev/harness.js") { res.writeHead(200, { ...headers, "Content-Type": TYPES[".js"] }); res.end(fs.readFileSync(path.join(HERE, "harness.js"))); return; }
        if (p === "/__dev/net") {
            const q = url.searchParams;
            if (q.get("profile")) { Object.assign(net, PROFILES[q.get("profile")] || PROFILES.fast, { name: q.get("profile") }); net.faults = []; }
            if (q.get("fault")) { const [action, mode, n] = q.get("fault").split(":"); net.faults.push({ action, mode, left: parseInt(n || "1", 10) }); }
            if (q.get("clear")) { net.faults = []; net.log = []; }
            res.writeHead(200, { ...headers, "Content-Type": "application/json" }); res.end(JSON.stringify({ name: net.name, faults: net.faults, log: net.log })); return;
        }
        if ((m = p.match(/^\/xt\/(\d+)\/player_api\.php$/))) {
            const user = url.searchParams.get("username") || "", action = url.searchParams.get("action") || "", k = m[1] + "|" + user.split("-").slice(1).sort().join(",") + "|" + action;
            if (!xjson.has(k)) { if (xjson.size > 14) xjson.clear(); xjson.set(k, JSON.stringify(demo.xtream(parseInt(m[1], 10), user, action))); }
            slowSend(res, req, headers, xjson.get(k), "application/json", action); return;
        }
        if (p === "/demo/playlist.m3u" && url.searchParams.get("n")) { slowSend(res, req, headers, demo.bigPlaylist(origin, parseInt(url.searchParams.get("n"), 10)), "audio/x-mpegurl", "playlist"); return; }
        if (p === "/demo/playlist.m3u") { res.writeHead(200, { ...headers, "Content-Type": "audio/x-mpegurl" }); res.end(demo.playlist(origin)); return; }
        if ((m = p.match(/^\/demo\/img\/poster\/(.+)\.svg$/))) { res.writeHead(200, { ...headers, "Content-Type": TYPES[".svg"] }); res.end(demo.poster(m[1])); return; }
        if ((m = p.match(/^\/demo\/img\/logo\/(.+)\.svg$/))) { res.writeHead(200, { ...headers, "Content-Type": TYPES[".svg"] }); res.end(demo.logo(m[1])); return; }
        // every stream address (live, movie, series) plays the test picture
        if (/^\/(demo\/stream|movie|series|live)\//.test(p)) { if (fs.existsSync(VIDEO)) return file(req, res, VIDEO, headers); res.writeHead(404, headers); res.end("no ffmpeg: no test video"); return; }

        // the two personal files (keys, dev log) are not tracked by git: empty here, no 404 in the console
        if (/^\/js\/(keys|dev)\.local\.js$/.test(p) && !fs.existsSync(path.join(APP, p))) { res.writeHead(200, { ...headers, "Content-Type": TYPES[".js"] }); res.end(""); return; }
        if (p === "/") p = "/index.html";
        const f = path.join(APP, path.normalize(p).replace(/^(\.\.[/\\])+/, ""));
        if (!f.startsWith(APP) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404, headers); res.end("not found"); return; }
        if (p === "/index.html") {
            let html = fs.readFileSync(f, "utf8");
            // no webapis on a PC (a 404 that blocks nothing, but noise), and the harness before everything
            html = html.replace(/<script src="\$WEBAPIS[^>]*><\/script>/, "").replace("</head>", '<script src="/__dev/harness.js"></script>\n</head>');
            res.writeHead(200, { ...headers, "Content-Type": TYPES[".html"] }); res.end(html); return;
        }
        file(req, res, f, headers);
    });
    return new Promise((resolve) => server.listen(port, () => {
        if (!quiet) console.log(`APL TV in the browser: http://localhost:${port}\n  demo playlist, live reload (styles swap in place, scripts reload and replay your keys)\n  ?reset fresh start · ?real your own data · ?go=search,right,enter keys after start · ?scale=1 real pixels · ?panel remote on screen (F2)`);
        resolve({ port, close: () => { clearInterval(timer); for (const c of clients) c.end(); server.close(); } });
    }));
}

function file(req, res, f, headers) {
    const size = fs.statSync(f).size, type = TYPES[path.extname(f).toLowerCase()] || "application/octet-stream";
    const r = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
    if (r) {
        const a = r[1] ? parseInt(r[1], 10) : 0, b = r[2] ? parseInt(r[2], 10) : size - 1;
        res.writeHead(206, { ...headers, "Content-Type": type, "Content-Range": `bytes ${a}-${b}/${size}`, "Accept-Ranges": "bytes", "Content-Length": b - a + 1 });
        fs.createReadStream(f, { start: a, end: b }).pipe(res);
    } else {
        res.writeHead(200, { ...headers, "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes" });
        fs.createReadStream(f).pipe(res);
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const i = process.argv.indexOf("--port");
    start({ port: i > 0 ? parseInt(process.argv[i + 1], 10) : 5173 });
}
