# Havenly logo

Chosen 2026-11-18: option B (roof-h icon) with the plain wordmark. It stays separate from the Havenly tees brand and should not be mixed with it.

## The pieces
- **Mark (the roof-h):** a lowercase "h" whose arch is a pitched roof, drawn as two rounded strokes. Master: `logo-mark.svg`. In the app: `RoofH` in `src/components/Brand.tsx`.
- **Colour (2026-11-28):** berry `#C8234F` is the main colour (it replaced oxblood `#7A2433`). In dark mode berry as a fill is `#D92B5A` and as text or the mark `#FF6B8E`.
- **Wordmark:** lowercase `havenly` in Schibsted Grotesk ExtraBold, ink `#1C1418`, with a full stop in berry `#C8234F`. In the app: `Wordmark` in `src/components/Brand.tsx`.
- **App icon:** the mark in cream `#FBF5EA` on berry `#C8234F`, filling the square (the phone rounds the corners). Files: `assets/icon.png` (1024, no transparency), `assets/adaptive-icon.png` (Android foreground, 1024, transparent, mark at half height so it sits inside the safe zone; the background colour `#C8234F` is set in `app.json`), `assets/favicon.png` (256, rounded). Splash: `assets/splash.png` (969 x 241, the wordmark on the ground `#FBF7F2`, set in `app.json`).
- **Dark theme:** wordmark in cream `#FBF5EA` with a full stop `#FF6B8E`; mark in `#FF6B8E` (`logo-mark-dark.svg`). Inside the app `RoofH` and `Wordmark` switch by themselves. Dark splash: `assets/splash-dark.png` on `#141012`. The app icon stays the same in both themes.
- **Making the PNGs again:** `node scripts/render-brand-assets.mjs` draws all five from the mark's path and the font in `node_modules`, using the headless Chromium on this Mac (no extra package).
- Overview: `logo-sheet.png` (still shows the oxblood colours from 2026-11-18).

## Use
- Mark and wordmark can sit side by side or alone. Give each clear space equal to the mark's stroke width.
- Do not recolour, outline, stretch, add shadows or gradients, or place it on a busy photo.
- Do not combine it with the tees brand's logo.
- The mark reads down to 32 px (browser tab). Below that use the wordmark only.

## Still to do
- The app store listing images, once developer accounts exist.
- The old coral and script logo may still appear in places outside this repo (Instagram profile picture, documents, Vercel project icon).
