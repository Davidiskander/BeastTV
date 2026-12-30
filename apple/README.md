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

## Signing (required for a physical iPhone / Mac destination)

Simulator builds do **not** need a team. Device / “My Mac (Designed for iPad)” builds fail with:

`Signing for "App" requires a development team`

Fix once in Xcode:

1. Open `ios/App/App.xcodeproj` (`npm run open:ios`).
2. Select the **App** target → **Signing & Capabilities**.
3. Enable **Automatically manage signing**.
4. Set **Team** to your Apple ID. If the list is empty: **Xcode → Settings → Accounts → +** and sign in. A free Personal Team is enough for your own phone.
5. Pick **David’s iPhone** (or a Simulator) as the run destination and press **Run**.

On the phone the first time: trust the developer under **Settings → General → VPN & Device Management**.
## Networking

`Info.plist` sets `NSAllowsArbitraryLoads` **on**. That is required because `CapacitorHttp` talks over native URLSession (ATS WebContent exceptions do not apply), and many Xtream hosts are cleartext `http://…:8080`. On touch login, scheme-less hosts prefer HTTPS first, then offer an explicit HTTP retry; typed `http://…` shows an inline warning before credentials are sent. Playback uses native HLS when possible, else vendored `vendor/hls.min.js`.

## Login

Use the on-device Xtream form (and profiles), or Settings → Playlists with an optional username/password for authenticated M3U URLs. Phone QR pairing remains for **TV ↔ phone** over the LAN server (`npm run serve`); the Apple apps do not need the pair bridge for their own sign-in.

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
- ATS allows arbitrary loads so native `CapacitorHttp` can reach HTTP IPTV APIs (WebContent-only exceptions are not enough).
- `CapacitorHttp` is enabled so Xtream / M3U `fetch` uses native URLSession (avoids WKWebView CORS “Load failed”).
- Prefer HTTPS server URLs; HTTP sign-in asks for confirmation.
