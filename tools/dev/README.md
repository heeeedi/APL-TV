# APL TV in the browser

See and try every UI change in a browser, without a TV, an account or an install. Only Node 18+ is needed.

```bash
node tools/dev/serve.mjs          # then open http://localhost:5173
```

- **Demo playlist**: live channels, movies and series with drawn posters and logos, loaded on the first visit
  (`/demo/playlist.m3u`, made by `demo.mjs`). Every stream plays a 30 s test picture if `ffmpeg` is installed.
- **Live reload**: save a `.css` file and the styles swap in place (nothing is lost: the page, the row, the focus stay).
  Save a `.js` or `.html` file and the page reloads, then plays your last keys again, so you land where you were.
- **The remote**: the keyboard works as it does in the preview (arrows, Enter, Esc/Backspace = Back, Enter held = long OK).
  **F2** shows a remote on screen (also `?panel`), **F6 to F9** are the red, green, yellow and blue keys.
- The 1920×1080 screen is fitted to the window (`?scale=1` for real pixels).

## Address options

| Option | What it does |
| --- | --- |
| `?reset` | Fresh start: clears the browser's data and loads the demo playlist again |
| `?real` | Does not add the demo playlist (use your own data in this browser) |
| `?go=search,right,enter` | Plays keys and opens pages after start-up: a page name (`home live guide sports movies series search settings`), a key (`left right up down enter back red green yellow blue play pause ...`), `type:dead` (letters), `wait:500` |
| `?scale=1` | Real pixels instead of fitting the window |
| `?panel` | Shows the on-screen remote |

## Screenshots from the command line

```bash
npm i -D playwright        # once (Playwright's browser: npx playwright install chromium)
node tools/dev/shot.mjs --go "search,type:dead" --out search.png
node tools/dev/shot.mjs --go "movies,down,right" --scale 2 --out movies.png   # sharper
```

`--url http://localhost:5173` uses a running server instead of starting its own, `--fresh 1` starts from the demo data,
`--log` prints the page's console. The picture is made once the keys are played.

## An Xtream account over a network

`?xtream` makes the demo source an Xtream account (`&size=100000` titles). `?net=typical|slow|flaky|fast` puts the provider's
delays on it (latency, a limited line, now and then a 503); `/__dev/net?fault=get_vod_streams:500` (also `truncate`, `empty`,
`auth`, `expired`, `down`) makes one call fail. The numbers are assumptions, not a provider's measurements.

```bash
node tools/dev/test-xtream-scenarios.mjs --size 100000 --net typical --slow 4   # first start, restart, refresh (unchanged / partly / all changed), failures, closing mid-refresh
node tools/dev/bench-refresh.mjs --xtream --size 100000 --slow 6
```

## What is different from a TV

No video plane (the test picture plays in an HTML video), no helper service, no TMDB/guide data (no internet needed:
the Home hero and the genres stay empty), no voice. The fonts (`app/fonts/*.OTF`), sounds and `keys.local.js` are not in git:
the browser's own font is used. A TV's slower processor is not reproduced: check animations on the device.
