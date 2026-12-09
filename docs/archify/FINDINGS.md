# Archify validation

## Install
- Archify + archify-pr installed globally for Cursor (`~/.agents/skills/archify`)
- `archify doctor` passed

## Target architecture
- Diagram: [beasttv-target.architecture.html](beasttv-target.architecture.html)
- Source: [beasttv-target.architecture.json](beasttv-target.architecture.json)

## Code analysis (`docs/archify/baseline`)
- Language adapter: TypeScript (covers JS)
- Findings: 59 (0 error, 23 warning, 36 info)
- Top signals (mostly pre-existing concentration):
  - `js/home.js` size / `handleKey` complexity
  - stale `.build/js/*` duplicates (now gitignored)
- Keep TV specifics in `platform.js` / `keys.js`; avoid growing `home.js` / `app.js` for packaging

## Folded into implementation
- `CinemaPlatform` + multi-key maps
- Credentials removed from config; phone QR + form login
- EPG now/next isolated in `xtream.js` with UI consumers only
