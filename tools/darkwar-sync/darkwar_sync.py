from __future__ import annotations

import argparse
import base64
import csv
import ctypes
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import sqlite3
import struct
import subprocess
import tempfile
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import webbrowser
import urllib.request

from Crypto.Cipher import AES
import pydivert
import zstandard as zstd


APP_VERSION = "1.1.1"
GAME_PORT = 8816
TCP_TRANSPORT_HOST = "game-ds-ws-aws.omnilojoapps.com"
TCP_FORCE_MARKER = "# KVI-DarkWar-TcpTransport"
LEGACY_TCP_FORCE_MARKERS = ("KVI-TEMP-WSS-BLOCK",)
HOSTS_FILE = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "drivers" / "etc" / "hosts"
GAME_LOG_DIRECTORY = Path.home() / "AppData" / "LocalLow" / "READYGO" / "DarkWar"
KEY_MASK = b"apszstdmask2026!"
MASKED_KEY_DATA_INDEX = 39840
MASKED_KEY_DATA_INDEX_HINTS = (39840, 39776)
ZSTD_MAGIC = bytes.fromhex("28b52ffd")
ALLOWED_ORIGINS = {"https://kivircikfizikci.github.io", "http://localhost:5173", "http://127.0.0.1:5173"}
STATE_DIRECTORY = Path(os.environ.get("LOCALAPPDATA", tempfile.gettempdir())) / "KVIPlannerSync"
CONNECTION_FILE = STATE_DIRECTORY / "connection.json"
MUTEX_NAME = "Local\\KVI-DarkWar-Sync-Helper"
DEFAULT_PKTMON_COMPONENTS = ("nics",)


class SyncError(RuntimeError):
    pass


class SyncServer(ThreadingHTTPServer):
    daemon_threads = True


class SfsReader:
    def __init__(self, data: bytes):
        self.data, self.offset = data, 0

    def take(self, size: int) -> bytes:
        value = self.data[self.offset:self.offset + size]
        if len(value) != size:
            raise SyncError("The game response ended unexpectedly.")
        self.offset += size
        return value

    def unpack(self, fmt: str):
        return struct.unpack(fmt, self.take(struct.calcsize(fmt)))[0]

    def text(self) -> str:
        return self.take(self.unpack(">H")).decode("utf-8", "replace")

    def value(self, kind: int):
        scalar = {1: ">B", 2: ">b", 3: ">h", 4: ">i", 5: ">q", 6: ">f", 7: ">d"}
        if kind == 0:
            return None
        if kind in scalar:
            value = self.unpack(scalar[kind])
            return bool(value) if kind == 1 else value
        if kind == 8:
            return self.text()
        if 9 <= kind <= 16:
            return [self.value(kind - 8) for _ in range(self.unpack(">H"))]
        if kind == 17:
            return [self.value(self.unpack(">B")) for _ in range(self.unpack(">H"))]
        if kind == 18:
            result = {}
            for _ in range(self.unpack(">H")):
                key = self.text()
                result[key] = self.value(self.unpack(">B"))
            return result
        raise SyncError(f"Unsupported game data type: {kind}.")


def locate_game_files() -> tuple[Path, Path]:
    game = Path(os.environ.get("LOCALAPPDATA", "")) / "DarkWar" / "Game"
    assembly = game / "GameAssembly.dll"
    metadata = game / "DarkWar_Data" / "il2cpp_data" / "Metadata" / "global-metadata.dat"
    if not assembly.exists() or not metadata.exists():
        raise SyncError("Dark War Windows installation was not found in LocalAppData.")
    return assembly, metadata


DWS1_PREFIX = b"DWS1:"
DWS1_SEED_XOR = 0x1EF9A010
DWS1_FALLBACK_SEED = 0x9E3779B9


def _metadata_section(metadata: bytes, index: int) -> tuple[bytes, int]:
    header_end = 8 + (index + 1) * 8
    if len(metadata) < header_end:
        raise SyncError("Dark War metadata is incomplete.")
    offset, size = struct.unpack_from("<II", metadata, 8 + index * 8)
    end = offset + size
    if offset > len(metadata) or end > len(metadata):
        raise SyncError("Dark War metadata section is invalid.")
    return metadata[offset:end], offset


def _metadata_string(strings: bytes, index: int) -> str:
    if index < 0 or index >= len(strings):
        return ""
    end = strings.find(b"\x00", index)
    if end < 0:
        end = len(strings)
    return strings[index:end].decode("utf-8", "replace")


def _decode_security_string(encoded: bytes) -> bytes | None:
    if not encoded.startswith(DWS1_PREFIX) or len(encoded) <= len(DWS1_PREFIX):
        return None
    try:
        raw = base64.b64decode(encoded[len(DWS1_PREFIX):], validate=True)
    except Exception:
        return None
    if len(raw) < 5 or raw[0] != 1:
        return None
    state = struct.unpack_from("<I", raw, 1)[0] ^ DWS1_SEED_XOR
    if state == 0:
        state = DWS1_FALLBACK_SEED
    decoded = bytearray(len(raw) - 5)
    for position, value in enumerate(raw[5:]):
        state = ((state << 13) & 0xFFFFFFFF) ^ state
        state = (state >> 17) ^ state
        state = ((state << 5) & 0xFFFFFFFF) ^ state
        decoded[position] = value ^ (state & 0xFF)
    return bytes(decoded)


def _security_string_masks(metadata: bytes) -> list[str]:
    literals, _ = _metadata_section(metadata, 0)
    data, _ = _metadata_section(metadata, 1)
    masks: list[str] = []
    seen: set[str] = set()
    for offset in range(0, len(literals) - 7, 8):
        length, data_index = struct.unpack_from("<II", literals, offset)
        if length <= len(DWS1_PREFIX) or data_index + length > len(data):
            continue
        encoded = data[data_index:data_index + length]
        if not encoded.startswith(DWS1_PREFIX):
            continue
        decoded = _decode_security_string(encoded)
        if decoded is None:
            continue
        text = decoded.decode("utf-8", "replace")
        if text and text not in seen:
            seen.add(text)
            masks.append(text)
    return masks


def _static_array_blobs(metadata: bytes) -> tuple[list[bytes], list[bytes]]:
    literals = _metadata_section(metadata, 2)[0]
    types, _ = _metadata_section(metadata, 19)
    fields, _ = _metadata_section(metadata, 11)
    defaults, _ = _metadata_section(metadata, 7)
    value_data, _ = _metadata_section(metadata, 8)

    static_array_fields: set[int] = set()
    for type_index, offset in enumerate(range(0, len(types) - 87, 88)):
        name = _metadata_string(literals, struct.unpack_from("<I", types, offset)[0])
        if name != "<PrivateImplementationDetails>":
            continue
        field_start = struct.unpack_from("<I", types, offset + 32)[0]
        field_count = struct.unpack_from("<H", types, offset + 68)[0]
        if field_start == 0xFFFFFFFF:
            continue
        if field_start + field_count > len(fields) // 12:
            raise SyncError("Dark War metadata field table is invalid.")
        static_array_fields.update(range(field_start, field_start + field_count))

    data_fields: dict[int, list[int]] = {}
    for offset in range(0, len(defaults) - 11, 12):
        field_index, _type_index, data_index = struct.unpack_from("<iii", defaults, offset)
        if field_index in static_array_fields and 0 <= data_index <= len(value_data):
            data_fields.setdefault(data_index, []).append(field_index)

    candidates: list[tuple[int, int, bytes]] = []
    seen_blobs: set[bytes] = set()
    sorted_indexes = sorted(data_fields)
    for position, data_index in enumerate(sorted_indexes):
        next_index = sorted_indexes[position + 1] if position + 1 < len(sorted_indexes) else len(value_data)
        if next_index - data_index < 32:
            continue
        blob = value_data[data_index:data_index + 32]
        if blob in seen_blobs:
            continue
        seen_blobs.add(blob)
        length = next_index - data_index
        candidates.append((length, min(data_fields[data_index]), blob))
    candidates.sort(key=lambda item: (item[0] not in (32, 40), item[0], item[1]))
    compact = [blob for length, _field_index, blob in candidates if length in (32, 40)]
    remaining = [blob for length, _field_index, blob in candidates if length not in (32, 40)]
    return compact, remaining


def _derive_codec_key(mask_bytes: bytes, blob: bytes) -> bytes:
    material = bytes(value ^ mask_bytes[position % len(mask_bytes)] for position, value in enumerate(blob))
    return hashlib.sha256(base64.b64encode(material)).digest()


def _iter_new_codec_key_candidates(metadata: bytes):
    compact_blobs, remaining_blobs = _static_array_blobs(metadata)
    hex_masks: list[tuple[int, str, bytes]] = []
    other_masks: list[tuple[int, str, bytes]] = []
    seen_masks: set[bytes] = set()
    for text in _security_string_masks(metadata):
        mask_bytes = text.encode("ascii", "replace")
        if not mask_bytes or mask_bytes in seen_masks:
            continue
        seen_masks.add(mask_bytes)
        target = hex_masks if re.fullmatch(r"[0-9a-fA-F]{8,}", text) else other_masks
        target.append((len(text), text, mask_bytes))
    hex_masks.sort(key=lambda item: (item[0], item[1]))
    other_masks.sort(key=lambda item: (item[0], item[1]))

    seen_keys: set[bytes] = set()
    for mask_group in (hex_masks, other_masks):
        for blob_group in (compact_blobs, remaining_blobs):
            for _length, _text, mask_bytes in mask_group:
                for blob in blob_group:
                    key = _derive_codec_key(mask_bytes, blob)
                    if key in seen_keys:
                        continue
                    seen_keys.add(key)
                    yield key


def _iter_legacy_codec_key_candidates(metadata: bytes):
    default_data_offset = struct.unpack_from("<I", metadata, 72)[0]
    seen: set[bytes] = set()
    for index in MASKED_KEY_DATA_INDEX_HINTS:
        key = _codec_key_at(metadata, default_data_offset, index)
        if key is not None and key not in seen:
            seen.add(key)
            yield key
    for index in _masked_key_indexes(metadata, default_data_offset):
        key = _codec_key_at(metadata, default_data_offset, index)
        if key is not None and key not in seen:
            seen.add(key)
            yield key


def _codec_key_at(metadata: bytes, data_offset: int, index: int) -> bytes | None:
    masked = metadata[data_offset + index:data_offset + index + 32]
    if len(masked) != 32:
        return None
    material = bytes(value ^ KEY_MASK[position % len(KEY_MASK)] for position, value in enumerate(masked))
    return hashlib.sha256(base64.b64encode(material)).digest()


def _masked_key_indexes(metadata: bytes, data_offset: int) -> list[int]:
    data = metadata[data_offset:]
    indexes: list[int] = []
    seen: set[int] = set()

    def add(index: int):
        if 0 <= index <= len(data) - 32 and index not in seen:
            seen.add(index)
            indexes.append(index)

    for index in MASKED_KEY_DATA_INDEX_HINTS:
        add(index)
    # Legacy builds stored the codec key as an unmasked-looking block followed by zero padding.
    for match in re.finditer(rb"\x00" * 8, data):
        index = match.start() - 32
        if index >= 0 and data[index:index + 32].count(b"\x00") <= 2:
            add(index)
    indexes.sort(key=lambda index: min(abs(index - hint) for hint in MASKED_KEY_DATA_INDEX_HINTS))
    return indexes


def _key_matches_frames(key: bytes, frames: list[bytes]) -> bool:
    required = min(2, len(frames))
    matched = 0
    for frame in frames:
        try:
            decoded = decode_frame(frame, key)
        except Exception:
            continue
        if not decoded:
            continue
        valid = decoded.startswith(b"\x12\x00\x03\x00\x01p")
        if not valid:
            try:
                parse_sfs(decoded)
                valid = True
            except Exception:
                pass
        if valid:
            matched += 1
            if matched >= required:
                return True
    return False


def codec_key(sample_frames: list[bytes] | None = None) -> bytes:
    _assembly, metadata_path = locate_game_files()
    metadata = metadata_path.read_bytes()
    if len(metadata) < 80:
        raise SyncError("Dark War metadata is incomplete.")
    if not sample_frames:
        raise SyncError("Encrypted server frames are required to identify the Dark War codec key.")
    for key in _iter_new_codec_key_candidates(metadata):
        if _key_matches_frames(key, sample_frames):
            return key
    for key in _iter_legacy_codec_key_candidates(metadata):
        if _key_matches_frames(key, sample_frames):
            return key
    raise SyncError("This Dark War version is not supported by the sync helper yet.")


def locate_tshark() -> Path:
    candidates = [
        Path(os.environ.get("PROGRAMFILES", "")) / "Wireshark" / "tshark.exe",
        Path(os.environ.get("USERPROFILE", "")) / "Desktop" / "WiresharkPortable64" / "App" / "Wireshark" / "tshark.exe",
        Path(os.environ.get("USERPROFILE", "")) / "OneDrive" / "Desktop" / "WiresharkPortable64" / "App" / "Wireshark" / "tshark.exe",
    ]
    if os.environ.get("KVI_TSHARK"):
        candidates.insert(0, Path(os.environ["KVI_TSHARK"]))
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    raise SyncError("Wireshark/TShark was not found. Install Wireshark or set KVI_TSHARK.")


def run(command: list[str]) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(command, text=True, capture_output=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if result.returncode:
        raise SyncError((result.stderr or result.stdout).strip() or f"Command failed: {command[0]}")
    return result


def pktmon_start_command(etl: Path, components: tuple[str, ...] = DEFAULT_PKTMON_COMPONENTS) -> list[str]:
    return [
        "pktmon", "start", "--capture", "--comp", *components,
        "--pkt-size", "0", "--file-name", str(etl), "--file-size", "128",
        "--log-mode", "circular",
    ]


def remove_capture_filter():
    subprocess.run(["pktmon", "filter", "remove"], text=True, capture_output=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


def game_server_addresses() -> list[str]:
    try:
        output = run(["netstat", "-ano", "-p", "TCP"]).stdout
    except SyncError:
        return []
    addresses = set()
    for line in output.splitlines():
        parts = line.split()
        if len(parts) < 4 or not parts[0].upper().startswith("TCP"):
            continue
        remote = parts[2]
        try:
            host, port = remote.rsplit(":", 1)
            host = host.strip("[]")
            if int(port) == GAME_PORT:
                addresses.add(str(ipaddress.ip_address(host)))
        except (ValueError, IndexError):
            continue
    return sorted(addresses)


def game_local_addresses() -> list[str]:
    try:
        output = run(["netstat", "-ano", "-p", "TCP"]).stdout
    except SyncError:
        return []
    addresses = set()
    for line in output.splitlines():
        parts = line.split()
        if len(parts) < 4 or not parts[0].upper().startswith("TCP"):
            continue
        try:
            remote_host, remote_port = parts[2].rsplit(":", 1)
            local_host, _local_port = parts[1].rsplit(":", 1)
            remote_host = remote_host.strip("[]")
            local_host = local_host.strip("[]")
            if int(remote_port) == GAME_PORT:
                ipaddress.ip_address(remote_host)
                local_address = ipaddress.ip_address(local_host)
                if local_address.version == 4 and not local_address.is_unspecified:
                    addresses.add(str(local_address))
        except (ValueError, IndexError):
            continue
    return sorted(addresses)


def latest_game_transport() -> dict[str, str] | None:
    """Return the network line from the newest Dark War client log, if any."""
    try:
        logs = sorted(GAME_LOG_DIRECTORY.glob("*Log.txt"), key=lambda path: path.stat().st_mtime, reverse=True)
    except OSError:
        return None
    for log in logs[:4]:
        try:
            text = log.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        proxy = ""
        connect = ""
        for line in text.splitlines():
            if "insert proxy line - " in line:
                proxy = line.split("insert proxy line - ", 1)[1].strip()
            elif "smart Connect line " in line:
                connect = line.split("smart Connect line ", 1)[1].strip()
        if proxy or connect:
            return {"log": log.name, "proxy": proxy, "connect": connect}
    return None


def transport_warning() -> str:
    transport = latest_game_transport()
    if not transport:
        return (
            "No game packets were captured on TCP 8816. Start Dark War, enter the game world, "
            "then start capture and reopen the ranking screens."
        )
    line = transport.get("connect") or transport.get("proxy") or "unknown line"
    if "websocket: true" in transport.get("proxy", "") or "ws://" in line or "wss://" in line:
        return (
            f"No game packets were captured: Dark War is using the WebSocket line {line}. "
            "The helper can only read the raw TCP 8816 line. Click Force TCP line in the helper, "
            "restart Dark War, then reopen the ranking screens during capture."
        )
    return (
        f"No game packets were captured. Dark War's last connection was {line}. "
        "Start capture, then reopen the ranking screens while the game is running."
    )


def hosts_with_tcp_force(content: str, enabled: bool) -> str:
    """Return hosts file content with the WebSocket blocking entry added or removed."""
    markers = (TCP_FORCE_MARKER, *LEGACY_TCP_FORCE_MARKERS)
    lines = [line.rstrip("\r") for line in content.split("\n") if not any(marker in line for marker in markers)]
    while lines and not lines[-1].strip():
        lines.pop()
    if enabled:
        lines.append(f"127.0.0.1 {TCP_TRANSPORT_HOST} {TCP_FORCE_MARKER}")
    if not lines:
        return ""
    return "\r\n".join(lines) + "\r\n"


def tcp_transport_forced() -> bool:
    try:
        content = HOSTS_FILE.read_bytes().decode("latin-1")
    except OSError:
        return False
    return any(TCP_FORCE_MARKER in line for line in content.splitlines())


def set_tcp_transport_forced(enabled: bool) -> str:
    try:
        content = HOSTS_FILE.read_bytes().decode("latin-1")
    except OSError as error:
        raise SyncError(f"Could not read the Windows hosts file: {error}") from error
    updated = hosts_with_tcp_force(content, enabled)
    try:
        HOSTS_FILE.write_bytes(updated.encode("latin-1"))
    except OSError as error:
        raise SyncError(f"Could not update the Windows hosts file, administrator access is required: {error}") from error
    subprocess.run(["ipconfig", "/flushdns"], capture_output=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if enabled:
        return (
            f"The encrypted WebSocket host ({TCP_TRANSPORT_HOST}) is blocked, so Dark War falls back to the "
            "raw TCP 8816 line within a few seconds. Restart Dark War once before capturing."
        )
    return "The hosts entry was removed. Dark War uses its default WebSocket line again after the next restart."


def write_raw_ip_pcapng(path: Path, packets: list[tuple[int, bytes]]):
    with path.open("wb") as handle:
        handle.write(struct.pack("<IIIHHqI", 0x0A0D0D0A, 28, 0x1A2B3C4D, 1, 0, -1, 28))
        handle.write(struct.pack("<IIHHII", 1, 20, 101, 0, 65535, 20))
        for timestamp_us, packet in packets:
            padding = (-len(packet)) % 4
            block_length = 32 + len(packet) + padding
            timestamp_high = (timestamp_us >> 32) & 0xFFFFFFFF
            timestamp_low = timestamp_us & 0xFFFFFFFF
            handle.write(struct.pack("<IIIIIII", 6, block_length, 0, timestamp_high, timestamp_low, len(packet), len(packet)))
            handle.write(packet)
            if padding:
                handle.write(bytes(padding))
            handle.write(struct.pack("<I", block_length))


class RawIpCapture:
    def __init__(self, path: Path):
        self.path = path
        self.running = False
        self.sockets: list[socket.socket] = []
        self.threads: list[threading.Thread] = []
        self.packets: list[tuple[int, bytes]] = []
        self.remote_addresses: set[bytes] = set()
        self.total_bytes = 0
        self.lock = threading.Lock()

    def start(self, local_addresses: list[str], remote_addresses: list[str]) -> int:
        self.packets = []
        self.total_bytes = 0
        self.remote_addresses = {ipaddress.ip_address(value).packed for value in remote_addresses}
        self.running = True
        for address in local_addresses:
            capture_socket = None
            try:
                capture_socket = socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_IP)
                capture_socket.bind((address, 0))
                capture_socket.setsockopt(socket.IPPROTO_IP, socket.IP_HDRINCL, 1)
                capture_socket.ioctl(socket.SIO_RCVALL, socket.RCVALL_ON)
                capture_socket.settimeout(0.5)
                self.sockets.append(capture_socket)
                thread = threading.Thread(target=self._read, args=(capture_socket,), daemon=True)
                self.threads.append(thread)
                thread.start()
            except (OSError, AttributeError):
                if capture_socket is not None:
                    capture_socket.close()
        if not self.sockets:
            self.running = False
        return len(self.sockets)

    def _read(self, capture_socket: socket.socket):
        while self.running:
            try:
                packet = capture_socket.recvfrom(65535)[0]
            except socket.timeout:
                continue
            except OSError:
                return
            if len(packet) < 20 or packet[0] >> 4 != 4 or packet[9] != 6:
                continue
            if self.remote_addresses and packet[12:16] not in self.remote_addresses and packet[16:20] not in self.remote_addresses:
                continue
            with self.lock:
                if self.total_bytes + len(packet) > 128 * 1024 * 1024:
                    continue
                self.packets.append((time.time_ns() // 1000, packet))
                self.total_bytes += len(packet)

    def stop(self) -> int:
        self.running = False
        for capture_socket in self.sockets:
            try:
                capture_socket.ioctl(socket.SIO_RCVALL, socket.RCVALL_OFF)
            except (OSError, AttributeError):
                pass
            capture_socket.close()
        for thread in self.threads:
            thread.join(timeout=1)
        self.sockets = []
        self.threads = []
        with self.lock:
            packets = list(self.packets)
        if packets:
            write_raw_ip_pcapng(self.path, packets)
        return len(packets)


class WinDivertCapture:
    """Passive full-duplex capture below Windows TCP offload/RSC."""

    def __init__(self, path: Path):
        self.path = path
        self.running = False
        self.handle = None
        self.thread = None
        self.packets: list[tuple[int, bytes]] = []
        self.total_bytes = 0
        self.lock = threading.Lock()
        self.error = ""

    def start(self) -> bool:
        self.packets = []
        self.total_bytes = 0
        self.error = ""
        try:
            self.handle = pydivert.WinDivert(
                f"ip and tcp and (tcp.SrcPort == {GAME_PORT} or tcp.DstPort == {GAME_PORT})",
                flags=pydivert.Flag.SNIFF,
            )
            self.handle.open()
        except Exception as error:
            self.error = str(error)
            self.handle = None
            return False
        self.running = True
        self.thread = threading.Thread(target=self._read, daemon=True)
        self.thread.start()
        return True

    def _read(self):
        while self.running and self.handle is not None:
            try:
                packet = self.handle.recv()
            except Exception as error:
                if self.running:
                    self.error = str(error)
                return
            raw = bytes(packet.raw)
            if len(raw) < 20 or raw[0] >> 4 != 4 or raw[9] != 6:
                continue
            with self.lock:
                if self.total_bytes + len(raw) > 128 * 1024 * 1024:
                    continue
                self.packets.append((time.time_ns() // 1000, raw))
                self.total_bytes += len(raw)

    def stop(self) -> int:
        self.running = False
        if self.handle is not None:
            try:
                self.handle.close()
            except Exception:
                pass
            self.handle = None
        if self.thread is not None:
            self.thread.join(timeout=2)
            self.thread = None
        with self.lock:
            packets = list(self.packets)
        if packets:
            write_raw_ip_pcapng(self.path, packets)
        return len(packets)


def pcapng_packets(path: Path):
    data, offset, endian = path.read_bytes(), 0, "<"
    while offset + 12 <= len(data):
        block_type = int.from_bytes(data[offset:offset + 4], "little")
        if block_type == 0x0A0D0D0A and offset + 12 <= len(data):
            magic = data[offset + 8:offset + 12]
            endian = "<" if magic == bytes.fromhex("4d3c2b1a") else ">"
        block_type = struct.unpack_from(f"{endian}I", data, offset)[0]
        block_length = struct.unpack_from(f"{endian}I", data, offset + 4)[0]
        if block_length < 12 or offset + block_length > len(data):
            break
        if block_type == 6 and block_length >= 32:
            captured_length = struct.unpack_from(f"{endian}I", data, offset + 20)[0]
            packet_start = offset + 28
            yield data[packet_start:packet_start + captured_length]
        elif block_type == 3 and block_length >= 16:
            packet_length = struct.unpack_from(f"{endian}I", data, offset + 8)[0]
            yield data[offset + 12:offset + 12 + min(packet_length, block_length - 16)]
        offset += block_length


def tcp_segment(packet: bytes):
    for ip_start in range(min(96, max(0, len(packet) - 20))):
        version_ihl = packet[ip_start]
        if version_ihl >> 4 != 4:
            continue
        ip_header_length = (version_ihl & 0x0F) * 4
        if ip_header_length < 20 or ip_start + ip_header_length + 20 > len(packet) or packet[ip_start + 9] != 6:
            continue
        total_length = int.from_bytes(packet[ip_start + 2:ip_start + 4], "big")
        if total_length < ip_header_length + 20 or ip_start + total_length > len(packet):
            continue
        tcp_start = ip_start + ip_header_length
        source_port = int.from_bytes(packet[tcp_start:tcp_start + 2], "big")
        destination_port = int.from_bytes(packet[tcp_start + 2:tcp_start + 4], "big")
        if GAME_PORT not in (source_port, destination_port):
            continue
        tcp_header_length = (packet[tcp_start + 12] >> 4) * 4
        if tcp_header_length < 20 or tcp_start + tcp_header_length > ip_start + total_length:
            continue
        sequence = int.from_bytes(packet[tcp_start + 4:tcp_start + 8], "big")
        payload = packet[tcp_start + tcp_header_length:ip_start + total_length]
        source_ip, destination_ip = packet[ip_start + 12:ip_start + 16], packet[ip_start + 16:ip_start + 20]
        return source_ip, destination_ip, source_port, destination_port, sequence, payload
    return None


def reassembled_server_streams(pcap: Path) -> list[bytes]:
    grouped: dict[tuple[bytes, bytes, int, int], list[tuple[int, bytes]]] = {}
    for packet in pcapng_packets(pcap):
        segment = tcp_segment(packet)
        if not segment:
            continue
        source_ip, destination_ip, source_port, destination_port, sequence, payload = segment
        if source_port != GAME_PORT or not payload:
            continue
        grouped.setdefault((source_ip, destination_ip, source_port, destination_port), []).append((sequence, payload))
    streams = []
    for segments in grouped.values():
        base = min(sequence for sequence, _ in segments)
        end = max(sequence - base + len(payload) for sequence, payload in segments)
        data, covered = bytearray(end), bytearray(end)
        for sequence, payload in sorted(segments):
            start = sequence - base
            for index, value in enumerate(payload):
                if not covered[start + index]:
                    data[start + index], covered[start + index] = value, 1
        streams.append(bytes(data))
    return streams


def reassembled_directional_streams(pcap: Path):
    grouped = {}
    for packet in pcapng_packets(pcap):
        segment = tcp_segment(packet)
        if not segment:
            continue
        source_ip, destination_ip, source_port, destination_port, sequence, payload = segment
        if GAME_PORT not in (source_port, destination_port) or not payload:
            continue
        grouped.setdefault((source_ip, destination_ip, source_port, destination_port), []).append((sequence, payload))
    streams = []
    for key, segments in grouped.items():
        base = min(sequence for sequence, _ in segments)
        end = max(sequence - base + len(payload) for sequence, payload in segments)
        data, covered = bytearray(end), bytearray(end)
        for sequence, payload in sorted(segments):
            start = sequence - base
            for index, value in enumerate(payload):
                if not covered[start + index]:
                    data[start + index], covered[start + index] = value, 1
        streams.append((key, bytes(data)))
    return streams


def tcp_sequence_gap_stats(segments: list[tuple[int, bytes]]) -> dict[str, int]:
    """Report missing bytes between captured TCP payload segments."""
    cursor = None
    gap_count = gap_bytes = largest_gap = 0
    for sequence, payload in sorted(segments, key=lambda item: (item[0], -len(item[1]))):
        if not payload:
            continue
        if cursor is None:
            cursor = sequence + len(payload)
            continue
        if sequence > cursor:
            gap = sequence - cursor
            gap_count += 1
            gap_bytes += gap
            largest_gap = max(largest_gap, gap)
        cursor = max(cursor, sequence + len(payload))
    return {
        "count": gap_count,
        "bytes": gap_bytes,
        "largest": largest_gap,
        "segments": sum(1 for _sequence, payload in segments if payload),
        "payloadBytes": sum(len(payload) for _sequence, payload in segments),
    }


def tcp_stream_gap_summary(pcap: Path) -> dict[str, dict[str, int]]:
    """Measure stream integrity; one missing range breaks an encrypted response."""
    grouped: dict[tuple[bytes, bytes, int, int], list[tuple[int, bytes]]] = {}
    for packet in pcapng_packets(pcap):
        segment = tcp_segment(packet)
        if not segment:
            continue
        source_ip, destination_ip, source_port, destination_port, sequence, payload = segment
        if GAME_PORT not in (source_port, destination_port) or not payload:
            continue
        grouped.setdefault(
            (source_ip, destination_ip, source_port, destination_port), [],
        ).append((sequence, payload))
    summary = {
        "server": {"count": 0, "bytes": 0, "largest": 0, "segments": 0, "payloadBytes": 0},
        "client": {"count": 0, "bytes": 0, "largest": 0, "segments": 0, "payloadBytes": 0},
    }
    for stream_key, segments in grouped.items():
        direction = "server" if stream_key[2] == GAME_PORT else "client"
        stats = tcp_sequence_gap_stats(segments)
        summary[direction]["count"] += stats["count"]
        summary[direction]["bytes"] += stats["bytes"]
        summary[direction]["segments"] += stats["segments"]
        summary[direction]["payloadBytes"] += stats["payloadBytes"]
        summary[direction]["largest"] = max(
            summary[direction]["largest"], stats["largest"],
        )
    return summary


def chained_server_frames(stream: bytes, limit: int | None = None):
    offset = 0
    while offset + 3 <= len(stream) and stream[offset] in (0x80, 0xA0):
        length = int.from_bytes(stream[offset + 1:offset + 3], "big")
        if length == 0 or offset + 3 + length > len(stream):
            return
        if stream[offset] == 0xA0 and length >= 12:
            yield stream[offset + 3:offset + 3 + length]
            if limit is not None:
                limit -= 1
                if limit <= 0:
                    return
        offset += 3 + length


def sample_server_frames(streams: list[bytes], limit: int = 8) -> list[bytes]:
    frames: list[bytes] = []
    for stream in streams:
        frames.extend(chained_server_frames(stream, 64))
    if not frames:
        # Streams that start mid-frame still contain complete frames; only accept
        # candidates followed by another frame marker to avoid false 0xA0 bytes.
        for stream in streams:
            for index in range(len(stream) - 3):
                if stream[index] != 0xA0:
                    continue
                length = int.from_bytes(stream[index + 1:index + 3], "big")
                end = index + 3 + length
                if length < 12 or end > len(stream):
                    continue
                if end == len(stream) or stream[end] in (0x80, 0xA0):
                    frames.append(stream[index + 3:end])
                    break
    frames.sort(key=len)
    return frames[:limit]


def decode_frame(payload: bytes, key: bytes) -> bytes:
    transformed, nonce = bytearray(payload), payload[:8]
    aes, prefix_size = AES.new(key, AES.MODE_ECB), min(128, len(payload) - 8)
    for offset in range(0, prefix_size, 16):
        keystream = aes.encrypt(nonce + bytes(7) + bytes([offset // 16]))
        for index in range(min(16, prefix_size - offset)):
            transformed[8 + offset + index] ^= keystream[index]
    transformed[4:8] = ZSTD_MAGIC
    return zstd.ZstdDecompressor().decompress(bytes(transformed[4:]))


def find_rank_list(value):
    if isinstance(value, dict):
        candidate = value.get("rankList")
        if isinstance(candidate, list) and candidate and all(isinstance(row, dict) and {"name", "score", "rank"} <= row.keys() for row in candidate):
            return candidate
        for child in value.values():
            found = find_rank_list(child)
            if found is not None:
                return found
    elif isinstance(value, list):
        for child in value:
            found = find_rank_list(child)
            if found is not None:
                return found
    return None


def extract_roster(pcap: Path) -> list[dict]:
    streams = reassembled_server_streams(pcap)
    sample_frames = sample_server_frames(streams)
    key = codec_key(sample_frames) if sample_frames else None
    for stream in streams:
        if key is None:
            break
        for index, marker in enumerate(stream):
            if marker != 0xA0 or index + 3 > len(stream):
                continue
            length = int.from_bytes(stream[index + 1:index + 3], "big")
            payload = stream[index + 3:index + 3 + length]
            if length < 12 or len(payload) != length:
                continue
            try:
                decoded = decode_frame(payload, key)
                reader = SfsReader(decoded)
                rows = find_rank_list(reader.value(reader.unpack(">B")))
            except Exception:
                continue
            if rows:
                players = []
                for row in rows:
                    name, power, rank = str(row["name"]).strip(), int(row["score"]), int(row["rank"])
                    if name and power >= 0 and 1 <= rank <= 100:
                        players.append({"name": name, "power": power, "rank": rank, "allianceTag": str(row.get("abbr") or ""), "allianceName": str(row.get("allianceName") or ""), "country": row.get("country")})
                if players:
                    return sorted(players, key=lambda player: player["rank"])
    raise SyncError("The game did not send an Alliance CP ranking request during capture. Close the CP ranking screen first, click Start capture, wait for Listening, then reopen Ranking → CP before finishing.")


def parse_sfs(body: bytes):
    reader = SfsReader(body)
    value = reader.value(reader.unpack(">B"))
    if reader.offset != len(body):
        raise SyncError("Unexpected trailing game data.")
    return value


def local_country_by_uid() -> dict[str, str]:
    database = Path(os.environ.get("USERPROFILE", "")) / "AppData" / "LocalLow" / "READYGO" / "DarkWar" / "config.db"
    if not database.is_file():
        return {}
    try:
        with sqlite3.connect(database) as connection:
            return {str(uid): str(nation or "") for uid, nation in connection.execute("select uid,nation from UserInfoData")}
    except sqlite3.Error:
        return {}


def is_state_player_power_ranking(rows) -> bool:
    """State CP rows always carry both total power and HQ level.

    Other ranking endpoints also return ``serverRanking`` with a ``power``
    field, so accepting that shape alone can silently replace State CP with a
    hero/event leaderboard.
    """
    if not isinstance(rows, list) or not rows:
        return False
    valid = [
        row for row in rows
        if isinstance(row, dict)
        and row.get("uid")
        and row.get("name")
        and row.get("rank") is not None
        and row.get("power") is not None
        and row.get("lv") is not None
    ]
    ranks = {row.get("rank") for row in valid}
    return len(valid) == len(rows) and len(ranks) == len(rows)


def classify_response_payload(responses: dict, payload: dict):
    member_rows = payload.get("list")
    if isinstance(member_rows, list) and any(isinstance(row, dict) and row.get("uid") and row.get("name") and row.get("rank") is not None and (row.get("power") is not None or row.get("mainCityLv") is not None) for row in member_rows):
        responses["al.rank"] = payload
    server_rows = payload.get("serverRanking")
    if isinstance(server_rows, list) and server_rows:
        if any(isinstance(row, dict) and row.get("armyKill") is not None for row in server_rows):
            responses["server.rank:3"] = payload
            responses["kill.rank"] = payload
        if is_state_player_power_ranking(server_rows):
            responses["server.rank"] = payload
            responses["server.rank:4"] = payload
    alliance_rows = payload.get("allianceRanking")
    if isinstance(alliance_rows, list) and alliance_rows:
        if any(isinstance(row, dict) and row.get("fightpower") is not None for row in alliance_rows):
            responses["alliance.rank"] = payload
            responses["alliance.rank:2"] = payload
        elif any(isinstance(row, dict) and row.get("armyKill") is not None for row in alliance_rows):
            responses["alliance.rank:kill"] = payload
            responses["kill.al.rank"] = payload


def analysis_field_paths(value, prefix: str = "", paths: set[str] | None = None) -> set[str]:
    paths = paths if paths is not None else set()
    if isinstance(value, dict):
        for key, child in value.items():
            path = f"{prefix}.{key}" if prefix else str(key)
            paths.add(path)
            analysis_field_paths(child, path, paths)
    elif isinstance(value, list):
        list_prefix = f"{prefix}[]" if prefix else "[]"
        for child in value:
            analysis_field_paths(child, list_prefix, paths)
    return paths


def player_profile_updates(messages: list[dict]) -> list[dict]:
    updates = {}
    for message in messages:
        if message.get("direction") != "serverToClient":
            continue
        payload = message.get("payload")
        rows = payload.get("uids") if isinstance(payload, dict) else None
        if not isinstance(rows, list):
            continue
        for row in rows:
            if not isinstance(row, dict):
                continue
            uid = str(row.get("uid") or "")
            timestamp = row.get("lastUpdateTime")
            if isinstance(timestamp, str) and timestamp.isascii() and timestamp.isdecimal():
                timestamp = int(timestamp)
            if uid and type(timestamp) is int and timestamp > 0:
                updates[uid] = max(timestamp, updates.get(uid, 0))
    return [{"uid": uid, "lastUpdateTime": timestamp} for uid, timestamp in updates.items()]


def player_positions(messages: list[dict], members: list[dict]) -> list[dict]:
    positions = {}
    rows = [
        message["payload"] for message in messages
        if message.get("direction") == "serverToClient"
        and isinstance(message.get("payload"), dict)
        and {"uid", "name", "point", "pointId"} <= message["payload"].keys()
    ]
    for row in [*members, *rows]:
        uid = str(row.get("uid") or "")
        point = row.get("pointId")
        if isinstance(point, str) and point.isascii() and point.isdecimal():
            point = int(point)
        if uid and type(point) is int and 1 <= point <= 1_000_000:
            y, x = divmod(point - 1, 1000)
            positions[uid] = {"uid": uid, "x": x, "y": y}
    return list(positions.values())


def extract_game_data(pcap: Path, allow_partial: bool = False, analysis_archive: dict | None = None) -> dict:
    requests = {}
    responses = {}
    request_commands = set()
    decoded_messages = []
    decoded_requests = 0
    decoded_responses = 0
    streams = reassembled_directional_streams(pcap)
    server_streams = [stream for stream_key, stream in streams if stream_key[2] == GAME_PORT]
    sample_frames = sample_server_frames(server_streams)
    key = codec_key(sample_frames) if sample_frames else None
    for stream_key, stream in streams:
        if stream_key[2] != GAME_PORT:
            for index, marker in enumerate(stream):
                if marker != 0x80 or index + 3 > len(stream):
                    continue
                length = int.from_bytes(stream[index + 1:index + 3], "big")
                body = stream[index + 3:index + 3 + length]
                if not length or len(body) != length:
                    continue
                try:
                    root = parse_sfs(body)
                    envelope = root.get("p", {})
                    command, params = envelope.get("c"), envelope.get("p", {})
                    request_id = params.get("_id") if isinstance(params, dict) else None
                    decoded_requests += 1
                    decoded_messages.append({"direction": "clientToServer", "command": command or "unmatched", "requestId": request_id, "payload": params})
                    if command:
                        request_commands.add(str(command))
                    if command and request_id is not None:
                        requests[request_id] = (command, params)
                except Exception:
                    continue
        else:
            if key is None:
                continue
            for index, marker in enumerate(stream):
                if marker != 0xA0 or index + 3 > len(stream):
                    continue
                length = int.from_bytes(stream[index + 1:index + 3], "big")
                encrypted = stream[index + 3:index + 3 + length]
                if length < 12 or len(encrypted) != length:
                    continue
                try:
                    root = parse_sfs(decode_frame(encrypted, key))
                    payload = root.get("p", {}).get("p", {})
                    decoded_responses += 1
                    request_id = payload.get("_id") if isinstance(payload, dict) else None
                    request = requests.get(request_id)
                    command, params = request if request else (None, {})
                    decoded_messages.append({"direction": "serverToClient", "command": command or "unmatched", "requestId": request_id, "payload": payload})
                    if not isinstance(payload, dict):
                        continue
                    classify_response_payload(responses, payload)
                    if command in {"al.rank", "server.rank", "alliance.rank", "building.rank", "kill.rank", "kill.al.rank"}:
                        responses[command] = payload
                        if isinstance(params, dict) and params.get("type") is not None:
                            responses[f"{command}:{params['type']}"] = payload
                except Exception:
                    continue
    alliance_payload = responses.get("al.rank")
    alliance_captured = bool(alliance_payload and isinstance(alliance_payload.get("list"), list))
    if not alliance_captured and not allow_partial:
        raise SyncError("Alliance member data was not captured. Start capture, then reopen the Alliance member/rank list before finishing.")
    alliance_payload = alliance_payload if alliance_captured else {"list": []}
    country_by_uid = local_country_by_uid()
    alliance_id = str(alliance_payload.get("allianceId") or "")
    alliance_rank_payload = responses.get("alliance.rank:2") or responses.get("alliance.rank", {})
    alliance_rows = alliance_rank_payload.get("allianceRanking", []) if isinstance(alliance_rank_payload, dict) else []
    alliance_kill_payload = responses.get("kill.al.rank") or responses.get("alliance.rank:kill", {})
    alliance_kill_rows = alliance_kill_payload.get("allianceRanking", []) if isinstance(alliance_kill_payload, dict) else []
    own_alliance = next((row for row in alliance_rows if str(row.get("uid")) == alliance_id), {})
    alliance_tag, alliance_name = str(own_alliance.get("abbr") or ""), str(own_alliance.get("alliancename") or "")
    players = []
    for row in alliance_payload["list"]:
        player_uid = str(row.get("uid") or "")
        player_rank = int(row.get("rank") or 1)
        if not player_uid or not row.get("name"):
            continue
        players.append({"uid": player_uid, "name": str(row["name"]), "power": int(row.get("power") or 0), "totalKills": int(row.get("armyKill") or 0), "rank": player_rank, "allianceRank": f"R{player_rank}", "mainBuildingLevel": int(row.get("mainCityLv") or 0), "sex": int(row.get("sex") or 0), "country": country_by_uid.get(player_uid, ""), "allianceTag": alliance_tag, "allianceName": alliance_name})
    captured_at = datetime.now(timezone.utc).isoformat()
    result = {"source": "dark-war-game-data", "capturedAt": captured_at, "players": players}
    result["playerProfileUpdates"] = player_profile_updates(decoded_messages)
    result["playerPositions"] = player_positions(decoded_messages, alliance_payload["list"])
    server_payload = responses.get("server.rank:4") or responses.get("server.rank", {})
    server_kill_payload = responses.get("kill.rank") or responses.get("server.rank:3", {})
    server_rows = server_payload.get("serverRanking", []) if isinstance(server_payload, dict) else []
    server_kill_rows = server_kill_payload.get("serverRanking", []) if isinstance(server_kill_payload, dict) else []
    if server_rows and not is_state_player_power_ranking(server_rows):
        server_rows = []
    server_kills = {str(row.get("uid") or ""): int(row.get("armyKill") or 0) for row in server_kill_rows}
    if server_rows or alliance_rows:
        result["stateSnapshot"] = {"id": captured_at, "capturedAt": captured_at, "playerRanking": [{"uid": str(row.get("uid") or ""), "name": str(row.get("name") or ""), "rank": int(row.get("rank") or 0), "power": int(row.get("power") or 0), "totalKills": server_kills.get(str(row.get("uid") or "")), "sex": int(row.get("sex") or 0) or None, "level": int(row.get("lv") or 0) or None, "allianceName": str(row.get("allianceName") or ""), "allianceTag": str(row.get("abbr") or ""), "country": str(row.get("country") or "")} for row in server_rows], "allianceRanking": [{"uid": str(row.get("uid") or ""), "name": str(row.get("alliancename") or ""), "tag": str(row.get("abbr") or ""), "rank": int(row.get("rank") or 0), "power": int(row.get("fightpower") or 0), "leader": str(row.get("leader") or ""), "currentMembers": int(row.get("curMember") or 0), "maxMembers": int(row.get("maxMember") or 0), "country": str(row.get("country") or "")} for row in alliance_rows]}
    result["statePlayerKillRanking"] = [{"uid": str(row.get("uid") or ""), "name": str(row.get("name") or ""), "rank": int(row.get("rank") or 0), "totalKills": int(row.get("armyKill") or 0)} for row in server_kill_rows]
    result["stateAllianceKillRanking"] = [{"uid": str(row.get("uid") or ""), "name": str(row.get("alliancename") or ""), "tag": str(row.get("abbr") or ""), "rank": int(row.get("rank") or 0), "totalKills": int(row.get("armyKill") or 0)} for row in alliance_kill_rows]
    result["captureSummary"] = {
        "allianceMembers": len(players),
        "statePlayers": len(server_rows),
        "statePlayerKills": len(server_kill_rows),
        "stateAlliances": len(alliance_rows),
        "stateAllianceKills": len(alliance_kill_rows),
        "capturedPackets": sum(1 for _ in pcapng_packets(pcap)),
        "decodedRequests": decoded_requests,
        "decodedResponses": decoded_responses,
        "recognizedResponses": sorted(responses.keys()),
        "requestedCommands": sorted(request_commands),
        "tcpStreamGaps": tcp_stream_gap_summary(pcap),
        "missing": [name for name, present in (("allianceMembers", alliance_captured), ("statePlayers", bool(server_rows)), ("stateAlliances", bool(alliance_rows))) if not present],
    }
    if analysis_archive is not None:
        command_counts = {}
        field_paths = set()
        for message in decoded_messages:
            command = str(message.get("command") or "unmatched")
            command_counts[command] = command_counts.get(command, 0) + 1
            analysis_field_paths(message.get("payload"), paths=field_paths)
        analysis_archive.update({
            "source": "dark-war-decoded-analysis",
            "capturedAt": captured_at,
            "messageCount": len(decoded_messages),
            "commandSummary": [{"command": command, "messages": count} for command, count in sorted(command_counts.items())],
            "fieldPaths": sorted(field_paths),
            "recognizedResponses": sorted(responses.keys()),
            "messages": decoded_messages,
        })
    return result


def merge_game_data_results(sources: list[tuple[str, dict]]) -> dict:
    captured_at = max((result.get("capturedAt", "") for _name, result in sources), default=datetime.now(timezone.utc).isoformat())
    players = max((result.get("players", []) for _name, result in sources), key=len, default=[])
    player_rankings = [result.get("stateSnapshot", {}).get("playerRanking", []) for _name, result in sources]
    alliance_rankings = [result.get("stateSnapshot", {}).get("allianceRanking", []) for _name, result in sources]
    player_kill_rankings = [result.get("statePlayerKillRanking", []) for _name, result in sources]
    alliance_kill_rankings = [result.get("stateAllianceKillRanking", []) for _name, result in sources]
    player_ranking = list(max(player_rankings, key=len, default=[]))
    alliance_ranking = list(max(alliance_rankings, key=len, default=[]))
    player_kills = list(max(player_kill_rankings, key=len, default=[]))
    alliance_kills = list(max(alliance_kill_rankings, key=len, default=[]))
    kills_by_uid = {row.get("uid"): row.get("totalKills") for row in player_kills if row.get("uid")}
    if player_ranking:
        player_ranking = [{**row, "totalKills": kills_by_uid.get(row.get("uid"), row.get("totalKills"))} for row in player_ranking]
    profile_updates = {}
    positions = {}
    for _name, source in sorted(sources, key=lambda item: item[1].get("capturedAt", "")):
        for row in source.get("playerProfileUpdates", []):
            uid, timestamp = row["uid"], row["lastUpdateTime"]
            profile_updates[uid] = max(timestamp, profile_updates.get(uid, 0))
        positions.update((row["uid"], row) for row in source.get("playerPositions", []))
    result = {
        "source": "dark-war-game-data",
        "capturedAt": captured_at,
        "players": players,
        "playerPositions": list(positions.values()),
        "playerProfileUpdates": [
            {"uid": uid, "lastUpdateTime": timestamp}
            for uid, timestamp in profile_updates.items()
        ],
        "statePlayerKillRanking": player_kills,
        "stateAllianceKillRanking": alliance_kills,
    }
    if player_ranking or alliance_ranking:
        result["stateSnapshot"] = {
            "id": captured_at,
            "capturedAt": captured_at,
            "playerRanking": player_ranking,
            "allianceRanking": alliance_ranking,
        }
    summaries = [(name, source.get("captureSummary", {})) for name, source in sources]
    requested = sorted({command for _name, summary in summaries for command in summary.get("requestedCommands", [])})
    recognized = sorted({command for _name, summary in summaries for command in summary.get("recognizedResponses", [])})
    capture_gaps = {
        name: summary.get("tcpStreamGaps", {})
        for name, summary in summaries
    }
    server_gap_candidates = [
        int(gaps.get("server", {}).get("bytes") or 0)
        for gaps in capture_gaps.values()
        if int(gaps.get("server", {}).get("segments") or 0) > 0
    ]
    server_gap_bytes = min(server_gap_candidates, default=0)
    result["captureSummary"] = {
        "allianceMembers": len(players),
        "statePlayers": len(player_ranking),
        "statePlayerKills": len(player_kills),
        "stateAlliances": len(alliance_ranking),
        "stateAllianceKills": len(alliance_kills),
        "capturedPackets": sum(int(summary.get("capturedPackets") or 0) for _name, summary in summaries),
        "decodedRequests": sum(int(summary.get("decodedRequests") or 0) for _name, summary in summaries),
        "decodedResponses": sum(int(summary.get("decodedResponses") or 0) for _name, summary in summaries),
        "recognizedResponses": recognized,
        "requestedCommands": requested,
        "captureGaps": capture_gaps,
        "serverGapBytes": server_gap_bytes,
        "captureSources": [{"name": name, "summary": summary} for name, summary in summaries],
        "missing": [name for name, present in (("allianceMembers", bool(players)), ("statePlayers", bool(player_ranking)), ("stateAlliances", bool(alliance_ranking))) if not present],
    }
    return result


def desktop_directory() -> Path:
    candidates = []
    if os.environ.get("OneDrive"):
        candidates.append(Path(os.environ["OneDrive"]) / "Desktop")
    candidates.append(Path.home() / "Desktop")
    return next((path for path in candidates if path.is_dir()), candidates[-1])


def save_roster_snapshot(players: list[dict]) -> tuple[Path, Path]:
    output = desktop_directory() / "KVI Dark War Sync"
    output.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    json_path = output / f"KVI-Roster-{stamp}.json"
    csv_path = output / f"KVI-Roster-{stamp}.csv"
    json_path.write_text(json.dumps({"source": "alliance-cp-ranking", "capturedAt": datetime.now(timezone.utc).isoformat(), "players": players}, ensure_ascii=False, indent=2), encoding="utf-8")
    with csv_path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["rank", "name", "power", "allianceTag", "allianceName", "country"])
        writer.writeheader()
        writer.writerows(players)
    return json_path, csv_path


def save_game_snapshot(result: dict) -> tuple[Path, Path]:
    output = desktop_directory() / "KVI Dark War Sync"
    output.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    json_path = output / f"KVI-Game-Data-{stamp}.json"
    csv_path = output / f"KVI-Alliance-Members-{stamp}.csv"
    json_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    fields = ["uid", "name", "allianceRank", "mainBuildingLevel", "power", "totalKills", "sex", "country", "allianceTag", "allianceName"]
    with csv_path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(result["players"])
    return json_path, csv_path


def save_analysis_archive(archive: dict) -> Path:
    output = desktop_directory() / "KVI Dark War Sync"
    output.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    archive_path = output / f"KVI-Decoded-Archive-{stamp}.json"
    archive_path.write_text(
        json.dumps(
            archive,
            ensure_ascii=False,
            indent=2,
            default=lambda value: {"$bytesHex": value.hex()} if isinstance(value, bytes) else str(value),
        ),
        encoding="utf-8",
    )
    return archive_path


def save_capture_diagnostics(etl: Path, pcap: Path) -> tuple[Path, Path]:
    output = desktop_directory() / "KVI Dark War Sync"
    output.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    etl_path = output / f"KVI-Capture-{stamp}.etl"
    pcap_path = output / f"KVI-Capture-{stamp}.pcapng"
    shutil.copy2(etl, etl_path)
    shutil.copy2(pcap, pcap_path)
    return etl_path, pcap_path


def save_supplemental_capture(pcap: Path, label: str) -> Path:
    output = desktop_directory() / "KVI Dark War Sync"
    output.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    destination = output / f"KVI-{label}-Capture-{stamp}.pcapng"
    shutil.copy2(pcap, destination)
    return destination


class CaptureService:
    def __init__(self):
        self.directory = tempfile.TemporaryDirectory(prefix="kvi-darkwar-sync-")
        self.etl = Path(self.directory.name) / "capture.etl"
        self.pcap = Path(self.directory.name) / "capture.pcapng"
        self.raw_pcap = Path(self.directory.name) / "raw-ip-capture.pcapng"
        self.divert_pcap = Path(self.directory.name) / "windivert-capture.pcapng"
        self.raw_capture = RawIpCapture(self.raw_pcap)
        self.divert_capture = WinDivertCapture(self.divert_pcap)
        self.capturing, self.lock = False, threading.Lock()
        self.capture_components = DEFAULT_PKTMON_COMPONENTS

    def start(self):
        with self.lock:
            if self.capturing:
                return
            for path in (self.etl, self.pcap, self.raw_pcap, self.divert_pcap):
                if path.exists():
                    path.unlink()
            remove_capture_filter()
            server_addresses = game_server_addresses()
            divert_started = self.divert_capture.start()
            if divert_started:
                print("[WINDIVERT CAPTURE] Passive full-duplex game capture active.", flush=True)
            else:
                print(f"[WINDIVERT WARNING] {self.divert_capture.error or 'Capture unavailable'}; using Windows fallbacks.", flush=True)
            raw_sockets = self.raw_capture.start(game_local_addresses(), server_addresses)
            if raw_sockets:
                print(f"[RAW CAPTURE] Listening on {raw_sockets} game network interface.", flush=True)
            else:
                print("[RAW CAPTURE WARNING] Windows raw capture was unavailable; using PktMon fallback.", flush=True)
            if server_addresses:
                for index, address in enumerate(server_addresses):
                    run([
                        "pktmon", "filter", "add", f"KVI-DarkWar-{index + 1}",
                        "-i", address, "-t", "TCP", "-p", str(GAME_PORT),
                    ])
                print(f"[CAPTURE TARGET] {', '.join(server_addresses)}", flush=True)
            else:
                run(["pktmon", "filter", "add", "KVI-DarkWar", "-t", "TCP", "-p", str(GAME_PORT)])
                print("[CAPTURE TARGET] Game port fallback", flush=True)
            try:
                self.capture_components = DEFAULT_PKTMON_COMPONENTS
                run(pktmon_start_command(self.etl, self.capture_components))
                print("[CAPTURE MODE] NIC-level capture (complete TCP streams)", flush=True)
            except SyncError as nic_error:
                print(f"[CAPTURE MODE WARNING] NIC capture unavailable: {nic_error}", flush=True)
                try:
                    self.capture_components = ("all",)
                    run(pktmon_start_command(self.etl, self.capture_components))
                    print("[CAPTURE MODE] Compatibility fallback", flush=True)
                except Exception:
                    self.divert_capture.stop()
                    self.raw_capture.stop()
                    remove_capture_filter()
                    raise
            self.capturing = True
            print("\n[CAPTURING] Open Alliance members, State player power and State alliance power screens.", flush=True)
            print("Return to the planner and click Finish & import after all three screens have loaded.\n", flush=True)

    def stop(self):
        with self.lock:
            self.divert_capture.stop()
            self.raw_capture.stop()
            if self.capturing:
                try:
                    run(["pktmon", "stop"])
                finally:
                    self.capturing = False
                    remove_capture_filter()

    def finish(self):
        with self.lock:
            if not self.capturing:
                raise SyncError("Capture is not running. Click Start capture first.")
            print("[FINALIZING] Waiting for in-flight game responses...", flush=True)
            time.sleep(3)
            divert_packet_count = self.divert_capture.stop()
            raw_packet_count = self.raw_capture.stop()
            try:
                run(["pktmon", "stop"])
            finally:
                self.capturing = False
                remove_capture_filter()
            run(["pktmon", "etl2pcap", str(self.etl), "--out", str(self.pcap)])
            etl_path, pcap_path = save_capture_diagnostics(self.etl, self.pcap)
            raw_pcap_path = save_supplemental_capture(self.raw_pcap, "Raw-IP") if raw_packet_count and self.raw_pcap.is_file() else None
            divert_pcap_path = save_supplemental_capture(self.divert_pcap, "WinDivert") if divert_packet_count and self.divert_pcap.is_file() else None
            print(f"[CAPTURE SOURCE] WinDivert {divert_packet_count} + PktMon + Raw IP {raw_packet_count} packets", flush=True)
            print(f"[RAW SAVED] {pcap_path}", flush=True)
            try:
                source_results = []
                source_archives = {}
                if divert_pcap_path:
                    divert_archive = {}
                    source_results.append(("winDivert", extract_game_data(self.divert_pcap, allow_partial=True, analysis_archive=divert_archive)))
                    source_archives["winDivert"] = divert_archive
                pktmon_archive = {}
                source_results.append(("pktmon", extract_game_data(self.pcap, allow_partial=True, analysis_archive=pktmon_archive)))
                source_archives["pktmon"] = pktmon_archive
                if raw_pcap_path:
                    raw_archive = {}
                    source_results.append(("rawIp", extract_game_data(self.raw_pcap, allow_partial=True, analysis_archive=raw_archive)))
                    source_archives["rawIp"] = raw_archive
                result = merge_game_data_results(source_results)
                result["captureSummary"]["captureMode"] = f"{'windivert+' if divert_pcap_path else ''}pktmon-{' '.join(self.capture_components)}"
                analysis_archive = {
                    "source": "dark-war-decoded-analysis",
                    "capturedAt": result["capturedAt"],
                    "sources": source_archives,
                }
            except Exception as error:
                failure = {
                    "source": "dark-war-game-data-error",
                    "capturedAt": datetime.now(timezone.utc).isoformat(),
                    "players": [],
                    "captureSummary": {"error": str(error), "rawCapture": str(pcap_path), "etlCapture": str(etl_path)},
                }
                json_path, _csv_path = save_game_snapshot(failure)
                print(f"[SAVED] {json_path}", flush=True)
                raise SyncError(f"Captured packets could not be decoded. Diagnostic files were saved to {pcap_path} and {json_path}.") from error
            analysis_path = save_analysis_archive(analysis_archive)
            result["captureSummary"]["analysisArchive"] = str(analysis_path)
            result["captureSummary"]["rawCapture"] = str(pcap_path)
            result["captureSummary"]["etlCapture"] = str(etl_path)
            if raw_pcap_path:
                result["captureSummary"]["rawIpCapture"] = str(raw_pcap_path)
            if divert_pcap_path:
                result["captureSummary"]["winDivertCapture"] = str(divert_pcap_path)
            state = result.get("stateSnapshot", {})
            state_player_count = len(state.get("playerRanking", []))
            state_alliance_count = len(state.get("allianceRanking", []))
            kill_count = len(result.get("statePlayerKillRanking", [])) + len(result.get("stateAllianceKillRanking", []))
            server_gap_bytes = int(result["captureSummary"].get("serverGapBytes") or 0)
            if not result["players"] and not state_player_count and not state_alliance_count and not kill_count:
                if int(result["captureSummary"].get("capturedPackets") or 0) == 0:
                    result["captureSummary"]["warning"] = transport_warning()
                else:
                    result["captureSummary"]["warning"] = "Ranking requests were seen, but no complete ranking response was decoded. Reopen the listed screens and wait for each list to finish loading before Finish."
                print(f"[WARNING] {result['captureSummary']['warning']}", flush=True)
            elif result["captureSummary"].get("missing") and server_gap_bytes:
                result["captureSummary"]["warning"] = f"The Windows capture stream had {server_gap_bytes} missing server bytes. Saved complete categories; retry the red categories in a new capture."
                print(f"[WARNING] Capture stream had {server_gap_bytes} missing server bytes.", flush=True)
            json_path, _csv_path = save_game_snapshot(result)
            print(f"[SAVED] {json_path}", flush=True)
            print(f"[ANALYSIS SAVED] {analysis_path}", flush=True)
            print(f"[COMPLETE] Read {len(result['players'])} alliance members, {state_player_count} state players and {state_alliance_count} alliances.", flush=True)
            return result


def make_handler(service: CaptureService, token: str):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, _format, *_args):
            return

        def end_headers(self):
            origin = self.headers.get("Origin")
            if origin in ALLOWED_ORIGINS:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Headers", "X-KVI-Sync-Token, Content-Type")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
                self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Cache-Control", "no-store")
            super().end_headers()

        def send_json(self, status: int, value: dict):
            body = json.dumps(value, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def authorized(self):
            return secrets.compare_digest(self.headers.get("X-KVI-Sync-Token", ""), token)

        def do_OPTIONS(self):
            self.send_response(204)
            self.end_headers()

        def do_GET(self):
            if not self.authorized():
                self.send_json(401, {"error": "Invalid local sync token."})
            elif self.path == "/health":
                self.send_json(200, {"ok": True, "capturing": service.capturing})
            else:
                self.send_json(404, {"error": "Not found."})

        def do_POST(self):
            if not self.authorized():
                self.send_json(401, {"error": "Invalid local sync token."})
                return
            try:
                if self.path == "/capture/start":
                    service.start()
                    self.send_json(200, {"capturing": True})
                elif self.path == "/capture/finish":
                    result = service.finish()
                    self.send_json(200, result)
                    self.wfile.flush()
                elif self.path == "/shutdown":
                    service.stop()
                    self.send_json(200, {"stopping": True})
                    self.wfile.flush()
                    threading.Thread(target=self.server.shutdown, daemon=True).start()
                else:
                    self.send_json(404, {"error": "Not found."})
            except SyncError as error:
                print(f"[ACTION NEEDED] {error}", flush=True)
                self.send_json(400, {"error": str(error)})
            except Exception:
                print("[ERROR] The helper encountered an unexpected error.", flush=True)
                self.send_json(500, {"error": "The local sync helper encountered an unexpected error."})

    return Handler


def connection_fragment(url: str, token: str) -> str:
    raw = json.dumps({"url": url, "token": token}, separators=(",", ":")).encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def open_planner(site_url: str, url: str, token: str):
    webbrowser.open(f"{site_url}#dark-war-sync={connection_fragment(url, token)}")


def reconnect_existing(site_url: str) -> bool:
    try:
        connection = json.loads(CONNECTION_FILE.read_text(encoding="utf-8"))
        request = urllib.request.Request(f"{connection['url']}/health", headers={"X-KVI-Sync-Token": connection["token"]})
        with urllib.request.urlopen(request, timeout=1) as response:
            if response.status != 200:
                return False
        open_planner(site_url, connection["url"], connection["token"])
        return True
    except Exception:
        return False


def main():
    parser = argparse.ArgumentParser(description="Read visible Dark War alliance and state ranking data for KVI Planner.")
    parser.add_argument("--site-url", default="https://kivircikfizikci.github.io/kvi/")
    parser.add_argument("--port", type=int, default=17616)
    args = parser.parse_args()
    ctypes.windll.kernel32.SetConsoleTitleW("KVI Dark War Sync")
    mutex = ctypes.windll.kernel32.CreateMutexW(None, False, MUTEX_NAME)
    if not mutex:
        raise SyncError("Unable to create the local sync lock.")
    if ctypes.windll.kernel32.GetLastError() == 183:
        if reconnect_existing(args.site_url):
            return
        raise SyncError("Dark War Sync is already running. End the existing helper from Task Manager and start it again.")
    locate_game_files()
    token, service = secrets.token_urlsafe(32), CaptureService()
    server = SyncServer(("127.0.0.1", args.port), make_handler(service, token))
    local_url = f"http://127.0.0.1:{args.port}"
    STATE_DIRECTORY.mkdir(parents=True, exist_ok=True)
    CONNECTION_FILE.write_text(json.dumps({"url": local_url, "token": token}), encoding="utf-8")
    print("=" * 52, flush=True)
    print(" KVI DARK WAR SYNC", flush=True)
    print("=" * 52, flush=True)
    print("[READY] Local helper is connected to KVI Planner.", flush=True)
    print("Keep this window open while syncing.", flush=True)
    print("Start and finish capture from this app or from KVI Planner.", flush=True)
    print("Close the helper when you are finished.\n", flush=True)
    open_planner(args.site_url, local_url, token)
    try:
        server.serve_forever()
    finally:
        if service.capturing:
            try:
                service.stop()
            except Exception:
                pass
        else:
            service.divert_capture.stop()
            service.raw_capture.stop()
        server.server_close()
        service.directory.cleanup()
        try:
            saved = json.loads(CONNECTION_FILE.read_text(encoding="utf-8"))
            if saved.get("token") == token:
                CONNECTION_FILE.unlink(missing_ok=True)
        except Exception:
            pass
        ctypes.windll.kernel32.CloseHandle(mutex)


if __name__ == "__main__":
    try:
        main()
    except SyncError as error:
        print(f"[ERROR] {error}", flush=True)
        raise SystemExit(1)
