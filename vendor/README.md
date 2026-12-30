# PDF.js

Vendored files from `pdfjs-dist@4.10.38` (modern build):

- `pdf.min.js` — `build/pdf.min.mjs` bundled as a classic IIFE with esbuild (content scripts cannot load ES modules)
- `pdf.worker.min.js` — `build/pdf.worker.min.mjs`

Rebuild `pdf.min.js` with:

```sh
npx esbuild pdf.min.mjs --bundle --format=iife --global-name=pdfjsLib --minify --outfile=pdf.min.js
```

License: Apache-2.0 (see `LICENSE`).
Source: https://www.npmjs.com/package/pdfjs-dist/v/4.10.38
