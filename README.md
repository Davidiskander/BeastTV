# Beast TV

IPTV / Xtream client with one shared web UI for Samsung Tizen, LG webOS, Apple (iPhone / iPad / Mac), Android TV / Fire TV, and desktop browsers.

Credentials are entered on-device (or via phone QR on TV). They are **never** stored in config files — do not commit `config.local.js`.

## Prerequisites

- **Node.js 18+**
- Platform tools as needed (Xcode for Apple, Tizen Studio for Samsung, webOS CLI optional for LG)

## Setup (recommended)

Clone, then use the interactive wizard — or the non-interactive flags for CI / scripts:

```bash
git clone https://github.com/Davidiskander/BeastTV.git
cd BeastTV

npm run setup              # menu: install, config, doctor, serve, builds
npm run setup -- --yes     # auto: npm install + config.local.js + doctor
npm run doctor             # check Node, deps, and platform tooling
```

Useful one-shots:

```bash
npm run setup -- --install
npm run setup -- --config
npm run setup -- --platform serve
npm run setup -- --platform apple
npm run setup -- --platform webos
npm run setup -- --platform webos-hd
npm run setup -- --open-ios
npm run setup -- --help
```

`config.local.js` is created from `config.example.js` when missing. It is gitignored — never put Xtream credentials there.

## Quick start (desktop / LAN)

```bash
npm run serve
# or: npm run setup -- --platform serve --port 8765
```

Open `http://<your-lan-ip>:8765/` on a browser or smart TV. Pairing page: `/pair.html`.

The LAN server proxies Xtream and playlist requests at `/api/proxy`, so browser login works even when the provider sends no CORS headers. Packaged TV and Apple apps still call the provider directly.

---

## Platforms

| Platform | How to build / run | Details |
|----------|--------------------|---------|
| Desktop / LAN | `npm run serve` | Dev server + QR pairing |
| Samsung Tizen 6+ | Package `config.xml` → `.wgt` | [Tizen](#samsung-tizen) |
| LG webOS | `npm run build:webos` | [webOS](#lg-webos) |
| iPhone / iPad / Mac | `npm run build:apple` | [Apple](#apple-iphone--ipad--mac) |
| Android / Google TV / Fire TV | WebView / Capacitor shell | [Android](#android--google-tv--fire-tv) |

Shared assets live at the repo root (`index.html`, `js/`, `css/`, `vendor/`, `assets/`, `playlists/`). Platform packs wrap those files — never ship secrets.

---

### Samsung Tizen

Primary TV target (Tizen 6+ / Samsung TV).

1. Install [Tizen Studio](https://developer.tizen.org/) with the **TV** extension and a TV certificate.
2. Open this project (`.tproject` targets `tv-samsung-6.0`).
3. Build / run on the emulator, or package a `.wgt` and install on a developer-mode TV.

`config.xml` allows internet access and remote media keys (`tv.inputdevice`). Package id: `CinemaIPTV.BeastTV`.

---

### LG webOS

```bash
npm run build:webos      # 1920×1080
npm run build:webos:hd   # 1280×720 for non-4K sets
```

Output: `dist/BeastTV-webos.ipk` (uses `ares-package` when the [webOS CLI](https://webostv.developer.lge.com/develop/tools/cli-installation) is installed; otherwise a zip-based fallback).

Install on a developer-mode TV with `ares-install`, or sideload via Developer Mode app.

---

### Apple (iPhone / iPad / Mac)

Requires **macOS + Xcode 15+** and an Apple Developer team for devices / TestFlight.

```bash
npm run build:apple   # stages www/ (no secrets) + cap sync ios
npm run open:ios      # opens ios/App/App.xcodeproj
```

In Xcode, pick a destination:

| Destination | Notes |
|-------------|--------|
| iPhone | Simulator or device |
| iPad | Universal target |
| Mac (Designed for iPad) | Apple silicon; Mac Catalyst is off |

Bundle ID: `com.beasttv.cinema`. Sign in with the on-device form — QR pairing is for TV ↔ phone, not required here.

More detail: [`apple/README.md`](apple/README.md).

---

### Android / Google TV / Fire TV

Shared web assets load in a leanback WebView. There is no checked-in Android project yet — scaffold with Capacitor (or Cordova) and point `webDir` at a staged copy of the root assets (`index.html`, `js/`, `css/`, `assets/`, `vendor/`, `pair.html`).

Manifest tips:

- `android.software.leanback`
- `android.hardware.touchscreen` → `required=false`
- Launcher categories: `LEANBACK_LAUNCHER` (and Fire: `amazon.intent.category.LAUNCHER`)

```bash
adb install -r BeastTV.apk
```

More detail: [`android/README.md`](android/README.md).

---

## Login

1. **On-device form** — enter Xtream / playlist credentials in the app.
2. **QR pairing (TV)** — run `npm run serve`, open the app on the TV over LAN, scan with a phone on the same network.

After a successful login, the household stays in device storage only (`localStorage`; Keychain on Apple for passwords).

## Playback

1. Native HLS when the engine supports it  
2. Otherwise vendored `vendor/hls.min.js` (no CDN)

## Tests

```bash
npm test                 # unit tests
npm run test:layout      # Playwright layout + screenshots
```

## Project layout

```
index.html, pair.html   App shells
js/, css/, vendor/      Shared UI + player
playlists/              Sample M3U lists
config.xml              Tizen widget
webos/                  webOS package + build
ios/                    Capacitor iOS project
android/, apple/        Platform notes
tools/setup.js          Interactive / automated setup
tools/doctor.js         Environment checks
tools/dev-server.js     LAN server + pair API
docs/platforms.md       Platform matrix & architecture notes
```

## Docs

- [`docs/platforms.md`](docs/platforms.md) — platform matrix, keys, layout axis  
- [`docs/layout.md`](docs/layout.md) — TV vs touch layout  
- [`apple/README.md`](apple/README.md) — Capacitor / Xcode  
- [`android/README.md`](android/README.md) — Android TV shell
