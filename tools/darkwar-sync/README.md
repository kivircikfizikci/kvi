# KVI Dark War OCR Sync

The Windows helper reads only the ranking rows currently visible in the Dark War window. It does not click, scroll, type into, inject code into or modify the game.

## OCR workflow

1. Open Dark War and the list you want to collect.
2. Run **KVI-DarkWar-Sync.exe** and click **Scan** beside the matching category.
3. A borderless selector appears directly over the Dark War window. Drag a rectangle around the ranking rows; include the name and CP/Kills/Level columns, but exclude unrelated game UI where possible. Press Escape or right-click to cancel.
4. Scroll the game list yourself. Pause briefly after each move so the current rows can be read.
5. Click **Stop & review**. Correct or remove any uncertain rows, then click **Approve & keep**.
6. Repeat for the other categories and click **Save Game Data JSON**.
7. Upload the resulting `KVI-Game-Data-*.json` from the Alliance page.

Approved rows stay in the current desktop session until the JSON is saved or **Reset session** is selected. Screenshots are processed in memory and are not saved.

## Supported screens

- Alliance Members: player name, displayed HQ level, approximate power and R1-R5 section.
- Alliance Ranking / CP: exact alliance member power.
- Alliance Ranking / Kills: exact alliance member kills.
- Personal CP: State player power ranking.
- Personal Kills: State player kill ranking.
- Watchtower Level: State player level ranking.
- Alliance CP: State alliance power ranking.
- Alliance Kills: State alliance kill ranking.

The review table is intentional: decorated names and unusual alphabets can occasionally need correction. Ranking order is rebuilt from the captured CP or kill values. Repeated and overlapping frames update the existing player/alliance instead of appending duplicate rows. Alliance categories stop at 100 rows; State categories stop at 150 rows.

## Files

The approved result is written to `Desktop\KVI Dark War Sync`:

- `KVI-Game-Data-*.json` for website upload.
- `KVI-Alliance-Members-*.csv` as a human-readable roster copy.

The packaged EXE includes its OCR model. No Tesseract or Wireshark installation is required.
