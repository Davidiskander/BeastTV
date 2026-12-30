# Beast TV layout axis

One shared web root. Packs (Tizen, webOS, Capacitor) stay thin wrappers. Density splits on a **layout axis**, not one stylesheet per OEM.

## Axes

| Attribute / class | Set by | Meaning |
|-------------------|--------|---------|
| `data-layout="tv"` | `js/platform.js` when `isTv()` | Fixed 1920×1080 remote UI (`css/app.css`) |
| `data-layout="touch"` | `js/platform.js` when `isPointerBrowse()` | Phone / tablet / Mac / desktop browser (`css/touch.css`) |
| `data-platform` | same | SKU hint (`tizen`, `ios`, …) for safe-area / shells |
| `js-pointer` | touch layout | Native shelf scroll instead of TV transform windowing |

Force an axis in DevTools or tests:

```js
window.__CINEMA_LAYOUT_OVERRIDE__ = 'touch'; // or 'tv'
location.reload();
```

## Files

- [`css/app.css`](../css/app.css) — TV default (unchanged for TV packs)
- [`css/touch.css`](../css/touch.css) — gutters, hero, cards, settings stack, modals, episodes, player sheet
- [`js/platform.js`](../js/platform.js) — sets `data-layout` + device viewport for touch
- [`js/home.js`](../js/home.js) — `cardStride()` matches touch card widths

## Density (touch)

- Gutters ~16–28px; hero `min(42vh, 280px)`; titles ~22–32px
- Cards: landscape `min(72vw, 280px)`, portrait `min(40vw, 140px)`
- Phone (`max-width: 900px`): settings/episodes nav scrolls horizontally; episode rows stack
- Tablet/Mac (`min-width: 901px`): two-column settings; roomier hero/cards

## Dev loop

```bash
npm run serve          # open DevTools device mode; toggle data-layout
npm run test:layout    # Playwright overflow + screenshots
npm run test:layout:update
npm run build:apple    # after CSS/JS changes for Capacitor
```

## Layout tests

[`test/layout/layout.spec.js`](../test/layout/layout.spec.js) matrix:

| Profile | Viewport | Layout |
|---------|----------|--------|
| tv-1080 | 1920×1080 | tv |
| tv-hd | 1280×720 | tv |
| phone-ios | 390×844 | touch |
| phone-android | 360×800 | touch |
| tablet-ipad | 768×1024 | touch |
| mac-touch | 1280×800 | touch |

Behavior specs (no shared assertion loop):

| File | Axis |
|------|------|
| `test/layout/touch.behavior.spec.js` | scroll, static splash, busy spinner, live-only tabs, landscape player class |
| `test/layout/tv.behavior.spec.js` | liquid splash, all four tabs, no forced player rotate |

Each screen checks smoke selectors, **horizontal overflow** of key chrome, and a screenshot under `test/layout/layout.spec.js-snapshots/`.


## Touch login

On `data-layout=touch`, login is **form-first** (Netflix/Disney+-style): logo, “Sign in”, Server / Username / Password, Continue. The TV QR **pair panel is hidden** — pairing remains TV-only.

Sizing uses login component tokens on `html[data-layout="touch"]` (`--login-title-size`, `--login-input-size`, `--login-card-max`, …) mapped to Beast semantic colors in [`css/tokens.css`](../css/tokens.css).

## Login security (Capacitor)

1. Household **password** is stored in the iOS Keychain via `@aparajita/capacitor-secure-storage` — not plaintext `localStorage`.
2. Bare server hosts prefer **HTTPS** on touch; HTTP login requires an explicit confirm.
3. iOS ATS: `NSAllowsArbitraryLoads` on — required for CapacitorHttp cleartext IPTV APIs (WebContent exceptions do not cover native URLSession).
4. Stream URLs that embed credentials are never logged in full (`CinemaXtream.redactUrl`).
5. Login hints/errors use `textContent`; password field disables autocapitalize/autocorrect/spellcheck.
