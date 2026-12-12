import { initWasm, compress as xzCompress, decompress as xzDecompress } from "./vendor/lzma-wasm.js";
import { CustomDeterministicEncoder } from "./custom-encoder.js";

const BASE = window.__BASE || "/";
const ICON_ICO = "https://raw.githubusercontent.com/Goplop0959/EKF/refs/heads/main/cutecat.ico";
const ICON_PNG = "https://raw.githubusercontent.com/Goplop0959/EKF/refs/heads/main/cutecat.png";

function $(sel, root = document) {
  return root.querySelector(sel);
}

function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    const chunk = bytes.subarray(i, i + 8192);
    bin += String.fromCharCode(...chunk);
  }
  return btoa(bin);
}

function base64ToBytes(str) {
  const bin = atob(str);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function sha256(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const arr = new Uint8Array(hash);
  let hex = "";
  for (const b of arr) hex += b.toString(16).padStart(2, "0");
  return hex;
}

function escapeHtml(unsafe) {
  return String(unsafe).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[c]));
}

function setTitle(text) {
  document.title = text;
  const h = $("h1");
  if (h) h.textContent = text;
}

function renderJsonBlock(container, data, raw) {
  container.innerHTML = "";
  if (raw) {
    container.classList.add("raw-mode");
    const note = document.createElement("p");
    note.textContent = "Raw JSON output (&raw=true) — copy the JSON between the markers below";
    container.appendChild(note);
    const start = document.createElement("p");
    start.style.margin = "0";
    start.style.fontFamily = "monospace";
    start.style.color = "#94a3b8";
    start.textContent = "___JSON_START___";
    container.appendChild(start);
    const pre = document.createElement("pre");
    pre.textContent = JSON.stringify(data, null, 2);
    container.appendChild(pre);
    const end = document.createElement("p");
    end.style.margin = "0";
    end.style.fontFamily = "monospace";
    end.style.color = "#94a3b8";
    end.textContent = "___JSON_END___";
    container.appendChild(end);
    const hint = document.createElement("p");
    hint.textContent = "Roblox HttpService: split the response on '___JSON_START___' and '___JSON_END___' to get pure JSON.";
    hint.style.fontSize = "0.8rem";
    hint.style.opacity = "0.6";
    container.appendChild(hint);
    return;
  }
  const pre = document.createElement("pre");
  pre.textContent = JSON.stringify(data, null, 2);
  container.appendChild(pre);

  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "Copy JSON";
  btn.onclick = () => {
    navigator.clipboard.writeText(pre.textContent);
    btn.textContent = "Copied!";
    setTimeout(() => { btn.textContent = "Copy JSON"; }, 1200);
  };
  container.appendChild(btn);
}

function renderError(container, message, raw) {
  container.innerHTML = "";
  if (raw) {
    container.classList.add("raw-mode");
    const note = document.createElement("p");
    note.textContent = "Raw JSON output (&raw=true) — copy the JSON between the markers below";
    container.appendChild(note);
    const start = document.createElement("p");
    start.style.margin = "0";
    start.style.fontFamily = "monospace";
    start.style.color = "#94a3b8";
    start.textContent = "___JSON_START___";
    container.appendChild(start);
    const pre = document.createElement("pre");
    pre.style.color = "#ef4444";
    pre.textContent = JSON.stringify({ error: message }, null, 2);
    container.appendChild(pre);
    const end = document.createElement("p");
    end.style.margin = "0";
    end.style.fontFamily = "monospace";
    end.style.color = "#94a3b8";
    end.textContent = "___JSON_END___";
    container.appendChild(end);
    return;
  }
  const pre = document.createElement("pre");
  pre.style.color = "#ef4444";
  pre.textContent = JSON.stringify({ error: message }, null, 2);
  container.appendChild(pre);
}

function apiHeader(endpoint) {
  const box = $("api-header");
  if (box) {
    box.innerHTML = "";
    const b = document.createElement("div");
    b.style.fontFamily = "monospace";
    b.style.fontSize = "0.9rem";
    b.style.opacity = "0.8";
    b.textContent = BASE + endpoint;
    box.appendChild(b);
  }
}

const wasmReady = initWasm();

async function handleCompress() {
  const params = new URLSearchParams(window.location.search);
  const text = params.get("text");
  const raw = params.get("raw") === "true" || params.get("raw") === "1";
  const out = $("#output");
  if (!raw) apiHeader("/compress/string?text={encodedtext}");

  if (text === null) {
    renderError(out, 'Missing query parameter "text". Usage: GET ' + BASE + '/compress/string?text={encodedtext}&raw=true', raw);
    return;
  }

  let original;
  try {
    original = CustomDeterministicEncoder.decode(text);
  } catch (e) {
    renderError(out, `Invalid CustomEncoded text: ${e.message}`, raw);
    return;
  }

  try {
    await wasmReady;
    const originalBytes = new TextEncoder().encode(original);
    const compressed = xzCompress(originalBytes, { format: "xz", level: 6 });
    const compressedBase64 = bytesToBase64(compressed);

    const originalSize = originalBytes.length;
    const newSize = compressed.length;
    const percent = originalSize === 0 ? 0 : Number(((1 - newSize / originalSize) * 100).toFixed(2));

    const [shaOriginal, shaCompressed] = await Promise.all([
      sha256(original),
      sha256(compressedBase64)
    ]);

    renderJsonBlock(out, {
      Compressed: compressedBase64,
      OriginalSize: originalSize,
      NewSize: newSize,
      PercentCompressed: percent,
      SHA256HashOriginal: shaOriginal,
      SHA256HashCompressed: shaCompressed
    }, raw);
  } catch (e) {
    renderError(out, e.message, raw);
  }
}

async function handleDecompress() {
  const params = new URLSearchParams(window.location.search);
  const xz = params.get("xz");
  const raw = params.get("raw") === "true" || params.get("raw") === "1";
  const out = $("#output");
  if (!raw) apiHeader("/decompress/compressed?xz=Base64EncodedXZCompressedText");

  if (xz === null) {
    renderError(out, 'Missing query parameter "xz". Usage: GET ' + BASE + '/decompress/compressed?xz=Base64EncodedXZCompressedText&raw=true', raw);
    return;
  }

  try {
    const compressedBytes = base64ToBytes(xz);
    await wasmReady;
    const decompressed = xzDecompress(compressedBytes, { memLimit: 256 * 1024 * 1024 });
    const text = new TextDecoder().decode(decompressed);

    // compressed hash = SHA256 of the base64 encoded xz compressed text
    // original hash = SHA256 of the raw (un-custom-encoded) decompressed text
    const [shaCompressed, shaOriginal] = await Promise.all([
      sha256(xz),
      sha256(text)
    ]);

    renderJsonBlock(out, {
      DecompressedString: text,
      SHA256HashCompressed: shaCompressed,
      SHA256HashOriginal: shaOriginal
    }, raw);
  } catch (e) {
    renderError(out, e.message, raw);
  }
}

function renderHome(container, hint) {
  container.innerHTML = "";

  const title = document.createElement("h2");
  title.textContent = "xzcompress — XZ Compression API";
  container.appendChild(title);

  const icon = document.createElement("img");
  icon.src = ICON_PNG;
  icon.alt = "xzcompress";
  icon.style.width = "64px";
  icon.style.height = "64px";
  icon.style.margin = "12px 0";
  container.appendChild(icon);

  const desc = document.createElement("p");
  desc.innerHTML = "Client-side XZ compression/decompression API.<br>" +
    "Text is encoded/decoded with <code>CustomDeterministicEncoder</code> (ported from CustomEncoder.py).<br>" +
    "All responses are JSON. Powered by WebAssembly (lzma-wasm).";
  container.appendChild(desc);

  const ref = document.createElement("div");
  ref.style.marginTop = "16px";
  ref.innerHTML = `
    <h3>Endpoints</h3>
    <ul>
      <li><code>GET /compress/string?text={encodedtext}</code> &rarr; compresses CustomEncoded text, returns JSON</li>
      <li><code>GET /decompress/compressed?xz=Base64EncodedXZCompressedText</code> &rarr; decompresses, returns JSON</li>
      <li><code>/docs</code> &rarr; API documentation (dark mode)</li>
    </ul>
  `;
  container.appendChild(ref);

  if (hint) {
    const err = document.createElement("p");
    err.style.color = "#ff6b6b";
    err.textContent = hint;
    container.insertBefore(err, ref);
  }

  // Custom encoder demo
  const demo = document.createElement("div");
  demo.style.marginTop = "24px";
  demo.innerHTML = `
    <h3>Custom Encoder demo</h3>
    <p>Encode plain text (CustomEncoder.py port) to use with <code>/compress/string</code>:</p>
    <label>Plain text: <input type="text" id="demo-plain" placeholder="hello xzcompress"></label>
    <button id="demo-encode">Encode</button>
    <button id="demo-decode">Decode</button>
    <br><br>
    <label>Encoded: <input type="text" id="demo-encoded" readonly style="width:100%; max-width:420px;"></label>
    <button id="demo-try-compress" style="margin-left:8px;">Try compress</button>
    <div id="demo-decoded" style="margin-top:8px;"></div>
  `;
  container.appendChild(demo);

  const plain = $("#demo-plain");
  const encoded = $("#demo-encoded");
  const decoded = $("#demo-decoded");
  $("#demo-encode").onclick = () => {
    try {
      const e = CustomDeterministicEncoder.encode(plain.value);
      encoded.value = e;
      decoded.textContent = "";
    } catch (e) { decoded.textContent = "Encode error: " + e.message; decoded.style.color = "#ff6b6b"; }
  };
  $("#demo-decode").onclick = () => {
    try {
      const d = CustomDeterministicEncoder.decode(encoded.value);
      decoded.textContent = "Decoded: " + escapeHtml(d);
      decoded.style.color = "#2ecc71";
    } catch (e) { decoded.textContent = "Decode error: " + e.message; decoded.style.color = "#ff6b6b"; }
  };
  $("#demo-try-compress").onclick = () => {
    if (!encoded.value) return;
    window.location.href = BASE + "/compress/string?text=" + encodeURIComponent(encoded.value);
  };

  const docsLink = document.createElement("p");
  docsLink.style.marginTop = "16px";
  docsLink.innerHTML = `<a href="${BASE}/docs">View dark-mode documentation &rarr;</a>`;
  container.appendChild(docsLink);
}

function route() {
  const pathname = window.location.pathname;
  let rel = pathname;
  if (BASE !== "/" && rel.startsWith(BASE)) rel = rel.slice(BASE.length);
  const parts = rel.split("/").filter(Boolean);

  const main = $("main") || $("output") || document.body;
  const out = $("#output");

  if (parts.length === 0) {
    if (out) renderHome(out);
    else renderHome(document.body);
    setTitle("xzcompress");
    return;
  }

  if (!out) {
    // no output container on this page (home)
    renderHome(document.body);
    return;
  }

  if (parts[0] === "compress" && parts[1] === "string") {
    setTitle("Compress · xzcompress");
    handleCompress();
    return;
  }

  if (parts[0] === "decompress" && parts[1] === "compressed") {
    setTitle("Decompress · xzcompress");
    handleDecompress();
    return;
  }

  renderError(out, `Unknown endpoint: ${escapeHtml(rel)}. See ${BASE}/docs for the API reference.`);
}

window.addEventListener("DOMContentLoaded", route);
window.addEventListener("load", route);
window.addEventListener("popstate", route);
