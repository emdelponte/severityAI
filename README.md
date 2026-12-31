# SeverityAI

A minimal, phone-first web app to estimate plant disease severity from a leaf image,
part of the TraineR2 family.

After the splash screen the app opens empty, with a short guide (photograph the target
plant organ in the foreground, on any background, select the leaf, tap the lesions), an optional animated tutorial made of real screens of the app, and a **See an example** link
that loads a real leaf photo, unmarked, to practise on. That photo has a busy background, so
it opens with AI leaf selection on; your own photos still start with selection by color.

1. **Leaf**, in one of two ways:
   - **By color:** tap the background (a plain, single-color background works best) and
     slide the threshold until only the leaf is left uncovered.
   - **AI (tap the leaf):** for complex backgrounds. Tap the leaf and a Segment Anything
     model (SlimSAM, `Xenova/slimsam-77-uniform`, through Transformers.js 3.8.1) outlines
     it. Tap again to add missing parts, or switch to "Tap removes" to exclude areas.
     The model (tens of MB) downloads from Hugging Face on first use and runs in the
     browser (WebGPU when available, otherwise WebAssembly); the image stays on the device.
     Holes inside the leaf mask are filled, so lesions always count as leaf.
2. **Lesions:** tap a lesion and slide the threshold until the pink covers the lesions.
   Tap other lesion colors to add them. Use **Outline lesions** to check the edges.

Severity = lesion pixels ÷ leaf pixels.

The app opens with a splash screen; while it is shown, the AI model starts downloading in
the background, so it is usually ready by the time AI selection is used. Once AI selection has been
used on a device, new photos are analyzed ahead there, even while selecting by color.

Everything runs in the browser: images are never uploaded anywhere. Colors are compared
in CIELAB with lightness weighted half, and the first tap in each step starts from an
automatic (Otsu) threshold. Large images are scaled to at most 1200 px on the longest side.

Saved measurements stay in the browser and can be copied as CSV
(sample, leaf_px, lesion_px, severity_pct, leaf_method, thresholds, time).

The app is `index.html` plus `vendor/`, which holds Transformers.js 3.8.1 and its ONNX Runtime
files (copied unmodified from the npm package `@huggingface/transformers`), so the AI library
loads from the app's own site. If they are missing, the app falls back to the jsDelivr CDN.
Downloads that fail are retried.

On the site the app can be installed on a phone or computer (`manifest.webmanifest`, `icons/`), and
`sw.js` keeps it on the device. After one visit with internet, once it says "Ready to use offline",
it opens and works with no connection, AI selection included. A new file that the app uses must be added to
`FILES` in `sw.js`. The screens of the animated tutorial are in `guide/`; when the look of
the app changes, make them again with `node guide/capture.js`. Fonts in `fonts/`: Inter and Space Grotesk.
The **About the app** link in the footer opens a page written once in each language in `index.html` (`#about`).
The interface is in Portuguese and English, chosen on the entry screen and remembered on the device; the first
time it follows the language of the phone. The translations are the `PT` list in `index.html`, with the English text as key. The CSV is
the same in both languages.
The version number is in the footer. Raise it in `index.html` (`<meta name="version">`) and `package.json` on
every change that goes online: an open app compares it with the site's and offers to update.
`npm test` checks all this with Playwright (the first run downloads the model, about 14 MB).

Publish the whole folder, not only `index.html`. To publish it with GitHub Pages:
Settings → Pages → Deploy from a branch → `main`, `/ (root)`.

## License

Copyright (C) 2026 Emerson M. Del Ponte and Universidade Federal de Viçosa (UFV).
SeverityAI is free software under the GNU General Public License version 3 (see `LICENSE`), with no warranty.

Third-party components and their licenses (the texts are kept beside the files): Transformers.js (Apache 2.0), ONNX Runtime
(MIT), Inter and Space Grotesk (SIL OFL 1.1). The SlimSAM model, downloaded from Hugging Face, is Apache 2.0.
If a component changes, update the list in the About page too.
