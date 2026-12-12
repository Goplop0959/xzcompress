# xzcompress

Client-side XZ compression/decompression API, hosted on GitHub Pages.

Site: https://Goplop0959.github.io/xzcompress/

## Endpoints

All responses are JSON. All logic runs in the browser (CustomEncoder.js port + lzma-wasm WebAssembly).

**Compress** — `GET /compress/string?text={encodedtext}`

`text` must already be encoded with `CustomDeterministicEncoder` (see `custom-encoder.js`, a port of `CustomEncoder.py`).

```json
{
  "Compressed": "Base64EncodedXZCompressedText",
  "OriginalSize": 123,
  "NewSize": 45,
  "PercentCompressed": 63.41,
  "SHA256HashOriginal": "...",
  "SHA256HashCompressed": "..."
}
```

- `SHA256HashOriginal` = SHA-256 of the raw decoded text (un-custom-encoded).
- `SHA256HashCompressed` = SHA-256 of the base64-encoded XZ compressed text.
- `PercentCompressed` = `(1 - NewSize / OriginalSize) * 100`.

**Decompress** — `GET /decompress/compressed?xz=Base64EncodedXZCompressedText`

```json
{
  "DecompressedString": "the original decoded text",
  "SHA256HashCompressed": "...",
  "SHA256HashOriginal": "..."
}
```

- `SHA256HashCompressed` = SHA-256 of the `xz` parameter itself (the base64-encoded XZ compressed text).
- `SHA256HashOriginal` = SHA-256 of the decompressed text.

**Docs** — `GET /docs` (dark mode)

## Files

| File | Purpose |
|------|---------|
| `index.html` | Home page / SPA shell |
| `404.html` | GitHub Pages SPA fallback (routes any path to the app) |
| `docs.html` | Dark-mode API documentation |
| `app.js` | Routing, compress/decompress API logic |
| `custom-encoder.js` | JS port of `CustomEncoder.py` |
| `vendor/lzma-wasm.js` | Vendored lzma-wasm@1.0.7 (MIT OR Apache-2.0) XZ WebAssembly |
| `style.css` | Styles |
| `CustomEncoder.py` | Original Python encoder (reference) |

## How it works

Because GitHub Pages is static hosting, the whole API is client-side:

1. `text` (CustomEncoded) → `CustomDeterministicEncoder.decode` → raw text
2. Raw text → UTF-8 bytes → XZ compress (WASM) → base64
3. SHA-256 hashes via the browser Web Crypto API
4. Result rendered as JSON

## Local development

```bash
# any static file server, e.g.
npx serve .
# then open http://localhost:3000/compress/string?text=...
```

## Deploy

Pushes to `main` deploy to GitHub Pages (repo root).
