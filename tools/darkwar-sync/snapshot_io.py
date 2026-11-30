from __future__ import annotations

import csv
from datetime import datetime
import json
import os
from pathlib import Path


def desktop_directory() -> Path:
    candidates: list[Path] = []
    if os.environ.get("OneDrive"):
        candidates.append(Path(os.environ["OneDrive"]) / "Desktop")
    candidates.append(Path.home() / "Desktop")
    return next((path for path in candidates if path.is_dir()), candidates[-1])


def save_game_snapshot(result: dict) -> tuple[Path, Path]:
    output = desktop_directory() / "KVI Dark War Sync"
    output.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    json_path = output / f"KVI-Game-Data-{stamp}.json"
    csv_path = output / f"KVI-Alliance-Members-{stamp}.csv"
    json_path.write_text(
        json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    fields = [
        "uid", "name", "allianceRank", "mainBuildingLevel", "power",
        "totalKills", "sex", "country", "allianceTag", "allianceName",
    ]
    with csv_path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(result["players"])
    return json_path, csv_path
