/* Browser test environment: runs before the app (injected by tools/dev/serve.mjs, never part of the app itself).
   - seeds the demo playlist and quiet settings on the first visit (?real keeps your own data, ?reset starts over)
   - fits the 1920x1080 screen into the window (?scale=1 for real pixels)
   - the remote on the keyboard (arrows, Enter, Esc) and on screen (F2 shows the panel; F6-F9 = red, green, yellow, blue)
   - live reload: styles swap in place (nothing is lost), scripts reload the page and the keys you pressed are played again
   - ?go=search,right,right,enter plays keys after start-up (a name without a key code is a tab: search, live, movies...) */
(function () {
    "use strict";
    var q = new URLSearchParams(location.search), ls = window.localStorage, ss = window.sessionStorage;
    var KEYS = { left: 37, up: 38, right: 39, down: 40, enter: 13, ok: 13, back: 27, esc: 27, red: 403, green: 404, yellow: 405, blue: 406, space: 32, del: 8,
                 play: 415, pause: 19, stop: 413, ff: 417, rw: 412, chup: 427, chdown: 428, guide: 458, info: 457 };
    var TABS = { home: 1, live: 1, guide: 1, sports: 1, movies: 1, series: 1, search: 1, settings: 1 };

    // ?net=typical|slow|flaky|fast: the provider's network (delays, bandwidth, failures), see serve.mjs
    if (q.get("net")) { try { var xr = new XMLHttpRequest(); xr.open("GET", "/__dev/net?profile=" + encodeURIComponent(q.get("net")), false); xr.send(); } catch (e) {} }

    // ---- first visit: the demo playlist ----
    function clearAll(done) {
        try { ls.clear(); ss.clear(); } catch (e) {}
        var left = 1;
        function fin() { if (--left === 0) done(); }
        try {
            if (indexedDB.databases) { left++; indexedDB.databases().then(function (l) { l.forEach(function (d) { left++; var r = indexedDB.deleteDatabase(d.name); r.onsuccess = r.onerror = r.onblocked = fin; }); fin(); }, fin); }
        } catch (e) {}
        fin();
    }
    function seed() {
        if (q.has("real") || ls.getItem("apltv.sources")) return;
        var size = parseInt(q.get("size"), 10);       // ?size=200000: a big catalog (with ?reset: made again)
        ls.setItem("apltv.sources", JSON.stringify([q.has("xtream") ? { id: "demo", type: "xtream", name: "Demo", server: location.origin + "/xt/" + (size || 3000), user: "demo", pass: "demo" }       // ?xtream: the demo as an Xtream account
            : { id: "demo", type: "m3u", name: "Demo", url: location.origin + "/demo/playlist.m3u" + (size ? "?n=" + size : "") }]));
        var prefs = {}; try { prefs = JSON.parse(ls.getItem("apltv.prefs") || "{}") || {}; } catch (e) {}
        prefs.setupDone = 1; prefs.sounds = false; prefs.crashReports = "off"; prefs.autoUpdate = false;
        ls.setItem("apltv.prefs", JSON.stringify(prefs));
    }
    if (q.has("reset") && !ss.getItem("dev.resetDone")) {
        var keep = (q.has("size") ? "&size=" + q.get("size") : "") + (q.has("xtream") ? "&xtream" : "");
        // clear everything, then start again on a clean address
        clearAll(function () { ss.setItem("dev.resetDone", "1"); location.replace(location.pathname + "?" + (q.has("go") ? "go=" + q.get("go") : "") + keep); });
    } else { ss.removeItem("dev.resetDone"); seed(); }

    // ---- the screen fits the window ----
    var scale = q.get("scale") || "fit";
    function fit() {
        var k = scale === "fit" ? Math.min(innerWidth / 1920, innerHeight / 1080) : parseFloat(scale) || 1;
        var b = document.body; if (!b) return;
        b.style.transformOrigin = "0 0"; b.style.transform = "scale(" + k + ")";
        b.style.position = "absolute"; b.style.left = Math.max(0, (innerWidth - 1920 * k) / 2) + "px"; b.style.top = Math.max(0, (innerHeight - 1080 * k) / 2) + "px";
        document.documentElement.style.overflow = "hidden"; document.documentElement.style.width = "100%"; document.documentElement.style.height = "100%";
        document.documentElement.style.background = "#000";
        window.__devScale = k;
    }
    window.addEventListener("resize", fit);
    document.addEventListener("DOMContentLoaded", fit);

    // ---- keys: a press from the panel or a script is the same as the keyboard's ----
    function press(code, hold, rec) {
        if (rec) remember(code);
        function ev(type) {
            var e = new KeyboardEvent(type, { bubbles: true, cancelable: true });
            Object.defineProperty(e, "keyCode", { get: function () { return code; } });
            Object.defineProperty(e, "which", { get: function () { return code; } });
            window.dispatchEvent(e);
        }
        ev("keydown"); setTimeout(function () { ev("keyup"); }, hold || 40);
    }
    window.devPress = press;
    // what you press is kept, to play it again after a reload (the page you were on, the row you were in)
    var log = []; try { log = JSON.parse(ss.getItem("dev.keys") || "[]"); } catch (e) {}
    function remember(code) { log.push(code); if (log.length > 300) log.shift(); try { ss.setItem("dev.keys", JSON.stringify(log)); } catch (e) {} }
    window.addEventListener("keydown", function (e) {
        var ae = document.activeElement;
        if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA")) return;
        if (e.isTrusted) {
            if (e.key === "F2") { e.preventDefault(); panel(); return; }
            var map = { F6: 403, F7: 404, F8: 405, F9: 406 };
            if (map[e.key]) { e.preventDefault(); press(map[e.key]); return; }
            if (!e.repeat) remember(e.keyCode);
        }
    }, true);

    function script(steps, then, rec) {
        var i = 0;
        (function next() {
            if (i >= steps.length) { if (then) then(); return; }
            var s = String(steps[i++]).trim(), code = KEYS[s.toLowerCase()];
            if (/^\d+$/.test(s)) code = parseInt(s, 10);
            if (code) press(code, 0, rec);
            else if (TABS[s] && window.TV && TV.shell) TV.shell.go(s, true);
            else if (/^wait:\d+$/.test(s)) { setTimeout(next, parseInt(s.slice(5), 10)); return; }
            else if (/^type:/.test(s)) { s.slice(5).split("").forEach(function (c) { press(c === " " ? 32 : c.toUpperCase().charCodeAt(0)); }); }
            setTimeout(next, 160);
        })();
    }
    window.devScript = script;
    function afterBoot(fn) {
        var t0 = Date.now();
        (function w() { if (window.TV_BOOT_OK && window.TV && TV.shell) setTimeout(fn, 500); else if (Date.now() - t0 < 30000) setTimeout(w, 100); })();
    }
    var go = q.get("go");
    if (go) afterBoot(function () { script(go.split(","), function () { window.__devReady = true; }); });
    else if (log.length && ss.getItem("dev.replay")) afterBoot(function () { var l = log.slice(); log = []; ss.setItem("dev.keys", "[]"); script(l.map(String), function () { window.__devReady = true; }, true); });
    else afterBoot(function () { window.__devReady = true; });
    ss.removeItem("dev.replay");

    // ---- live reload ----
    var es = new EventSource("/__dev/events");
    es.onmessage = function (m) {
        var d = JSON.parse(m.data);
        if (d.type === "css") {
            document.querySelectorAll("link[rel=stylesheet]").forEach(function (l) { l.href = l.href.replace(/[?&]_dev=\d+/, "") + (l.href.indexOf("?") < 0 ? "?" : "&") + "_dev=" + Date.now(); });
            flash("styles updated");
        } else if (d.type === "reload") {
            if (!go) ss.setItem("dev.replay", "1");
            location.reload();
        }
    };
    es.onerror = function () { flash("dev server offline", 1); };

    // ---- the panel ----
    var box, note;
    function flash(msg, bad) {
        if (!document.body) return;
        if (!note) { note = document.createElement("div"); note.style.cssText = "position:fixed;right:12px;top:12px;z-index:2147483647;font:13px/1 system-ui,sans-serif;padding:8px 12px;border-radius:8px;color:#fff;transition:opacity .4s;pointer-events:none"; document.documentElement.appendChild(note); }
        note.textContent = msg; note.style.background = bad ? "#c0392b" : "#1f8f4d"; note.style.opacity = 1;
        clearTimeout(note._t); note._t = setTimeout(function () { note.style.opacity = 0; }, 1400);
    }
    function panel() {
        if (box) { box.remove(); box = null; return; }
        box = document.createElement("div");
        box.style.cssText = "position:fixed;right:12px;bottom:12px;z-index:2147483647;background:rgba(20,22,30,.94);color:#fff;font:13px system-ui,sans-serif;padding:12px;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.5);width:236px";
        function btn(label, fn, style) { var b = document.createElement("button"); b.textContent = label; b.onclick = function (e) { e.preventDefault(); fn(); b.blur(); }; b.style.cssText = "background:#2b2f3d;color:#fff;border:0;border-radius:8px;padding:9px 0;font-size:14px;cursor:pointer;" + (style || ""); return b; }
        var g = document.createElement("div"); g.style.cssText = "display:grid;grid-template-columns:repeat(3,1fr);gap:6px";
        var blank = function () { return document.createElement("span"); };
        [blank(), btn("▲", function () { press(38); }), blank(), btn("◀", function () { press(37); }), btn("OK", function () { press(13); }, "font-weight:700"), btn("▶", function () { press(39); }),
         btn("Back", function () { press(27); }), btn("▼", function () { press(40); }), btn("Hold OK", function () { press(13, 800); })].forEach(function (x) { g.appendChild(x); });
        var c = document.createElement("div"); c.style.cssText = "display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:6px";
        [["R", 403, "#d63031"], ["G", 404, "#00b894"], ["Y", 405, "#fdcb6e;color:#000"], ["B", 406, "#0984e3"]].forEach(function (k) { c.appendChild(btn(k[0], function () { press(k[1]); }, "background:" + k[2])); });
        var t = document.createElement("div"); t.style.cssText = "display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:6px";
        ["home", "live", "movies", "search"].forEach(function (n) { t.appendChild(btn(n, function () { TV.shell.go(n, true); }, "font-size:11px")); });
        var o = document.createElement("div"); o.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px";
        o.appendChild(btn("Reload", function () { location.reload(); })); o.appendChild(btn("Fresh start", function () { location.href = location.pathname + "?reset"; }));
        var h = document.createElement("div"); h.style.cssText = "margin-top:8px;opacity:.6;font-size:11px;line-height:1.4"; h.textContent = "Arrows, Enter, Esc = remote · F6-F9 colour keys · F2 hides this";
        [g, c, t, o, h].forEach(function (x) { box.appendChild(x); });
        document.documentElement.appendChild(box);
    }
    if (q.has("panel")) document.addEventListener("DOMContentLoaded", panel);
})();
