// Demo content for the browser test environment: a made-up playlist (live channels, movies, series) with
// posters and logos drawn on the fly, so every screen has something to show and nothing needs an account.

const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

const CHANNELS = {
    "Demo | News": ["Aurora News", "Metro 24", "World Report", "Daily Bulletin", "Northern Lights TV", "Capital Live", "Euro Desk", "Weather Now"],
    "Demo | Sports": ["Arena Sports 1", "Arena Sports 2", "Goal Zone", "Court Side", "Fast Lane", "Ski & Snow", "Football Live", "Tennis Today"],
    "Demo | Movies": ["Cinema Classics", "Night Screen", "Action Max", "Comedy Club", "Thriller Hour", "Family Film", "Indie Corner", "Western Trail"],
    "Demo | Kids": ["Cartoon Garden", "Little Stars", "Toon Time", "Story Land"],
};
const MOVIES = {
    "Demo | Action": ["Iron Harbor", "Last Convoy", "Red Horizon", "Steel Rain", "Night Pursuit", "Falcon Run", "Storm Breaker", "Dead Calm Protocol"],
    "Demo | Drama": ["The Quiet Year", "Paper Lanterns", "A Long Winter", "Salt and Honey", "Glass Houses", "Second Spring", "The Letter Home", "Evening Tide"],
    "Demo | Comedy": ["Wrong Floor", "Plan B for Everyone", "The Neighbours Upstairs", "Lucky Break", "Office Party", "Spare Keys"],
    "Demo | International": ["Ciné Soirée", "Ciné Matin", "Le Voyage d'Été", "El Niño del Mar", "La Vida Será Bella", "Il Cielo in una Stanza", "Città Eterna", "Zażółć Gęślą Jaźń", "Łódź Nocą", "Über den Wolken", "Straße der Träume"],
    "Demo | Sci-Fi": ["Orbit Seven", "The Last Signal", "Deep Meridian", "Neon Archive", "Dust of Mars", "Parallel Hour"],
};
const SERIES = {
    "Demo | Series": ["Harbor Lights", "The Vault", "Cold Case Files", "Northern Roads", "Midnight Kitchen", "Station Eleven Pines"],
    "Demo | Kids Series": ["Pip and the Moon", "Captain Crumb"],
};
const YEARS = [2019, 2020, 2021, 2022, 2023, 2024];

export function playlist(origin) {
    const out = ['#EXTM3U'];
    let n = 0;
    for (const [grp, list] of Object.entries(CHANNELS))
        for (const name of list) {
            n++;
            out.push(`#EXTINF:-1 tvg-id="demo.${n}" tvg-chno="${n}" tvg-logo="${origin}/demo/img/logo/${encodeURIComponent(name)}.svg" group-title="${grp}",${name}`);
            out.push(`${origin}/demo/stream/live${n}`);
        }
    for (const [grp, list] of Object.entries(MOVIES))
        list.forEach((name, i) => {
            const title = `${name} (${YEARS[(hash(name) + i) % YEARS.length]})`;
            out.push(`#EXTINF:-1 tvg-logo="${origin}/demo/img/poster/${encodeURIComponent(name)}.svg" group-title="${grp}",${title}`);
            out.push(`${origin}/movie/demo/demo/${hash(name)}.mp4`);
        });
    for (const [grp, list] of Object.entries(SERIES))
        for (const show of list)
            for (let s = 1; s <= 2; s++)
                for (let e = 1; e <= 4; e++) {
                    const code = `S${String(s).padStart(2, "0")}E${String(e).padStart(2, "0")}`;
                    out.push(`#EXTINF:-1 tvg-logo="${origin}/demo/img/poster/${encodeURIComponent(show)}.svg" group-title="${grp}",${show} ${code}`);
                    out.push(`${origin}/series/demo/demo/${hash(show + code)}.mp4`);
                }
    return out.join("\n") + "\n";
}

const PALETTES = [["#ff5f6d", "#ffc371"], ["#4776e6", "#8e54e9"], ["#11998e", "#38ef7d"], ["#f857a6", "#ff5858"], ["#396afc", "#2948ff"], ["#fc4a1a", "#f7b733"], ["#654ea3", "#eaafc8"], ["#134e5e", "#71b280"]];

export function poster(name) {
    const [a, b] = PALETTES[hash(name) % PALETTES.length];
    const words = name.split(" "), lines = [];
    let cur = "";
    for (const w of words) { if ((cur + " " + w).trim().length > 12 && cur) { lines.push(cur); cur = w; } else cur = (cur + " " + w).trim(); }
    if (cur) lines.push(cur);
    const text = lines.slice(0, 4).map((l, i) => `<text x="160" y="${250 + i * 46 - (Math.min(lines.length, 4) - 1) * 23}" text-anchor="middle" font-size="40" font-weight="700" fill="#fff" font-family="sans-serif">${esc(l)}</text>`).join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="480" viewBox="0 0 320 480"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="320" height="480" fill="url(#g)"/><circle cx="270" cy="60" r="90" fill="#fff" opacity=".12"/><circle cx="40" cy="450" r="120" fill="#000" opacity=".15"/>${text}</svg>`;
}

export function logo(name) {
    const [a, b] = PALETTES[hash(name) % PALETTES.length];
    const ini = name.split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase();
    return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect x="16" y="16" width="224" height="224" rx="48" fill="url(#g)"/><text x="128" y="152" text-anchor="middle" font-size="84" font-weight="800" fill="#fff" font-family="sans-serif">${esc(ini)}</text></svg>`;
}

/* A big catalog for speed tests (?size=200000): n titles, 1 % channels, 60 % movies, the rest episodes of series.
   Made-up names from word lists (the same every time), no pictures: the file stays small enough to parse quickly. */
const W1 = "Silent Golden Broken Hidden Last First Dark Bright Lost Secret Wild Frozen Burning Crimson Electric Hollow Lonely Midnight Savage Gentle Rapid Distant Final Iron Silver Paper Glass Velvet Stolen Forgotten Endless Rising Falling Quiet Scarlet Amber Cobalt Ivory Rusty Shadow Northern Southern Eastern Western Royal Ancient Modern Hungry Sleepy Crooked Brave Clever Mighty".split(" ");
const W2 = "Harbor Kingdom Garden Mirror River Mountain Station Window Letter Promise Shadow Empire Signal Horizon Orchard Lantern Compass Winter Summer Autumn Spring Island Bridge Tower Forest Desert Ocean Valley Canyon Village Castle Engine Circus Theatre Highway Market Library Kitchen Hotel Bakery Museum Detective Pilot Soldier Sailor Captain Doctor Teacher Hunter Dancer Painter Gardener".split(" ");
const W3 = "of Fire|of Glass|in Paris|at Dawn|of the North|Returns|Rising|Reborn|Forever|Unleashed|Begins|Chronicles|Legacy|Awakening|Revenge|Protocol|Diaries|Files|Stories|Nights|Days|Rules|Code|Game|Run|Road|Song|Dream|Sky|Line".split("|");
const LANGS = ["", "", "", " (FR)", " (DE)", " (ES)", " [4K]", " HD"];
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

export function bigPlaylist(origin, n) {
    const r = rng(12345), pick = (a) => a[Math.floor(r() * a.length)];
    const out = ["#EXTM3U"], live = Math.round(n * 0.01), movies = Math.round(n * 0.6), eps = n - live - movies;
    const cats = 40;
    for (let i = 0; i < live; i++) { const t = `${pick(W1)} ${pick(W2)} ${pick(["TV", "News", "Sport", "Kids", "Cinema", "Music"])} ${i % 97}${pick(LANGS)}`; out.push(`#EXTINF:-1 tvg-id="b${i}" group-title="Live | Group ${i % 12}",${t}`, `${origin}/demo/stream/b${i}`); }
    for (let i = 0; i < movies; i++) { const t = `${pick(W1)} ${pick(W2)}${r() < 0.5 ? " " + pick(W3) : ""} (${1980 + Math.floor(r() * 45)})`; out.push(`#EXTINF:-1 group-title="Movies | Category ${i % cats}",${t}`, `${origin}/movie/u/p/${i}.mp4`); }
    const shows = Math.max(1, Math.round(eps / 20));
    for (let i = 0; i < eps; i++) { const sh = i % shows, ep = Math.floor(i / shows), nm = `${W1[sh % W1.length]} ${W2[(sh * 7) % W2.length]} ${pick(W3)} ${Math.floor(sh / 50)}`; out.push(`#EXTINF:-1 group-title="Series | Category ${sh % cats}",${nm} S${String(1 + Math.floor(ep / 10)).padStart(2, "0")}E${String(1 + (ep % 10)).padStart(2, "0")}`, `${origin}/series/u/p/${i}.mp4`); }
    return out.join("\n") + "\n";
}

/* The same big catalog as an Xtream account (player_api.php), for the refresh tests: /xt/<n>/player_api.php.
   The user name says what is different from the plain account: "demo-live", "demo-live-movies"... add one title to each list named. */
const xcache = new Map();
export function xtream(n, user, action) {
    const edits = new Set(String(user).split("-").slice(1));
    const rev = parseInt((String(user).match(/-r(\d+)/) || [])[1] || "0", 10);          // -r1: every title named again (every list changed)
    const key = n + ":" + [...edits].sort().join(",");
    let d = xcache.get(key);
    if (!d) {
        const mk = (seed) => { const r = rng(seed); return [r, (a) => a[Math.floor(r() * a.length)]]; };          // a generator of its own for each list: a title added to one leaves the others as they were
        const [rl, pl] = mk(11 + rev * 1000), [rm, pm] = mk(22 + rev * 1000), [rs, ps] = mk(33 + rev * 1000);
        const live = Math.round(n * 0.01) + (edits.has("live") ? 1 : 0), movies = Math.round(n * 0.6) + (edits.has("movies") ? 1 : 0), shows = Math.max(1, Math.round((n - live - movies) / 20)) + (edits.has("series") ? 1 : 0);
        const cat = (p, k) => Array.from({ length: k }, (_, i) => ({ category_id: String(i + 1), category_name: `${p} ${i + 1}`, parent_id: 0 }));
        d = {
            get_live_categories: cat("Live | Group", 12),
            get_live_streams: Array.from({ length: live }, (_, i) => ({ num: i + 1, name: `${pl(W1)} ${pl(W2)} ${pl(["TV", "News", "Sport", "Kids"])} ${i % 97}`, stream_id: 100000 + i, stream_icon: "", epg_channel_id: "", category_id: String(i % 12 + 1), tv_archive: 0 })),
            get_vod_categories: cat("Movies | Category", 40),
            get_vod_streams: Array.from({ length: movies }, (_, i) => ({ num: i + 1, name: `${pm(W1)} ${pm(W2)}${rm() < 0.5 ? " " + pm(W3) : ""} (${1980 + Math.floor(rm() * 45)})`, stream_id: 200000 + i, stream_icon: "", rating: String((rm() * 10).toFixed(1)), added: String(1600000000 + i * 60), category_id: String(i % 40 + 1), container_extension: "mp4" })),
            get_series_categories: cat("Series | Category", 40),
            get_series: Array.from({ length: shows }, (_, i) => ({ num: i + 1, name: `${W1[i % W1.length]} ${W2[(i * 7) % W2.length]} ${ps(W3)} ${Math.floor(i / 50)}`, series_id: 900000 + i, cover: "", rating: String((rs() * 10).toFixed(1)), last_modified: String(1600000000 + i * 60), category_id: String(i % 40 + 1), releaseDate: String(1990 + Math.floor(rs() * 34)) + "-01-01" })),
        };
        xcache.clear(); xcache.set(key, d);
    }
    if (!action) return { user_info: { auth: 1, status: "Active", exp_date: String(Math.floor(Date.now() / 1000) + 86400 * 90), max_connections: "2", allowed_output_formats: ["m3u8", "ts"] }, server_info: { time_now: new Date().toISOString().slice(0, 19).replace("T", " "), timestamp_now: Math.floor(Date.now() / 1000) } };
    return d[action] || [];
}
