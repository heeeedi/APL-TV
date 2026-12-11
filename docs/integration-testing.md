# Testing APL TV with APL Launcher on Samsung, from a Windows PC

This guide checks the launcher integration on a Samsung screen:

- **Home in APL TV** (launcher setting): Home in APL TV goes to APL TV's start page first, the video keeps playing in a corner; Home on that page opens the launcher; Home twice opens the App Switcher.
- **At Power-On** (launcher setting): the screen starts on the launcher (default) or on APL TV.
- **Back Keeps Playing** (APL TV › Settings › Playback, off by default): Back in the player keeps the movie or channel playing in a corner.

It is written so that a Claude Code session on the PC can follow it step by step. Each step says what to run and what must happen. Stop at the first step that does not give the expected result, and note what happened.

The work is on the branch `claude/project-thread-st7pvc` of both repositories (APL TV and APL Launcher).

## What can be tested where

| | Test runner (part 2) | Tizen emulator (part 4) | Samsung screen with Vetro (part 5) |
|---|---|---|---|
| APL TV's answer to the Home request | yes | yes | yes |
| Back Keeps Playing | yes | yes | yes |
| The Home key itself (APL Overlay, Vetro) | no | no | yes |
| At Power-On (APL Boot) | no | no | yes |
| Real playback (AVPlay), memory | no | partly | yes |

The Home key and At Power-On need APL Overlay and APL Boot, which only run on a real screen with Vetro (root). The emulator has neither.

## 1. Prepare the PC (once)

Install, in this order:

1. **Git for Windows** and **Node.js 20 LTS** (`winget install Git.Git OpenJS.NodeJS.LTS`), then **Python 3** (`winget install Python.Python.3.12`).
2. **Tizen Studio 6** with the CLI (`https://developer.tizen.org/development/tizen-studio/download`). In its Package Manager, install:
   - *Extension SDK* › **TV Extensions-9.0** (or the screen's Tizen version), including the **TV emulator**, and **Samsung Certificate Extension**.
   - The CLI then lives at `C:\tizen-studio\tools\ide\bin\tizen.bat`, and `sdb.exe` at `C:\tizen-studio\tools\sdb.exe`.
3. **A Samsung certificate profile** (Tizen Studio › Tools › Certificate Manager › Samsung), with the screen's DUID in the distributor certificate. An existing profile works: `tizen.bat security-profiles list` shows them. APL Launcher's `scripts\02b-cert-profile.ps1` registers one from existing `author.p12` and `distributor.p12` files.
4. **For APL Launcher's package only: WSL 2 with Ubuntu 24.04** (`wsl --install -d Ubuntu-24.04`). The full launcher package (launcher + APL Overlay + APL Boot) is built with `tools/make-overlay.sh` and `tools/make-package.sh`, which are Linux scripts, as in CI. See part 3.

Clone both repositories next to each other and check out the branch:

```powershell
cd C:\dev
git clone https://github.com/heeeedi/APL-TV.git
git clone https://github.com/heeeedi/APL-Launcher.git
cd APL-TV;       git checkout claude/project-thread-st7pvc; cd ..
cd APL-Launcher; git checkout claude/project-thread-st7pvc; cd ..
```

Run the repository checks once in each (expected: no error):

```powershell
cd C:\dev\APL-TV;       python tools\check.py
cd C:\dev\APL-Launcher; python tools\check.py
```

## 2. Test runner on the PC (no screen needed)

`tools/integration-test/run.js` opens APL TV's own page in Chromium, replaces Tizen's interfaces by recorders, sends it the launcher's Home request and presses Back in the player. It serves a 30-second test stream itself (`tools/integration-test/media`), so no playlist or network is needed.

```powershell
cd C:\dev\APL-TV\tools\integration-test
npm install
npx playwright install chromium
node run.js tizen            # also: node run.js tizen webos android
```

Expected: `16 passed, 0 failed` for Tizen (48 for all three platforms), and these screenshots in `tools\integration-test\out\`:

- `tizen-home-video-in-corner.png`: APL TV's start page, the test picture in the corner.
- `tizen-back-video-in-corner.png`: the same after Back with Back Keeps Playing on.

What each line checks:

| Check | Expected |
|---|---|
| Home on APL TV's start page | APL TV brings the launcher forward: `launchAppControl` to `APLauncher.Home` with `SkipReload=Yes` |
| Home on the Movies tab | APL TV's start page, the launcher is not called |
| Home from the player (also from the Live TV tab) | start page, the channel in the corner, still playing, the launcher not called |
| Second Home on the start page with the corner | the launcher is called |
| The same request read again when APL TV comes back | nothing happens |
| Back Keeps Playing off (default) | Back stops playback, as before |
| Back Keeps Playing on | Back moves the channel into the corner, it keeps playing, Right moves the focus in the menu, Stop closes the corner |

The warnings about `apl-tv-data.apl-tv.workers.dev` or other internet addresses can be ignored: the runner does not need them.

## 3. Build the packages

### APL TV (Windows)

```powershell
cd C:\dev\APL-TV
.\tools\build.ps1 -TizenCli C:\tizen-studio\tools\ide\bin\tizen.bat -Profile <profile> -Dev
```

Expected: `Signed: ...\dist\apl-tv-v<version>-dev.wgt`. `-Dev` keeps the development log, readable at `http://<screen>:8765/dev/log`. Without `js\keys.local.js` the app asks for a TMDB key in Settings; that does not affect these tests.

### APL Launcher, full package (WSL)

In Ubuntu (WSL), once:

```bash
sudo apt-get update && sudo apt-get install -y unzip zip rsync python3 curl dotnet-sdk-8.0 nodejs
# Tizen-Core CLI, as .github/workflows/setup.yml installs it (same files and SHA256)
export TIZEN_SDK=$HOME/tizen-sdk; base=https://download.tizen.org/sdk/tizenstudio/official/binary; mkdir -p "$TIZEN_SDK" /tmp/tz
for f in tizen-core_10.0.18_ubuntu-64.zip web-privilege-checker_0.0.2_ubuntu-64.zip certificate-generator_0.1.4_ubuntu-64.zip; do
  curl -fsSL -o /tmp/tz/$f $base/$f && unzip -q -o /tmp/tz/$f 'data/*' -d /tmp/tz/pkg; done
cp -R /tmp/tz/pkg/data/. "$TIZEN_SDK/"
printf 'TIZEN_SDK_INSTALLED_PATH=%s\nTIZEN_SDK_DATA_PATH=%s\n' "$TIZEN_SDK" "$TIZEN_SDK-data" > "$TIZEN_SDK/sdk.info"; mkdir -p "$TIZEN_SDK-data"
chmod +x "$TIZEN_SDK"/tools/tizen-core/{tz,tgn,ninja,web-privilege-checker}
# Samsung's Tizen workload for .NET (APL Overlay targets net6.0-tizen9.0)
curl -fsSL -o /tmp/workload-install.sh https://raw.githubusercontent.com/Samsung/Tizen.NET/main/workload/scripts/workload-install.sh
sudo bash /tmp/workload-install.sh -d "$(dirname "$(readlink -f "$(which dotnet)")")"
```

Compare the SHA256 values with `.github/workflows/setup.yml` if in doubt. Then, each time:

```bash
cd /mnt/c/dev/APL-Launcher
export TIZEN_SDK=$HOME/tizen-sdk
mkdir -p dist && bash tools/make-overlay.sh dist/APLOverlay.tpk
bash tools/make-package.sh --overlay dist/APLOverlay.tpk dist
```

Expected: `dist/apl-launcher-full-v<version>.wgt`. Do not commit `dist`. Back in PowerShell, write the personal files into it and sign it with the screen's certificate:

```powershell
cd C:\dev\APL-Launcher
.\scripts\03-build-launcher.ps1 -ProfileName <profile> -TizenCli C:\tizen-studio\tools\ide\bin\tizen.bat
```

Expected: `dist\APL-Launcher.wgt`. `03-build-launcher.ps1` takes `dist\apl-launcher-full-v<version>.wgt` when it is there: **delete that file after testing**, or later builds keep using it instead of the release.

## 4. Tizen TV emulator (optional, no root)

Only APL TV's side can be tested here. In Tizen Studio › Tools › Emulator Manager, create a TV emulator (1920×1080, Tizen 9.0) and start it. With Hyper-V on, Windows may need *Windows Hypervisor Platform* enabled for the emulator to start.

```powershell
$sdb = "C:\tizen-studio\tools\sdb.exe"; $tz = "C:\tizen-studio\tools\ide\bin\tizen.bat"
& $sdb devices                                   # expected: emulator-26101  device
& $tz install -n C:\dev\APL-TV\dist\apl-tv-v<version>-dev.wgt -s emulator-26101
& $tz run -p APLTVMedia.TV -s emulator-26101
```

The emulator accepts packages signed with Tizen's default (non-Samsung) certificate; if the install refuses the Samsung profile, build again with a Tizen profile.

In APL TV, add an M3U playlist the emulator can reach. The PC's address as the emulator sees it is `10.0.2.2`; serve the test stream from the PC with `node tools\integration-test\run.js serve` and add the playlist `http://10.0.2.2:8088/list.m3u`, or use your own test playlist.

Send the launcher's Home request the way APL Overlay does (app control with `SkipReload`):

```powershell
& $sdb shell "app_launcher -s APLTVMedia.TV SkipReload Yes tab homekey back APLauncher.Home"
```

| Step | Expected |
|---|---|
| APL TV on the Movies tab, send the request | APL TV switches to its start page, no reload (no splash screen) |
| Play a channel full screen, send the request | start page, channel in the corner, sound continues |
| Send it again (start page with the corner) | APL TV tries to open `APLauncher.Home`; without the launcher installed nothing visible happens |
| Settings › Playback › Back Keeps Playing on, play a channel, Back | channel in the corner, menu usable, Stop (or the corner's Stop) closes it |
| Same with the setting off | Back stops playback as before |

## 5. Samsung screen with Vetro

The full test. The screen and the PC are on the same network, Vetro answers at `http://<screen>:8099/status`. Keep the release packages at hand to go back (APL Launcher Setup › Install, or `03-build-launcher.ps1` without the `dist` file).

### Install

```powershell
cd C:\dev\APL-TV
.\tools\build.ps1 -TizenCli C:\tizen-studio\tools\ide\bin\tizen.bat -Profile <profile> -Dev -Install -Ip <screen> -Launch
cd C:\dev\APL-Launcher
. .\scripts\lib.ps1; Install-ViaVetro -Ip <screen> -Wgt dist\APL-Launcher.wgt
```

Expected: both say *installed*. Check the versions on the screen:

```powershell
$v = { param($c) (Invoke-RestMethod -Uri "http://<screen>:8099/exec" -Method Post -ContentType 'application/json' -Body (@{cmd=$c}|ConvertTo-Json -Compress)).stdout }
& $v "pkgcmd -l | grep -E 'APLauncher|APLTVMedia'"
```

Turn off the launcher's *Automatic updates* setting for the test, so a release does not replace the test build.

### Useful commands during the test

```powershell
& $v "vconftool get memory/appfw/current_fullscreen_appid"   # the app in front
& $v "cat /opt/usr/home/owner/apps_rw/APLauncher/data/start-app"   # At Power-On as APL Overlay saved it
```

A screenshot of the screen: `enlightenment_info -dump_screen -p /tmp/ -n snap.png` through `/exec` (see APL Launcher's `docs/live-testing.md`). Use the real remote for Home: `input_keyevent` does not go through Vetro's rules.

### A. Home in APL TV (launcher: Settings › Remote and Devices › Home in APL TV = *APL TV's Home first*, the default)

| # | Step | Expected |
|---|---|---|
| A1 | Open APL TV from the launcher, go to the Movies tab, press Home | APL TV's start page, no reload, the launcher stays in the background |
| A2 | Press Home again | the launcher, without reloading |
| A3 | Open APL TV again from the launcher, within 10 minutes | APL TV comes back where it was, at once (no cold start). After 10 minutes in the background, *Close Unused Apps* closes it, as before |
| A4 | Play a live channel full screen, press Home | APL TV's start page, the channel in the corner, sound continues |
| A5 | Press Home | the launcher; APL TV keeps running in the background |
| A6 | In APL TV, press Home twice quickly | the App Switcher (as on the launcher) |
| A7 | Hold Home in APL TV | Control Center over APL TV, as before |
| A8 | In another app (YouTube, Netflix), press Home | the launcher at once, as before |
| A9 | Set Home in APL TV to *APL Launcher*, then press Home in APL TV | the launcher at once, as before the change |

### B. At Power-On (launcher: Settings › General & Privacy › At Power-On)

| # | Step | Expected |
|---|---|---|
| B1 | Leave *APL Launcher* (the default), turn the screen off at the remote and on again | the launcher, as before |
| B2 | Choose *APL TV*; check `start-app` (above) | the file holds `apltv` |
| B3 | Restart the screen (`reboot` through `/exec`, or unplug it) | the launcher opens first, then APL TV shortly after, once |
| B4 | After B3, press Home in APL TV | APL TV's start page (A1 rules) |
| B5 | Restart, and open another app as soon as the launcher shows | that app stays in front: APL TV is not forced over it |
| B6 | Choose *APL Launcher* again, restart | the launcher, and APL TV is not opened |

### C. Back Keeps Playing (APL TV: Settings › Playback)

| # | Step | Expected |
|---|---|---|
| C1 | Default (off): play a channel, press Back | playback stops, as before |
| C2 | Turn it on, play a channel full screen, press Back (twice if the bar is shown) | the channel in the corner, sound continues, the menu works |
| C3 | Same with a film | while it plays with the bar shown, Back first hides the bar, a second Back moves it into the corner; when paused, Back moves it into the corner at once |
| C4 | Stop on the remote | the corner closes |

### Report

For each step: the result (as expected or not), the app in front when it went wrong, the time, and `http://<screen>:8765/dev/log` from APL TV (dev build). Put the results in the pull requests' descriptions, with the screen model and Tizen version, as CONTRIBUTING asks.

### Afterwards

Delete `C:\dev\APL-Launcher\dist\apl-launcher-full-v*.wgt`. To go back to the releases: APL Launcher Setup › Install (launcher and APL TV), then turn the launcher's *Automatic updates* back on.

## Run of 2026-12-11 (Christian, part 1 and 2 only)

Git for Windows, Node 20, Python and Tizen Studio's CLI with a Samsung certificate profile (`APLPartner`) were already on this PC, so part 1 needed nothing new. Part 2 (test runner) ran as written: `16 passed, 0 failed` for `tizen`.

WSL 2 was not installed, and setting it up needs admin rights and possibly a restart, so the full APL Launcher package (part 3's WSL build, needed for APL Overlay/APL Boot) was skipped for this run, on request — **section A (Home in APL TV) and B (At Power-On) were not tried**: both need the launcher's native side, which only the WSL build produces. APL TV builds and signs on Windows alone (`tools/build.ps1` only calls `tizen.bat package`, no TV Extensions or emulator needed), so that half was tried on the real screen instead of the emulator:

- Built `apl-tv-v2.1.2-dev.wgt` from the merged branches (#10 + #11 on top of #12) and installed it on the S90H through Vetro (`build.ps1 -Install -Ip ... -Launch`) — installed and launched without errors.
- Section C (Back Keeps Playing) was checked live on the screen (see the results table in the session report) rather than through section 4's emulator commands. Found a real bug this way: Back never sent a live channel or the Guide into the corner (always stopped instead), because `pipCan()` excluded `document.body.in-live`/`in-guide`, which stays set for the whole time such a channel is in fullscreen. The runner's "Back Keeps Playing ON" check for a live channel missed this, since it calls `TV.live.play()` directly without opening the Live tab first, so `in-live` was never set in the test. Fixed on #11's branch, retested live on the screen: works now.
- C3's paused-film case (a single Back goes straight to the corner, no "hide the bar first" step) is VOD-only: `TV.player.state()` drives it (`app/js/osd.js`, the `cornerOnBack` check around line 1936), and live channels pause through the timeshift helper instead, so it cannot be driven through the test runner's synthetic live-only playlist. Read in the code rather than run.

Before: a copy of the installed release (`apl-tv-v2.1.2.wgt`, from the GitHub release) was kept for rollback.
