// Port of CustomEncoder.py (CustomDeterministicEncoder) to JavaScript.
// Deterministic, random-looking encoder compatible with CustomDeterministicEncoder.luau.
//
// All arithmetic below emulates Python's uint32 (mod 2^32) semantics, since JavaScript
// bitwise operators operate on signed 32-bit values. We use >>> 0 (unsigned right shift)
// and Math.imul to force unsigned 32-bit wrap-around everywhere Python masks with & 0xFFFFFFFF.

const MASK32 = 0xFFFFFFFF >>> 0;
const ALPHABET = "ZHNgKuyjx7BvVlhRoqTJU5CtmwO0zSr8k2QEIAd416aXLnPMfDFs9WpGbcei3Y";
const HEADER_SEED = 0x6D2B79F5 >>> 0;
const PAYLOAD_SEED = 0xA5C31E27 >>> 0;
const LENGTH_MASK = 0xC39A7F21 >>> 0;
const FORMAT = /^[A-Za-z0-9]{16}(?:-[A-Za-z0-9]{16})+$/;
const VALUES = Object.fromEntries(ALPHABET.split("").map((c, i) => [c, i]));

function u32(x) {
  return x >>> 0;
}

function _next(state) {
  state = u32(state);
  state ^= (state << 13) >>> 0;
  state >>>= 0;
  state ^= state >>> 17;
  state >>>= 0;
  state ^= (state << 5) >>> 0;
  state >>>= 0;
  return [state, state % 62];
}

function _hash(data) {
  let value = 0x811C9DC5 >>> 0;
  for (let i = 0; i < data.length; i++) {
    value ^= data[i];
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value || 0xA341316C;
}

function _crypt(data, seed) {
  let state = u32(seed);
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const n = _next(state);
    state = n[0];
    const key = n[1];
    out[i] = data[i] ^ (key & 0xFF) ^ ((i * 73 + 41) & 0xFF);
  }
  return out;
}

function _encodeBlock(block, seed) {
  if (block.length !== 8) throw new Error("Each binary block must contain exactly 8 bytes");
  let state = u32(seed);
  const chars = [];
  for (let i = 0; i < block.length; i++) {
    const byte = block[i];
    for (const nibble of [(byte >> 4) & 0x0f, byte & 0x0f]) {
      const n = _next(state);
      state = n[0];
      const offset = n[1];
      chars.push(ALPHABET[(nibble + offset) % 62]);
    }
  }
  return chars.join("");
}

function _decodeBlock(block, seed) {
  if (block.length !== 16) throw new Error("Every encoded block must contain exactly 16 characters");
  let state = u32(seed);
  const nibbles = [];
  for (let i = 0; i < block.length; i++) {
    const char = block[i];
    if (!(char in VALUES)) throw new Error("Encoded data contains an invalid character");
    const n = _next(state);
    state = n[0];
    const offset = n[1];
    // Python-style modulo (always non-negative)
    let nibble = (VALUES[char] - offset) % 62;
    nibble = ((nibble % 62) + 62) % 62;
    if (nibble > 15) throw new Error("Encoded data is invalid or corrupted");
    nibbles.push(nibble);
  }
  const out = new Uint8Array(8);
  for (let i = 0; i < 16; i += 2) out[i >> 1] = (nibbles[i] << 4) | nibbles[i + 1];
  return out;
}

export class CustomDeterministicEncoder {
  static encodeBytes(data) {
    if (typeof data === "string") {
      data = new TextEncoder().encode(data);
    } else if (!(data instanceof Uint8Array)) {
      throw new TypeError("data must be bytes");
    }
    if (data.length > MASK32) throw new Error("Input is too large");

    const nonce = u32(_hash(data));
    const hiddenLength = u32(data.length ^ nonce ^ LENGTH_MASK);
    const header = new Uint8Array(8);
    const dv = new DataView(header.buffer);
    dv.setUint32(0, nonce, false);
    dv.setUint32(4, hiddenLength, false);
    const blocks = [_encodeBlock(header, HEADER_SEED)];

    const paddedSize = Math.max(8, Math.ceil(data.length / 8) * 8);
    const padding = new Uint8Array(paddedSize);
    padding.set(data);
    let padState = u32(nonce ^ 0x9E3779B9);
    for (let i = data.length; i < paddedSize; i++) {
      const n = _next(padState);
      padState = n[0];
      const value = n[1];
      padding[i] = value & 0xFF;
    }

    const encrypted = _crypt(padding, u32(nonce ^ PAYLOAD_SEED));
    for (let index = 0; index < encrypted.length; index += 8) {
      const blockNumber = index / 8;
      const seed = u32(nonce ^ PAYLOAD_SEED ^ Math.imul(blockNumber + 1, 0x45D9F3B));
      blocks.push(_encodeBlock(encrypted.subarray(index, index + 8), seed));
    }
    return blocks.join("-");
  }

  static decodeToBytes(encoded) {
    if (typeof encoded !== "string") throw new TypeError("Encoded input must be a string");
    if (!FORMAT.test(encoded)) throw new Error("Invalid format: every block must be 16 alphanumeric characters");
    const blocks = encoded.split("-");
    const header = _decodeBlock(blocks[0], HEADER_SEED);
    const dv = new DataView(header.buffer);
    const nonce = u32(dv.getUint32(0, false));
    const hiddenLength = u32(dv.getUint32(4, false));
    const length = u32(hiddenLength ^ nonce ^ LENGTH_MASK);
    if (length > (blocks.length - 1) * 8) throw new Error("Stored length is larger than the payload");

    const encrypted = new Uint8Array((blocks.length - 1) * 8);
    for (let blockNumber = 1; blockNumber < blocks.length; blockNumber++) {
      const seed = u32(nonce ^ PAYLOAD_SEED ^ Math.imul(blockNumber, 0x45D9F3B));
      encrypted.set(_decodeBlock(blocks[blockNumber], seed), (blockNumber - 1) * 8);
    }
    const result = _crypt(encrypted, u32(nonce ^ PAYLOAD_SEED)).subarray(0, length);
    if (u32(_hash(result)) !== nonce) throw new Error("Encoded data is invalid or corrupted");
    return result;
  }

  static encode(text) {
    if (typeof text !== "string") throw new TypeError("Input must be a string");
    return CustomDeterministicEncoder.encodeBytes(text);
  }

  static decode(encoded) {
    try {
      return new TextDecoder().decode(CustomDeterministicEncoder.decodeToBytes(encoded));
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Encoded data is invalid")) throw error;
      throw new Error("Decoded data is not valid UTF-8");
    }
  }
}
