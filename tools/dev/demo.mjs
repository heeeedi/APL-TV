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
