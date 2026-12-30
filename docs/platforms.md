# Beast TV platforms

Shared UI lives at the repo root (`index.html`, `js/`, `css/`, `vendor/`). Thin packs wrap it per platform.

| Platform | Package | Notes |
|----------|---------|--------|
| Samsung Tizen 6+ | `config.xml` → `.wgt` | Primary; media keys via `tv.inputdevice` allowlist |
| LG webOS | `python3 webos/build.py` → `dist/BeastTV-webos.ipk` | Use `--hd` for 1280×720 non-4K sets |
| Android / Google TV / Fire TV | See `android/README.md` | Leanback WebView shell over the same assets |
| iPhone / iPad / Mac | `npm run build:apple` → `ios/` | Capacitor hybrid; Mac via Designed for iPad (see `apple/README.md`) |
| Desktop / LAN | `node tools/dev-server.js` | Phone QR login over Wi‑Fi; `/api/proxy` bypasses browser CORS for Xtream |

## Login

Credentials are **never** stored in config files. Sign in on the device form, or (on TV) scan the QR while the app is served over LAN (`tools/dev-server.js`). After success, the household is kept in `localStorage` only.

Apple apps use the on-device form; QR pairing is for TV ↔ phone, not required for Capacitor sign-in.

## Playback

1. Native HLS when the engine supports it  
2. Else vendored `vendor/hls.min.js` (no CDN)

## Keys

`js/platform.js` detects `tizen` | `webos` | `androidtv` | `firetv` | `android` | `ios` | `ipados` | `mac` | `browser`.  
Pointer platforms (`browser`, `android`, `ios`, `ipados`, `mac`) use click/touch browse; TV platforms keep remote focus.  
`js/keys.js` maps Back (`10009` / `461` / `4`) and only registers Tizen media/color keys.

## Layout

Shared CSS uses a **tv vs touch** axis (`data-layout`), not per-OEM forks. Touch density lives in `css/touch.css`. See [`layout.md`](layout.md).

```bash
npm run test:layout          # Playwright overflow + screenshots
npm run test:layout:update   # refresh baselines
```

## Apple build

```bash
npm run build:apple
npm run open:ios
```

Staging never ships `config.local.js` secrets. Details: [`apple/README.md`](../apple/README.md).
