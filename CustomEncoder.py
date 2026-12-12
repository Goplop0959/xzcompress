"""Deterministic, random-looking encoder compatible with CustomDeterministicEncoder.luau."""
from __future__ import annotations
import re


class CustomDeterministicEncoder:
    ALPHABET = "ZHNgKuyjx7BvVlhRoqTJU5CtmwO0zSr8k2QEIAd416aXLnPMfDFs9WpGbcei3Y"
    BLOCK_SIZE = 16
    BYTES_PER_BLOCK = 8
    MASK32 = 0xFFFFFFFF
    HEADER_SEED = 0x6D2B79F5
    PAYLOAD_SEED = 0xA5C31E27
    LENGTH_MASK = 0xC39A7F21
    FORMAT = re.compile(r"^[A-Za-z0-9]{16}(?:-[A-Za-z0-9]{16})+$")
    VALUES = {c: i for i, c in enumerate(ALPHABET)}

    @classmethod
    def _next(cls, state: int) -> tuple[int, int]:
        state ^= (state << 13) & cls.MASK32
        state ^= state >> 17
        state ^= (state << 5) & cls.MASK32
        state &= cls.MASK32
        return state, state % 62

    @classmethod
    def _hash(cls, data: bytes) -> int:
        value = 0x811C9DC5
        for byte in data:
            value ^= byte
            value = (value * 0x01000193) & cls.MASK32
        return value or 0xA341316C

    @classmethod
    def _crypt(cls, data: bytes, seed: int) -> bytes:
        state = seed & cls.MASK32
        out = bytearray()
        for i, byte in enumerate(data):
            state, key = cls._next(state)
            out.append(byte ^ (key & 0xFF) ^ ((i * 73 + 41) & 0xFF))
        return bytes(out)

    @classmethod
    def _encode_block(cls, block: bytes, seed: int) -> str:
        if len(block) != 8:
            raise ValueError("Each binary block must contain exactly 8 bytes")
        state = seed & cls.MASK32
        chars: list[str] = []
        for byte in block:
            for nibble in (byte >> 4, byte & 15):
                state, offset = cls._next(state)
                chars.append(cls.ALPHABET[(nibble + offset) % 62])
        return "".join(chars)

    @classmethod
    def _decode_block(cls, block: str, seed: int) -> bytes:
        if len(block) != 16:
            raise ValueError("Every encoded block must contain exactly 16 characters")
        state = seed & cls.MASK32
        nibbles: list[int] = []
        for char in block:
            if char not in cls.VALUES:
                raise ValueError("Encoded data contains an invalid character")
            state, offset = cls._next(state)
            nibble = (cls.VALUES[char] - offset) % 62
            if nibble > 15:
                raise ValueError("Encoded data is invalid or corrupted")
            nibbles.append(nibble)
        return bytes((nibbles[i] << 4) | nibbles[i + 1] for i in range(0, 16, 2))

    @classmethod
    def encode_bytes(cls, data: bytes) -> str:
        if not isinstance(data, bytes):
            raise TypeError("data must be bytes")
        if len(data) > cls.MASK32:
            raise ValueError("Input is too large")

        nonce = cls._hash(data)
        hidden_length = (len(data) ^ nonce ^ cls.LENGTH_MASK) & cls.MASK32
        header = nonce.to_bytes(4, "big") + hidden_length.to_bytes(4, "big")
        blocks = [cls._encode_block(header, cls.HEADER_SEED)]

        padded_size = max(8, ((len(data) + 7) // 8) * 8)
        padding = bytearray(data)
        pad_state = nonce ^ 0x9E3779B9
        while len(padding) < padded_size:
            pad_state, value = cls._next(pad_state)
            padding.append(value & 0xFF)

        encrypted = cls._crypt(bytes(padding), nonce ^ cls.PAYLOAD_SEED)
        for index in range(0, len(encrypted), 8):
            block_number = index // 8
            seed = (nonce ^ cls.PAYLOAD_SEED ^ ((block_number + 1) * 0x45D9F3B)) & cls.MASK32
            blocks.append(cls._encode_block(encrypted[index:index + 8], seed))
        return "-".join(blocks)

    @classmethod
    def decode_to_bytes(cls, encoded: str) -> bytes:
        if not isinstance(encoded, str):
            raise TypeError("Encoded input must be a string")
        if not cls.FORMAT.fullmatch(encoded):
            raise ValueError("Invalid format: every block must be 16 alphanumeric characters")
        blocks = encoded.split("-")
        header = cls._decode_block(blocks[0], cls.HEADER_SEED)
        nonce = int.from_bytes(header[:4], "big")
        hidden_length = int.from_bytes(header[4:], "big")
        length = (hidden_length ^ nonce ^ cls.LENGTH_MASK) & cls.MASK32
        if length > (len(blocks) - 1) * 8:
            raise ValueError("Stored length is larger than the payload")

        encrypted = bytearray()
        for block_number, block in enumerate(blocks[1:], start=1):
            seed = (nonce ^ cls.PAYLOAD_SEED ^ (block_number * 0x45D9F3B)) & cls.MASK32
            encrypted.extend(cls._decode_block(block, seed))
        result = cls._crypt(bytes(encrypted), nonce ^ cls.PAYLOAD_SEED)[:length]
        if cls._hash(result) != nonce:
            raise ValueError("Encoded data is invalid or corrupted")
        return result

    @classmethod
    def encode(cls, text: str) -> str:
        if not isinstance(text, str):
            raise TypeError("Input must be a string")
        return cls.encode_bytes(text.encode("utf-8"))

    @classmethod
    def decode(cls, encoded: str) -> str:
        try:
            return cls.decode_to_bytes(encoded).decode("utf-8")
        except UnicodeDecodeError as error:
            raise ValueError("Decoded data is not valid UTF-8") from error


if __name__ == "__main__":
    mode = input("Encode or decode [e/d]: ").strip().lower()
    value = input("Value: ")
    print(CustomDeterministicEncoder.encode(value) if mode == "e" else CustomDeterministicEncoder.decode(value))
