# Alineo brand assets

Prepared from the selected `alineo-logo.png` artwork at the repository root.

- `alineo-mark-{64,128,256,512,1024}.png`: square, transparent symbol exports for UI and high-density displays.
- `alineo-wordmark-dark.png` / `alineo-wordmark-light.png`: transparent ALINEO wordmark for light and dark surfaces.
- `alineo-lockup-{dark,light}-{1x,2x,3x}.png`: horizontal mark + wordmark at 490 × 112, 980 × 224 and 1470 × 336 px.
- `alineo-lockup-{dark,light}.svg` and `alineo-mark.svg`: SVG containers with the selected, high-resolution PNG artwork embedded. These preserve the raster source; they are not path-traced vector artwork.
- `alineo-app-icon.png`: 1024 × 1024 app icon with a light tile behind the symbol.
- `favicon-{16,32,48}.png` and `favicon.ico`: browser icon sizes.

The mobile app uses the mark and theme-aware wordmark in `src/brand.tsx`; Expo's app icon and web favicon are configured in `app.json`.
