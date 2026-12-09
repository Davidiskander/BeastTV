# Beast TV — Android / Google TV / Fire TV shell

Shared web assets (`../`) load inside a leanback WebView. Prefer Capacitor or Cordova TV templates.

## Target

- Android 8+ / Google TV / Fire OS
- Landscape, `LEANBACK_LAUNCHER`, touchscreen optional
- Same `www` content as Tizen/webOS (never ship `config.local.js` secrets)

## Suggested Capacitor setup

```bash
npm create @capacitor/app@latest beasttv-android -- --template app
# Point webDir at a staged copy of the Beast TV root (index.html, js, css, assets, vendor, pair.html)
```

Manifest extras:

- `android.software.leanback`
- `android.hardware.touchscreen` required=false
- Categories: `LEANBACK_LAUNCHER` and (Fire) `amazon.intent.category.LAUNCHER`

Phone QR pairing works when the WebView can reach a LAN pair endpoint; wire `CinemaPairLogin.acceptFromBridge` from a tiny native HTTP helper if you host pairing inside the APK.

## Sideload

```bash
adb install -r BeastTV.apk
```

Use wireless debugging on Chromecast with Google TV when port 5555 is refused.
