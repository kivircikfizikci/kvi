from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from difflib import SequenceMatcher
import re
import threading
import unicodedata

from PIL import Image, ImageGrab
from rapidocr import RapidOCR
from rapidocr.utils.typings import LangRec, ModelType, OCRVersion
import win32api
import win32con
import win32gui
import win32process


SCAN_TYPES = {
    "alliance_info": ("Alliance identity", "Alliance"),
    "alliance_members": ("Alliance members · sex & watchtower", "Members"),
    "alliance_power": ("Alliance member CP", "Ranking · CP"),
    "alliance_kills": ("Alliance member kills", "Ranking · Kills"),
    "state_alliance_power": ("1. State alliance CP ranking", "Alliance CP"),
    "state_alliance_kills": ("2. State alliance kill ranking", "Alliance Kills"),
    "state_player_power": ("3. State personal CP", "Personal CP"),
    "state_player_kills": ("4. State personal kills", "Personal Kills"),
    "state_player_level": ("5. State watchtower level", "Watchtower Level"),
}

RANKING_TYPES = set(SCAN_TYPES) - {"alliance_members"}
SCAN_LIMITS = {
    "alliance_info": 1,
    "alliance_members": 100,
    "alliance_power": 100,
    "alliance_kills": 100,
    "state_player_power": 150,
    "state_player_kills": 150,
    "state_player_level": 150,
    "state_alliance_power": 150,
    "state_alliance_kills": 150,
}


@dataclass(frozen=True)
class OcrToken:
    text: str
    confidence: float
    left: float
    top: float
    right: float
    bottom: float

    @property
    def x(self) -> float:
        return (self.left + self.right) / 2

    @property
    def y(self) -> float:
        return (self.top + self.bottom) / 2


_engine: RapidOCR | None = None
_engine_lock = threading.Lock()
_inference_lock = threading.RLock()


def ocr_engine() -> RapidOCR:
    global _engine
    with _engine_lock:
        if _engine is None:
            # Dark War names commonly mix Latin and Hangul. The default
            # Chinese recognizer can detect a Korean name box but returns no
            # text for it; the Korean v4 mobile model reads both scripts.
            _engine = RapidOCR(params={
                "Rec.lang_type": LangRec.KOREAN,
                "Rec.ocr_version": OCRVersion.PPOCRV4,
                "Rec.model_type": ModelType.MOBILE,
            })
    return _engine


def tokens_from_image(image: Image.Image) -> list[OcrToken]:
    # RapidOCR keeps use_det/use_cls/use_rec as mutable engine state. Always
    # set all three modes explicitly and serialize calls from multiple scan
    # dialogs so a badge-recognition pass cannot leak into the next frame.
    with _inference_lock:
        result = ocr_engine()(
            image.convert("RGB"), text_score=0.50,
            # Game UI text is always upright; skipping orientation
            # classification removes a full model pass from every frame.
            use_det=True, use_cls=False, use_rec=True,
        )
    boxes = getattr(result, "boxes", None)
    if boxes is None:
        return []
    tokens = []
    for box, text, score in zip(boxes, result.txts, result.scores):
        xs, ys = [float(point[0]) for point in box], [float(point[1]) for point in box]
        tokens.append(OcrToken(str(text).strip(), float(score), min(xs), min(ys), max(xs), max(ys)))
    return tokens


def _process_name(pid: int) -> str:
    try:
        handle = win32api.OpenProcess(win32con.PROCESS_QUERY_INFORMATION | win32con.PROCESS_VM_READ, False, pid)
        try:
            return win32process.GetModuleFileNameEx(handle, 0).rsplit("\\", 1)[-1]
        finally:
            win32api.CloseHandle(handle)
    except Exception:
        return ""


def find_darkwar_window() -> int:
    matches: list[int] = []

    def visit(hwnd: int, _extra: object):
        if not win32gui.IsWindowVisible(hwnd) or win32gui.IsIconic(hwnd):
            return
        _thread, pid = win32process.GetWindowThreadProcessId(hwnd)
        title = win32gui.GetWindowText(hwnd).lower()
        process = _process_name(pid).lower()
        # A broad title match also catches "KVI Dark War OCR Sync" itself.
        # Only accept the game executable (or its exact game window title).
        if process == "darkwar.exe" or title == "darkwar":
            left, top, right, bottom = win32gui.GetWindowRect(hwnd)
            if right - left >= 500 and bottom - top >= 500:
                matches.append(hwnd)

    win32gui.EnumWindows(visit, None)
    if not matches:
        raise RuntimeError("Dark War window was not found. Open the game and keep the ranking screen visible.")
    return max(matches, key=lambda hwnd: (win32gui.GetWindowRect(hwnd)[2] - win32gui.GetWindowRect(hwnd)[0]) * (win32gui.GetWindowRect(hwnd)[3] - win32gui.GetWindowRect(hwnd)[1]))


def darkwar_client_bounds(hwnd: int | None = None) -> tuple[int, int, int, int]:
    hwnd = hwnd or find_darkwar_window()
    client_left, client_top, client_right, client_bottom = win32gui.GetClientRect(hwnd)
    left, top = win32gui.ClientToScreen(hwnd, (client_left, client_top))
    right, bottom = win32gui.ClientToScreen(hwnd, (client_right, client_bottom))
    if right - left < 20 or bottom - top < 20:
        raise RuntimeError("Dark War client area is too small to capture.")
    return left, top, right, bottom


def _capture_visible_game(hwnd: int | None = None) -> Image.Image:
    # Dark War uses a DirectX surface. ImageGrab(window=hwnd) can return a
    # stale cached frame (often a previously opened chat screen), so capture
    # the actual visible client pixels instead.
    return ImageGrab.grab(bbox=darkwar_client_bounds(hwnd), all_screens=True, include_layered_windows=True)


def capture_darkwar_window(region: tuple[int, int, int, int] | None = None) -> Image.Image:
    image = _capture_visible_game(find_darkwar_window())
    if region is None:
        return image
    left, top, right, bottom = region
    left, right = sorted((max(0, min(image.width, int(left))), max(0, min(image.width, int(right)))))
    top, bottom = sorted((max(0, min(image.height, int(top))), max(0, min(image.height, int(bottom)))))
    if right - left < 20 or bottom - top < 20:
        raise RuntimeError("The selected scan area is too small.")
    return image.crop((left, top, right, bottom))


def capture_darkwar_window_with_bounds() -> tuple[Image.Image, tuple[int, int, int, int]]:
    hwnd = find_darkwar_window()
    bounds = darkwar_client_bounds(hwnd)
    return _capture_visible_game(hwnd), bounds


def normalize_name(value: str) -> str:
    value = unicodedata.normalize("NFKC", value).strip()
    value = re.sub(r"\s+", " ", value)
    return value.strip(" |")


def identity(value: str) -> str:
    return re.sub(r"[^\w]+", "", normalize_name(value).casefold(), flags=re.UNICODE)


def comparable_identity(value: str) -> str:
    """Normalize characters OCR commonly confuses in player names."""
    return identity(value).translate(str.maketrans({
        "0": "o", "1": "l", "i": "l", "|": "l", "5": "s", "8": "b",
    }))


class CanonicalNameRegistry:
    """Resolve OCR name variants to one stable player identity."""

    LOCK_THRESHOLD = 0.9995  # displayed as 100.0%

    def __init__(self, locked_names: list[str] | None = None):
        self._entries: dict[str, dict] = {}
        self._next_id = 1
        for name in locked_names or []:
            self.observe(name, 1.0)

    @staticmethod
    def _similarity(left: str, right: str) -> float:
        raw_left, raw_right = identity(left), identity(right)
        cmp_left, cmp_right = comparable_identity(left), comparable_identity(right)
        if not raw_left or not raw_right:
            return 0.0
        if cmp_left == cmp_right:
            return 1.0
        # Numeric suffixes commonly distinguish real players (Player7 vs
        # Player8). Only merge them when confusable normalization already made
        # the complete names identical.
        left_digits = "".join(re.findall(r"\d", raw_left))
        right_digits = "".join(re.findall(r"\d", raw_right))
        if left_digits and right_digits and left_digits != right_digits:
            return 0.0
        return max(
            SequenceMatcher(None, raw_left, raw_right).ratio(),
            SequenceMatcher(None, cmp_left, cmp_right).ratio(),
        )

    def observe(self, name: str, confidence: float = 0.0, tag: str = "", scope: str = "player") -> tuple[str, str]:
        name = normalize_name(name)
        if not identity(name):
            return name, ""
        confidence = max(0.0, min(1.0, float(confidence or 0)))
        tag_key = identity(tag)
        best_id, best_score = "", 0.0
        for entry_id, entry in self._entries.items():
            if entry.get("scope", "player") != scope:
                continue
            if tag_key and entry["tag"] and tag_key != entry["tag"]:
                continue
            score = self._similarity(name, entry["name"])
            length = max(len(identity(name)), len(identity(entry["name"])))
            threshold = 0.94 if length <= 5 else 0.88
            if score >= threshold and score > best_score:
                best_id, best_score = entry_id, score
        locked = confidence >= self.LOCK_THRESHOLD
        if not best_id:
            best_id = f"name:{self._next_id}"
            self._next_id += 1
            self._entries[best_id] = {
                "name": name, "confidence": confidence, "locked": locked, "tag": tag_key, "scope": scope,
            }
            return name, best_id
        entry = self._entries[best_id]
        if not entry["tag"] and tag_key:
            entry["tag"] = tag_key
        if not entry["locked"] and (locked or confidence > entry["confidence"]):
            entry.update(name=name, confidence=confidence, locked=locked)
        return entry["name"], best_id

    def name_for(self, entry_id: str, fallback: str = "") -> str:
        return self._entries.get(entry_id, {}).get("name", fallback)

    def correct(self, observed_name: str, corrected_name: str, tag: str = "", scope: str = "player") -> str:
        """Make an explicit user edit the authoritative canonical spelling."""
        corrected_name = normalize_name(corrected_name)
        _name, entry_id = self.observe(observed_name, 0.0, tag, scope)
        if not entry_id or not identity(corrected_name):
            return corrected_name
        self._entries[entry_id].update(
            name=corrected_name,
            confidence=1.0,
            locked=True,
            tag=identity(tag) or self._entries[entry_id].get("tag", ""),
            scope=scope,
        )
        return corrected_name

    def locked_names(self) -> list[str]:
        return sorted(
            (entry["name"] for entry in self._entries.values() if entry["locked"] and entry.get("scope", "player") == "player"),
            key=identity,
        )


def _digits(value: str) -> str:
    table = str.maketrans({"O": "0", "o": "0", "I": "1", "l": "1", "|": "1", "S": "5"})
    return re.sub(r"\D", "", value.translate(table))


def integer_value(value: str) -> int | None:
    digits = _digits(value)
    return int(digits) if digits else None


def split_tag_name(value: str) -> tuple[str, str]:
    value = normalize_name(value)
    match = re.match(r"^\[([^\]]{1,12})\]\s*(.+)$", value)
    if not match:
        return "", value
    return normalize_name(match.group(1)), normalize_name(match.group(2))


def _looks_like_value(token: OcrToken, width: int, scan_type: str) -> bool:
    if token.x < width * 0.62:
        return False
    value = integer_value(token.text)
    if value is None:
        return False
    if scan_type == "state_player_level":
        return 1 <= value <= 50
    return value >= 100


def _name_near(tokens: list[OcrToken], value: OcrToken, width: int) -> OcrToken | None:
    candidates = [
        token for token in tokens
        if width * 0.20 <= token.x <= width * 0.62
        and abs(token.y - value.y) <= max(18, (value.bottom - value.top) * 1.25)
        and not re.fullmatch(r"R[1-5]", token.text, re.I)
        and token.text.lower() not in {"survivor", "name", "ranking", "cp", "kills", "level"}
        and len(token.text.strip()) >= 2
        and not _looks_like_notification(token.text)
    ]
    return max(candidates, key=lambda token: (token.confidence, len(token.text)), default=None)


def _looks_like_notification(value: str) -> bool:
    normalized = normalize_name(value).casefold()
    phrases = (
        "launched a rally", "alliance rally", "started a rally",
        "joined the alliance", "left the alliance", "reinforcements",
        "is attacking", "was attacked", "obtained", "defeated",
    )
    return any(phrase in normalized for phrase in phrases)


def parse_ranking_tokens(tokens: list[OcrToken], size: tuple[int, int], scan_type: str) -> list[dict]:
    width, height = size
    rows = []
    max_y_ratio = 0.98 if scan_type in {"alliance_power", "alliance_kills"} else 0.90
    for value_token in tokens:
        if not (height * 0.10 <= value_token.y <= height * max_y_ratio):
            continue
        if not _looks_like_value(value_token, width, scan_type):
            continue
        name_token = _name_near(tokens, value_token, width)
        if not name_token:
            continue
        value = integer_value(value_token.text)
        if value is None:
            continue
        tag, name = split_tag_name(name_token.text)
        if not name or name.lower() in {"survivor", "alliance name"}:
            continue
        row = {
            "name": name,
            "tag": tag,
            "value": value,
            "confidence": round(min(name_token.confidence, value_token.confidence), 4),
            "screenY": round(value_token.y, 1),
        }
        if scan_type in {"alliance_power", "alliance_kills"}:
            row["nameLeft"] = round(name_token.left, 1)
        rows.append(row)
    unique = {}
    for row in rows:
        key = (identity(row.get("tag", "")), identity(row["name"]))
        if key not in unique or row["confidence"] > unique[key]["confidence"]:
            unique[key] = row
    return list(unique.values())


def _member_power_level(value: str) -> tuple[int | None, int | None]:
    normalized = value.translate(str.maketrans({"O": "0", "o": "0", "I": "1", "l": "1"})).replace(" ", "")
    match = re.search(r"(\d+)(?:[.,](\d{1,2}))?M$", normalized, re.I)
    if not match:
        return None, None
    whole, fraction = match.group(1), match.group(2) or ""
    choices = []
    for split in (2, 1):
        if len(whole) <= split:
            continue
        level, power_whole = int(whole[:split]), whole[split:]
        if 1 <= level <= 50 and 1 <= int(power_whole) <= 999:
            power = int(float(f"{power_whole}.{fraction}" if fraction else power_whole) * 1_000_000)
            choices.append((level, power))
    return choices[0] if choices else (None, None)


def parse_member_tokens(tokens: list[OcrToken], size: tuple[int, int]) -> list[dict]:
    width, height = size
    rows = []
    for detail in tokens:
        level, power = _member_power_level(detail.text)
        if level is None or power is None or not (height * 0.15 <= detail.y <= height * 0.96):
            continue
        candidates = [
            token for token in tokens
            if abs(token.x - detail.x) <= width * 0.09
            and 8 <= detail.y - token.y <= 30
            and len(token.text.strip()) >= 2
            and token.text.lower() not in {"online", "vacant"}
            and not _looks_like_notification(token.text)
            and not re.fullmatch(r"\d+[mhd]\s+ago", token.text.strip(), re.I)
        ]
        name_token = max(candidates, key=lambda token: (token.confidence, len(token.text)), default=None)
        if not name_token:
            continue
        name = normalize_name(name_token.text)
        rows.append({
            "name": name,
            "level": level,
            "confidence": round(min(name_token.confidence, detail.confidence), 4),
            "screenX": round(name_token.x, 1),
            "nameLeft": round(name_token.left, 1),
            "nameRight": round(name_token.right, 1),
            "screenY": round(name_token.y, 1),
        })
    # The leader uses a separate top layout: power is shown before the HQ
    # level rather than combined like normal member cards.
    for detail in tokens:
        match = re.search(r"(\d{1,3}(?:[.,]\d{1,2})?)M\D*(\d{1,2})$", detail.text.replace(" ", ""), re.I)
        if not match or not (height * 0.15 <= detail.y <= height * 0.28):
            continue
        candidates = [
            token for token in tokens
            if abs(token.x - detail.x) <= width * 0.12
            and 8 <= detail.y - token.y <= 38
            and len(token.text.strip()) >= 3
            and token.text.lower() != "online"
        ]
        name_token = max(candidates, key=lambda token: (token.confidence, len(token.text)), default=None)
        if not name_token:
            continue
        rows.append({
            "name": normalize_name(name_token.text),
            "level": int(match.group(2)),
            "confidence": round(min(name_token.confidence, detail.confidence), 4),
            "screenX": round(name_token.x, 1),
            "nameLeft": round(name_token.left, 1),
            "nameRight": round(name_token.right, 1),
            "screenY": round(name_token.y, 1),
        })
    unique = {}
    for row in rows:
        key = identity(row["name"])
        if key and (key not in unique or row["confidence"] > unique[key]["confidence"]):
            unique[key] = row
    return list(unique.values())


def member_rank_tokens(image: Image.Image, tokens: list[OcrToken]) -> list[OcrToken]:
    """Re-read the tiny yellow R1-R5 badges at a larger scale."""
    width, height = image.size
    header_y = []
    for token in tokens:
        compact = token.text.replace(" ", "")
        if token.x >= width * 0.68 and height * 0.30 <= token.y <= height * 0.94 and re.fullmatch(r"\d{1,3}(?:/\d{1,3})?", compact):
            if all(abs(token.y - existing) > 16 for existing in header_y):
                header_y.append(token.y)
    results = []
    scale = 4
    for center_y in header_y:
        left, right = int(width * 0.11), int(width * 0.22)
        top, bottom = max(0, int(center_y - 27)), min(height, int(center_y + 27))
        crop = image.crop((left, top, right, bottom)).resize(((right - left) * scale, (bottom - top) * scale), Image.Resampling.LANCZOS)
        for token in tokens_from_image(crop):
            match = re.search(r"R\s*([1-5])", token.text, re.I)
            if not match:
                continue
            results.append(OcrToken(
                f"R{match.group(1)}", token.confidence,
                left + token.left / scale, top + token.top / scale,
                left + token.right / scale, top + token.bottom / scale,
            ))
            break
    return results


def apply_member_sex(image: Image.Image, rows: list[dict]) -> list[dict]:
    rgb = image.convert("RGB")
    for row in rows:
        name_left = int(float(row.get("nameLeft") or row.get("screenX") or 0))
        center_y = int(float(row.get("screenY") or 0))
        if name_left <= 0 or center_y <= 0:
            continue
        if row.get("allianceRank") == "R5":
            name_right = int(float(row.get("nameRight") or row.get("screenX") or 0))
            crop = rgb.crop((max(0, name_right - 4), max(0, center_y - 15), min(rgb.width, name_right + 38), min(rgb.height, center_y + 15)))
        else:
            crop = rgb.crop((max(0, name_left - 42), max(0, center_y - 17), min(rgb.width, name_left + 28), min(rgb.height, center_y + 17)))
        blue = pink = 0
        colored_x: list[int] = []
        crop_left = max(0, (name_right - 4) if row.get("allianceRank") == "R5" else (name_left - 42))
        for index, (red, green, blue_value) in enumerate(crop.getdata()):
            if blue_value >= 150 and green >= 105 and red <= 130 and blue_value >= red + 45:
                blue += 1
                colored_x.append(crop_left + index % crop.width)
            if red >= 180 and blue_value >= 105 and green <= 165 and red >= green + 45:
                pink += 1
                colored_x.append(crop_left + index % crop.width)
        if max(blue, pink) >= 4:
            row["sex"] = 1 if blue > pink else 2
            # The colored sex icon can be merged into the OCR name box and
            # recognized as O/0. Remove it only when the icon is inside the
            # name box, preserving real O/0-prefixed nicknames.
            name = str(row.get("name") or "")
            if row.get("allianceRank") != "R5" and colored_x and max(colored_x) >= name_left + 5:
                cleaned = re.sub(r"^[O0]\s*", "", name, count=1)
                if cleaned:
                    row["name"] = cleaned
    return rows


def parse_alliance_info_tokens(tokens: list[OcrToken], size: tuple[int, int]) -> list[dict]:
    _width, height = size
    for token in sorted(tokens, key=lambda item: (-item.confidence, item.y)):
        if token.y > height * 0.30:
            continue
        match = re.search(r"[<\[]\s*([^>\]]{1,12})\s*[>\]]\s*(.+)", token.text)
        if match:
            return [{
                "tag": normalize_name(match.group(1)),
                "name": normalize_name(match.group(2)),
                "confidence": round(token.confidence, 4),
                "screenY": round(token.y, 1),
            }]
    return []


def apply_alliance_ranks(image: Image.Image, rows: list[dict]) -> list[dict]:
    """Read the R1-R5 badge immediately to the left of each ranking name."""
    for row in rows:
        name_left = int(float(row.get("nameLeft") or 0))
        center_y = int(float(row.get("screenY") or 0))
        if name_left <= 20 or center_y <= 0:
            continue
        left, right = max(0, name_left - 63), max(1, name_left - 12)
        top, bottom = max(0, center_y - 27), min(image.height, center_y + 27)
        crop = image.crop((left, top, right, bottom)).resize((200, 200), Image.Resampling.LANCZOS)
        with _inference_lock:
            result = ocr_engine()(crop, use_det=False, use_cls=False, use_rec=True)
        texts = tuple(result.txts or ())
        scores = tuple(result.scores or ())
        if not texts:
            continue
        match = re.search(r"R\s*([1-5])", str(texts[0]), re.I)
        if match:
            row["allianceRank"] = f"R{match.group(1)}"
            row["rankConfidence"] = round(float(scores[0]) if scores else 0.0, 4)
    return rows


def parse_image(image: Image.Image, scan_type: str) -> list[dict]:
    if scan_type not in SCAN_TYPES:
        raise ValueError(f"Unknown OCR scan type: {scan_type}")
    tokens = tokens_from_image(image)
    if scan_type == "alliance_info":
        return parse_alliance_info_tokens(tokens, image.size)
    if scan_type == "alliance_members":
        return apply_member_sex(image, parse_member_tokens(tokens, image.size))
    rows = parse_ranking_tokens(tokens, image.size, scan_type)
    if scan_type in {"alliance_power", "alliance_kills"}:
        rows = apply_alliance_ranks(image, rows)
    return rows


class OcrAccumulator:
    MIN_CONFIDENCE = 0.90

    def __init__(self, scan_type: str, seed: list[dict] | None = None, registry: CanonicalNameRegistry | None = None):
        self.scan_type = scan_type
        self.limit = SCAN_LIMITS[scan_type]
        self.registry = registry or CanonicalNameRegistry()
        self._rows: dict[str, dict] = {}
        for row in seed or []:
            self.add([row], seed=True)

    def add(self, rows: list[dict], seed: bool = False):
        for row in rows:
            confidence = float(row.get("confidence", 1.0) or 0)
            # A weak OCR result is not useful evidence. Do not show or retain
            # it; a later frame can try the same visible row again.
            if confidence < self.MIN_CONFIDENCE:
                continue
            scope = "alliance" if self.scan_type in {"alliance_info", "state_alliance_power", "state_alliance_kills"} else "player"
            canonical_name, canonical_id = self.registry.observe(
                str(row.get("name") or ""),
                confidence,
                str(row.get("tag") or ""),
                scope,
            )
            if not canonical_id:
                continue
            current = self._rows.get(canonical_id)
            if current is None and len(self._rows) >= self.limit:
                continue
            observations = (
                int(current.get("observations") or 1) + 1
                if current
                else max(1, int(row.get("observations") or 1))
            )
            if current is None or confidence >= float(current.get("confidence") or 0):
                merged = {**row, "name": canonical_name, "_canonicalId": canonical_id, "observations": observations}
                if current:
                    for field in ("allianceRank", "sex", "level", "power", "tag"):
                        if not merged.get(field) and current.get(field):
                            merged[field] = current[field]
                self._rows[canonical_id] = merged
            elif current:
                current["observations"] = observations

    def rows(self) -> list[dict]:
        rows = [
            {**row, "name": self.registry.name_for(key, row.get("name", ""))}
            for key, row in self._rows.items()
        ]
        rows = [{key: value for key, value in row.items() if key != "_canonicalId"} for row in rows]
        if self.scan_type == "alliance_info":
            return rows[:1]
        if self.scan_type == "alliance_members":
            return sorted(rows, key=lambda row: identity(row.get("name", "")))[:self.limit]
        rows.sort(key=lambda row: (-int(row.get("value") or 0), identity(row.get("name", ""))))
        return [{**row, "rank": index + 1} for index, row in enumerate(rows[:self.limit])]


def _index(rows: list[dict]) -> dict[str, dict]:
    return {identity(str(row.get("name") or "")): row for row in rows if row.get("name")}


def build_game_data(scans: dict[str, list[dict]]) -> dict:
    registry = CanonicalNameRegistry()
    # Lock the strongest readings first, then resolve every lower-confidence
    # observation (CP, kills and watchtower) against those canonical names.
    observations = [(scan_type, row) for scan_type, rows in scans.items() for row in rows]
    for scan_type, row in sorted(observations, key=lambda item: -float(item[1].get("confidence") or 0)):
        scope = "alliance" if scan_type in {"alliance_info", "state_alliance_power", "state_alliance_kills"} else "player"
        registry.observe(str(row.get("name") or ""), float(row.get("confidence") or 0), str(row.get("tag") or ""), scope)
    scans = {
        scan_type: OcrAccumulator(scan_type, scans.get(scan_type, []), registry).rows()
        for scan_type in SCAN_TYPES
    }
    captured_at = datetime.now(timezone.utc).isoformat()
    alliance_identity = (scans.get("alliance_info") or [{}])[0]
    alliance_tag = str(alliance_identity.get("tag") or "")
    alliance_name = str(alliance_identity.get("name") or "")
    members = _index(scans.get("alliance_members", []))
    alliance_power = scans.get("alliance_power", [])
    alliance_kills = _index(scans.get("alliance_kills", []))
    roster_source = alliance_power or [
        {"name": row["name"], "value": 0, "rank": index + 1}
        for index, row in enumerate(members.values())
    ]
    players = []
    for index, row in enumerate(roster_source):
        key = identity(row["name"])
        member, kills = members.get(key, {}), alliance_kills.get(key, {})
        players.append({
            "name": row["name"],
            "power": int(row.get("value") or 0),
            "totalKills": int(kills.get("value") or 0),
            "rank": int(row.get("rank") or index + 1),
            "allianceRank": row.get("allianceRank") or "R1",
            "mainBuildingLevel": int(member.get("level") or 0),
            "watchtowerLevel": int(member.get("level") or 0),
            "sex": int(member.get("sex") or 0) or None,
            "country": "",
            "allianceTag": alliance_tag,
            "allianceName": alliance_name,
        })

    player_kills = _index(scans.get("state_player_kills", []))
    player_levels = _index(scans.get("state_player_level", []))
    state_players = []
    for index, row in enumerate(scans.get("state_player_power", [])):
        key = identity(row["name"])
        kills, level = player_kills.get(key, {}), player_levels.get(key, {})
        state_players.append({
            "uid": "",
            "name": row["name"],
            "rank": int(row.get("rank") or index + 1),
            "power": int(row.get("value") or 0),
            "totalKills": int(kills.get("value") or 0) or None,
            "sex": None,
            "level": int(level.get("value") or 0) or None,
            "watchtowerLevel": int(level.get("value") or 0) or None,
            "allianceName": "",
            "allianceTag": row.get("tag", ""),
            "country": "",
        })

    alliance_kill_rows = _index(scans.get("state_alliance_kills", []))
    state_alliances = []
    for index, row in enumerate(scans.get("state_alliance_power", [])):
        state_alliances.append({
            "uid": "",
            "name": row["name"],
            "tag": row.get("tag", ""),
            "rank": int(row.get("rank") or index + 1),
            "power": int(row.get("value") or 0),
            "leader": "",
            "currentMembers": 0,
            "maxMembers": 0,
            "country": "",
        })

    state_player_kills = []
    for index, row in enumerate(scans.get("state_player_kills", [])):
        state_player_kills.append({
            "uid": "",
            "name": row["name"],
            "rank": int(row.get("rank") or index + 1),
            "totalKills": int(row.get("value") or 0),
        })
    state_alliance_kills = []
    for index, row in enumerate(scans.get("state_alliance_kills", [])):
        state_alliance_kills.append({
            "uid": "",
            "name": row["name"],
            "tag": row.get("tag", ""),
            "rank": int(row.get("rank") or index + 1),
            "totalKills": int(row.get("value") or 0),
        })

    result = {
        "source": "dark-war-ocr",
        "capturedAt": captured_at,
        "players": players,
        "playerPositions": [],
        "playerProfileUpdates": [],
        "statePlayerKillRanking": state_player_kills,
        "stateAllianceKillRanking": state_alliance_kills,
        "captureSummary": {
            "allianceMembers": len(players),
            "statePlayers": len(state_players),
            "statePlayerKills": len(state_player_kills),
            "statePlayerWatchtowerLevels": len(scans.get("state_player_level", [])),
            "stateAlliances": len(state_alliances),
            "stateAllianceKills": len(state_alliance_kills),
            "capturedPackets": 0,
            "decodedRequests": 0,
            "decodedResponses": 0,
            "recognizedResponses": sorted(key for key, rows in scans.items() if rows),
            "requestedCommands": [],
            "missing": [
                name for name, present in (
                    ("allianceMembers", bool(players)),
                    ("statePlayers", bool(state_players)),
                    ("stateAlliances", bool(state_alliances)),
                ) if not present
            ],
        },
    }
    if state_players or state_alliances:
        result["stateSnapshot"] = {
            "id": captured_at,
            "capturedAt": captured_at,
            "playerRanking": state_players,
            "allianceRanking": state_alliances,
        }
    return result
