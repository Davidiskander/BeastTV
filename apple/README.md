# Beast TV — Apple (Capacitor)

Shared web assets load inside a Capacitor WKWebView for **iPhone**, **iPad**, and **Mac** (Designed for iPad / Mac Catalyst).

## Prerequisites

- macOS with Xcode 15+ (this project was added under Xcode 26)
- Node.js 18+
- Apple Developer signing team (device / TestFlight); Simulator needs none

## Build

From the repo root:

```bash
npm install
npm run build:apple   # stages www/ (no secrets) + cap sync ios
npm run open:ios      # opens ios/App/App.xcodeproj
```

Or stage only:

```bash
npm run stage:apple
```

`tools/stage-capacitor.js` copies `index.html`, `pair.html`, `js/`, `css/`, `assets/`, `vendor/`, `playlists/`, and `config.example.js` into `www/`. It **never** copies your developer `config.local.js`; it writes an empty stub instead. Credentials stay in device `localStorage` after login.

## Run destinations

In Xcode, choose a scheme destination:

| Destination | Notes |
|-------------|--------|
| iPhone simulator / device | Portrait + landscape |
| iPad simulator / device | Universal iPhone+iPad target (`TARGETED_DEVICE_FAMILY = 1,2`) |
| Mac (Designed for iPad) | Same iPad build on Apple silicon Macs (App Store / TestFlight). **Mac Catalyst is off** — Capacitor’s SPM xcframeworks do not include a Catalyst slice. |

Bundle ID: `com.beasttv.cinema`.

## Networking

`Info.plist` allows arbitrary HTTP loads (ATS) so Xtream / M3U hosts that are not HTTPS still work. Playback uses native HLS when possible, else vendored `vendor/hls.min.js`.

## Login

Use the on-device Xtream form (and profiles). Phone QR pairing remains for **TV ↔ phone** over the LAN server (`npm run serve`); the Apple apps do not need the pair bridge for their own sign-in.

## Plugins

`@capacitor/app`, `@capacitor/status-bar`, `@capacitor/splash-screen`, `@capacitor/keyboard` are wired via Capacitor SPM. Status bar / splash defaults are set in `capacitor.config.json`; `js/platform.js` hides the native splash as soon as the web app loads (HTML splash takes over).

## Simulator console noise

Safe to ignore in the iOS Simulator:

- `hapticpatternlibrary.plist` / `CHHapticPattern` — Simulator keyboard haptics, missing system file
- `Failed to resolve host network app id` / `CA Event` launch metrics — system logging
- `Unable to hide query parameters from script` / `RTIInputSystemClient` — WebKit / keyboard session chatter
- Slow WebContent/GPU/Networking process launch on first run — cold Simulator; much faster on a device

The only splash-related warning we care about is Capacitor’s auto-hide timeout; that is disabled (`launchAutoHide: false`) and `SplashScreen.hide()` runs from `js/platform.js`.


## Security notes

- Xtream passwords on device use Keychain (`@aparajita/capacitor-secure-storage`).
- ATS does not allow arbitrary cleartext app-wide; media/WebView exceptions remain for IPTV streams.
- Prefer HTTPS server URLs; HTTP sign-in asks for confirmation.
