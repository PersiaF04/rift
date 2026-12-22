# Store listing

- `listing.json`, `privacy-labels.json`: App Store and Play copy, age rating and privacy labels (keyed to `docs/data-inventory.md`).
- Capture screenshots and the preview video from the Expo web export (needs Chrome and ffmpeg):
  `node apps/mobile/store/capture.mjs --out DIR [--web-dir DIR]`.
  A web export is not a native render, so re-capture before submission.
- Readiness gate: `node apps/mobile/store/readiness.mjs [--strict]`. Strict mode fails while `reviewStatus` is not `approved`; only the owner sets that after reviewing the copy.
- Before submission also wait on the live legal URLs and final capture (#13, #15, #79, #106).
