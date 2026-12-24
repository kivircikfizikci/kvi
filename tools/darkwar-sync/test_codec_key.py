import base64
import hashlib
import struct
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import darkwar_sync

DWS1_KEY_MASK = "DWS1:AXeVF1Lk/lDefs+mukl28/Sau4OU"
KEY_BLOB = bytes.fromhex("f8c0b73b564db0ba94d3f08247a145604c9a9891e379a96a55d50e7046c604bf")
EXPECTED_KEY = bytes.fromhex("b8337b4f1dd780fbc486bc20a7e00afdde758b2d7dd0d721623b383a2b357810")


def build_metadata(mask_literal: str = DWS1_KEY_MASK, blob: bytes = KEY_BLOB) -> bytes:
    encoded = mask_literal.encode("ascii")
    strings = b"\x00<PrivateImplementationDetails>\x00"
    sections = {
        0: struct.pack("<II", len(encoded), 0),
        1: encoded,
        2: strings,
        7: struct.pack("<iii", 0, 0, 0),
        8: blob + b"\x00" * 8,
        11: b"\x00" * 12,
        19: bytearray(88),
    }
    struct.pack_into("<I", sections[19], 0, 1)   # type nameIndex
    struct.pack_into("<I", sections[19], 32, 0)  # fieldStart
    struct.pack_into("<H", sections[19], 68, 1)  # fieldCount
    sections[19] = bytes(sections[19])

    header_size = 8 + 20 * 8
    offset = header_size + 8
    metadata = bytearray(offset)
    for index, data in sections.items():
        while offset % 4:
            offset += 1
        if len(metadata) < offset:
            metadata.extend(b"\x00" * (offset - len(metadata)))
        struct.pack_into("<II", metadata, 8 + index * 8, offset, len(data))
        if len(metadata) < offset + len(data):
            metadata.extend(b"\x00" * (offset + len(data) - len(metadata)))
        metadata[offset:offset + len(data)] = data
        offset += len(data)
    return bytes(metadata)


class CodecKeyTests(unittest.TestCase):
    def test_decodes_security_string_and_derives_key(self):
        encoded = DWS1_KEY_MASK.encode("ascii")
        self.assertEqual(darkwar_sync._decode_security_string(encoded), b"b890fbed3af7c72d")
        self.assertEqual(
            darkwar_sync._derive_codec_key(b"b890fbed3af7c72d", KEY_BLOB),
            EXPECTED_KEY,
        )
        self.assertIsNone(darkwar_sync._decode_security_string(b"not-a-security-string"))
        self.assertIsNone(darkwar_sync._decode_security_string(b"DWS1:AAAA"))

    def test_extracts_masks_and_static_array_blobs_from_metadata(self):
        metadata = build_metadata()
        self.assertEqual(darkwar_sync._security_string_masks(metadata), ["b890fbed3af7c72d"])
        compact, remaining = darkwar_sync._static_array_blobs(metadata)
        self.assertEqual(compact, [KEY_BLOB])
        self.assertEqual(remaining, [])
        self.assertIn(EXPECTED_KEY, list(darkwar_sync._iter_new_codec_key_candidates(metadata)))

    def test_codec_key_requires_verification_and_has_no_silent_fallback(self):
        metadata = build_metadata()
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            assembly = root / "GameAssembly.dll"
            metadata_path = root / "global-metadata.dat"
            assembly.write_bytes(b"")
            metadata_path.write_bytes(metadata)
            with mock.patch.object(darkwar_sync, "locate_game_files", return_value=(assembly, metadata_path)):
                with mock.patch.object(darkwar_sync, "_iter_legacy_codec_key_candidates", return_value=iter(())):
                    with mock.patch.object(darkwar_sync, "_key_matches_frames", side_effect=lambda key, _frames: key == EXPECTED_KEY):
                        self.assertEqual(darkwar_sync.codec_key([b"frame"]), EXPECTED_KEY)
                    with mock.patch.object(darkwar_sync, "_key_matches_frames", return_value=False):
                        with self.assertRaisesRegex(darkwar_sync.SyncError, "not supported"):
                            darkwar_sync.codec_key([b"frame"])
                with self.assertRaisesRegex(darkwar_sync.SyncError, "Encrypted server frames"):
                    darkwar_sync.codec_key([])

    def test_known_key_derivation_vector(self):
        base64_key = base64.b64encode(
            bytes(KEY_BLOB[index] ^ b"b890fbed3af7c72d"[index % 16] for index in range(32))
        )
        self.assertEqual(hashlib.sha256(base64_key).digest(), EXPECTED_KEY)


if __name__ == "__main__":
    unittest.main()
