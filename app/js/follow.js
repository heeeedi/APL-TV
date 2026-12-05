/* ============================================================
   follow.js: the series you follow, and their new episodes.
   A series watched to its last episode (or marked as watched on its page) is followed for a year.
   When a new episode of it arrives in your playlist, the series comes back at the front of
   Continue Watching ("New Episode · S3 E1"), with a message when nothing plays.
   Light on the TV: TMDB says when an episode came out (one small request per series, twice a day at
   most, or on the day it airs), and the playlist's server is asked only then, or every two days in
   case TMDB numbers the episodes differently (an M3U's episodes come with the playlist: nothing to
   ask). One series at a time, a pause between two; with Light Mode, never while a video plays.
   Taken out of Continue Watching (OK held), a series is no longer followed.
   ============================================================ */
(function (global) {
    "use strict";

    var TV = global.TV, D = TV.data, T = TV.t;
    var MAX = 40, KEEP = 365 * 86400000, H = 3600000, GAP = 1500, EVERY = 3 * H;
    var running = false, again = false, timer = null, timerAt = 0;

    function state() { return TV.load("follow", {}) || {}; }
    function playing() { try { return !!(TV.player && TV.player.current && TV.player.current()); } catch (e) { return false; } }
    function tmdbOn() { return !!(TV.meta && TV.meta.enabled()); }
    function after(a, b) { return !!a && !!b && (a.s > b.s || (a.s === b.s && a.e > b.e)); }

    /* The series followed: their own resume line (js/osd.js save) says "done", the last episode there was,
       finished; the latest first */
    function followed() {
        var cat = D.catalog(), r = D.resumes(), out = [], now = Date.now();
        if (!cat || !cat.series) return out;
        Object.keys(r).forEach(function (k) {
            var e = r[k];
            if (!e || k.indexOf("|") >= 0 || !e.series || !e.done || e.upNext || !e.ep || now - (e.at || 0) > KEEP) return;
            var it = cat.series.byId[e.item || k];
            if (it && !it.virtual && !D.isHidden(it)) out.push({ item: it, line: e });
        });
        return out.sort(function (a, b) { return b.line.at - a.line.at; }).slice(0, MAX);
    }

    /* Every episode, season after season (the order of the series' page, js/detail.js allEps) */
    function flat(seasons) {
        var all = [];
        Object.keys(seasons || {}).filter(function (k) { return seasons[k] && seasons[k].length; }).sort(function (a, b) { return a - b; })
            .forEach(function (k) { all = all.concat(seasons[k]); });
        return all;
    }

    /* TMDB: has an episode come out after the last one you watched? (s: what is kept for this series) */
    function idOf(it, s) {
        if (s.tv) return Promise.resolve(s.tv);
        if (+it.tmdb > 0) return Promise.resolve(s.tv = +it.tmdb);
        return TV.meta.lookup(it).then(function (m) { return m && !m.none && m.tmdbId ? (s.tv = m.tmdbId) : 0; });
    }
    function tmdbStep(it, s) {
        if (!tmdbOn()) return Promise.resolve(false);
        var now = Date.now(), nextAt = s.next ? Date.parse(s.next) : 0;
        // twice a day; as soon as the next episode's day has come; once a week for a series that ended
        var due = !s.tAt || now - s.tAt > (s.ended ? 168 : 12) * H || (nextAt && nextAt <= now && s.tAt < nextAt);
        var ask = !due ? Promise.resolve() : idOf(it, s).then(function (id) { return id ? TV.meta.tvStatus(id) : null; }).then(function (t) {
            s.tAt = now;
            if (!t) return;
            s.last = t.last; s.next = t.next ? t.next.date : "";
            s.ended = /ended|canceled/i.test(t.status) && !t.next;
        });
        return ask.then(function () { return after(s.last, s.seen); }, function () { return false; });
    }

    /* One series: its episodes from your playlist, when it is time to ask */
    function checkOne(f, st) {
        var it = f.item, line = f.line, s = st[it.id] || (st[it.id] = {}), free = !!it.eps;
        if (s.ep !== line.ep) { s.ep = line.ep; s.seen = null; s.asked = 0; }      // another episode finished since
        return tmdbStep(it, s).then(function (aired) {
            var now = Date.now(), every = !tmdbOn() ? 12 : s.ended ? 168 : 48;
            var due = free || !s.asked || (aired && now - s.asked > 6 * H) || now - s.asked > every * H;
            if (!due) return null;
            s.asked = now;
            return D.seriesInfo(it).then(function (info) {
                var all = flat(info && info.seasons), i = -1, j;
                for (j = 0; j < all.length && i < 0; j++) if (String(all[j].id) === String(line.ep)) i = j;
                // the server gave its episodes new ids: the same season and number
                for (j = 0; j < all.length && i < 0 && s.seen; j++) if (+all[j].season === s.seen.s && +all[j].episode === s.seen.e) i = j;
                if (i < 0) return null;                    // the episode you finished is not there any more
                s.seen = { s: +all[i].season, e: +all[i].episode };
                for (j = i + 1; j < all.length; j++) if (!D.watched(it, all[j])) return arrived(it, all[j], s);
                return null;
            });
        });
    }

    /* A new episode: the series at the front of Continue Watching, its page plays that episode (js/detail.js startEp) */
    function arrived(it, ep, s) {
        var label = T("S{s} E{e}", { s: ep.season, e: ep.episode }) + (ep.title ? " · " + ep.title : "");
        D.setResume(it.id, { pos: 0, dur: 0, item: it.id, ep: ep.id, epLabel: label, series: true, upNext: true, newEp: true });
        s.found = Date.now();
        TV.log("follow: new episode of " + (it.title || it.name) + ", " + label);
        return it;
    }

    function run() {
        timer = null; timerAt = 0;
        if (running) { again = true; return; }
        var list = followed();
        if (!list.length) { later(EVERY); return; }
        if (TV.SMALL && playing()) { later(10 * 60000); return; }      // Light Mode: nothing while a video plays
        running = true;
        var st = state(), keep = {}, found = [], i = 0;
        list.forEach(function (f) { keep[f.item.id] = 1; });
        Object.keys(st).forEach(function (k) { if (!keep[k]) delete st[k]; });
        function next() {
            if (i >= list.length) { done(); return; }
            var f = list[i++];
            checkOne(f, st).then(function (it) { if (it) found.push(it); }, function (e) { TV.log("follow: " + (e && e.message)); })
                .then(function () { TV.save("follow", st); setTimeout(next, f.item.eps ? 0 : GAP); });
        }
        function done() {
            running = false;
            if (found.length) {
                D.resumeChanged();
                if (!playing()) TV.toast(found.length === 1 ? T("New episode: {title}", { title: found[0].title || found[0].name }) : T("{n} series have a new episode", { n: found.length }), true);
            }
            if (again) { again = false; later(30000); } else later(EVERY);
        }
        next();
    }
    /* In ms from now, unless a run is already planned sooner */
    function later(ms) {
        var at = Date.now() + ms;
        if (timer && timerAt <= at) return;
        clearTimeout(timer);
        timerAt = at;
        timer = setTimeout(run, ms);
    }

    // When the playlist is loaded or refreshed, when the TV wakes up, and every 3 hours
    D.onChange(function (w) { if (w === "catalog" && D.catalog()) later(20000); });
    document.addEventListener("visibilitychange", function () { if (!document.hidden && D.catalog()) later(15000); });

    TV.follow = { check: function () { later(0); }, followed: followed };
})(window);
