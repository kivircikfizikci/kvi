from __future__ import annotations

import argparse
import ctypes
import json
import os
from pathlib import Path
import queue
import threading
import time
import tkinter as tk
from tkinter import messagebox, simpledialog, ttk
import webbrowser

from PIL import Image, ImageTk
import win32con
import win32gui

import snapshot_io
from ocr_reader import CanonicalNameRegistry, OcrAccumulator, SCAN_TYPES, build_game_data, capture_darkwar_window, capture_darkwar_window_with_bounds, parse_image


DEFAULT_SITE = "https://kivircikfizikci.github.io/kvi/"

TABLE_COLUMNS = {
    "alliance_info": (("name", "Alliance name", 300), ("tag", "Tag", 110), ("confidence", "Confidence", 110), ("status", "Status", 150)),
    "alliance_members": (("name", "Name", 300), ("level", "Watchtower", 120), ("sex", "Sex", 90), ("confidence", "Confidence", 110), ("status", "Status", 150)),
    "alliance_power": (("name", "Name", 300), ("value", "CP", 160), ("role", "Role", 90), ("confidence", "Confidence", 110), ("status", "Status", 150)),
    "alliance_kills": (("name", "Name", 300), ("value", "Kills", 160), ("role", "Role", 90), ("confidence", "Confidence", 110), ("status", "Status", 150)),
    "state_alliance_power": (("name", "Alliance", 300), ("tag", "Tag", 100), ("value", "CP", 180), ("confidence", "Confidence", 110), ("status", "Status", 150)),
    "state_alliance_kills": (("name", "Alliance", 300), ("tag", "Tag", 100), ("value", "Kills", 180), ("confidence", "Confidence", 110), ("status", "Status", 150)),
    "state_player_power": (("name", "Name", 320), ("tag", "Tag", 100), ("value", "CP", 180), ("confidence", "Confidence", 110), ("status", "Status", 150)),
    "state_player_kills": (("name", "Name", 320), ("tag", "Tag", 100), ("value", "Kills", 180), ("confidence", "Confidence", 110), ("status", "Status", 150)),
    "state_player_level": (("name", "Name", 320), ("tag", "Tag", 100), ("value", "Watchtower", 140), ("confidence", "Confidence", 110), ("status", "Status", 150)),
}


class RegionSelector:
    def __init__(self, owner: tk.Misc, image: Image.Image, bounds: tuple[int, int, int, int], on_selected):
        self.owner, self.image, self.on_selected = owner, image, on_selected
        self.start: tuple[int, int] | None = None
        self.rectangle = None
        left, top, right, bottom = bounds
        self.display_width = max(1, right - left)
        self.display_height = max(1, bottom - top)
        self.scale_x = image.width / self.display_width
        self.scale_y = image.height / self.display_height
        self.window = tk.Toplevel(owner)
        self.window.overrideredirect(True)
        self.window.geometry(f"{self.display_width}x{self.display_height}+{left}+{top}")
        self.window.configure(bg="#000000")
        self.window.attributes("-topmost", True)
        display_size = (self.display_width, self.display_height)
        display = image if image.size == display_size else image.resize(display_size, Image.Resampling.LANCZOS)
        self.photo = ImageTk.PhotoImage(display)
        self.canvas = tk.Canvas(self.window, width=self.display_width, height=self.display_height, cursor="crosshair", highlightthickness=0)
        self.canvas.pack(fill="both", expand=True)
        self.canvas.create_image(0, 0, image=self.photo, anchor="nw")
        self.canvas.create_rectangle(0, 0, self.display_width, 82, fill="#080b10", outline="#ff9a5a", width=3, stipple="gray12")
        self.canvas.create_text(self.display_width // 2, 28, text="SELECT OCR AREA ON THE GAME", anchor="center", fill="#ff9a5a", font=("Segoe UI", 12, "bold"))
        self.canvas.create_text(self.display_width // 2, 56, text="Drag around the ranking rows  |  Esc/right-click cancels  |  Enter uses the full game window", anchor="center", fill="#f3f6fb", font=("Segoe UI", 9))
        self.canvas.bind("<ButtonPress-1>", self.press)
        self.canvas.bind("<B1-Motion>", self.drag)
        self.canvas.bind("<ButtonRelease-1>", self.release)
        self.canvas.bind("<Button-3>", lambda _event: self.cancel())
        self.window.bind("<Escape>", lambda _event: self.cancel())
        self.window.bind("<Return>", lambda _event: self.use_full())
        self.window.protocol("WM_DELETE_WINDOW", self.cancel)
        # Map the borderless window before making it modal; otherwise Windows
        # can leave it behind the game and the application appears frozen.
        self.window.update_idletasks()
        self.window.deiconify()
        self.window.lift()
        self.window.after_idle(self.activate)
        self.window.after(180, self.activate)
        self.window.after(500, self.activate)

    def activate(self):
        if not self.window.winfo_exists():
            return
        hwnd = self.window.winfo_id()
        win32gui.SetWindowPos(
            hwnd, win32con.HWND_TOPMOST, 0, 0, 0, 0,
            win32con.SWP_NOMOVE | win32con.SWP_NOSIZE | win32con.SWP_SHOWWINDOW,
        )
        self.window.lift()
        self.window.attributes("-topmost", True)
        try:
            win32gui.SetForegroundWindow(hwnd)
        except Exception:
            pass
        try:
            self.window.focus_force()
            self.window.grab_set()
        except tk.TclError:
            pass

    def close(self):
        if not self.window.winfo_exists():
            return
        try:
            self.window.grab_release()
        except tk.TclError:
            pass
        self.window.destroy()
        if self.owner.winfo_exists():
            self.owner.deiconify()
            self.owner.lift()
            self.owner.focus_force()

    def point(self, event) -> tuple[int, int]:
        return max(0, min(self.display_width, event.x)), max(0, min(self.display_height, event.y))

    def press(self, event):
        self.start = self.point(event)
        if self.rectangle is not None:
            self.canvas.delete(self.rectangle)
        self.rectangle = self.canvas.create_rectangle(*self.start, *self.start, outline="#ff9a5a", width=3, fill="#f27932", stipple="gray25")

    def drag(self, event):
        if self.start is not None and self.rectangle is not None:
            self.canvas.coords(self.rectangle, *self.start, *self.point(event))

    def release(self, event):
        if self.start is None:
            return
        end = self.point(event)
        left, right = sorted((self.start[0], end[0]))
        top, bottom = sorted((self.start[1], end[1]))
        if right - left < 40 or bottom - top < 40:
            messagebox.showwarning("Select scan area", "Draw a larger rectangle around the ranking list.", parent=self.window)
            return
        region = (
            round(left * self.scale_x), round(top * self.scale_y),
            round(right * self.scale_x), round(bottom * self.scale_y),
        )
        self.on_selected(region, self.image.size)
        self.close()

    def use_full(self):
        self.on_selected((0, 0, self.image.width, self.image.height), self.image.size)
        self.close()

    def cancel(self):
        self.close()


class ScanDialog:
    def __init__(self, owner: "SyncWindow", scan_type: str, seed: list[dict], registry: CanonicalNameRegistry):
        self.owner, self.scan_type = owner, scan_type
        self.registry = registry
        self.accumulator = OcrAccumulator(scan_type, seed, registry)
        self.events: queue.Queue[tuple[str, object]] = queue.Queue()
        self.frame_queue: queue.Queue[Image.Image] = queue.Queue(maxsize=1)
        self.stop_event, self.scanning, self.frames = threading.Event(), True, 0
        self.captures = 0
        self.region: tuple[int, int, int, int] | None = None
        self.pause_event = threading.Event()
        self.pause_event.set()
        self.last_signature: bytes | None = None
        self.selector = None
        self.window = tk.Toplevel(owner.root)
        self.window.title(f"KVI OCR · {SCAN_TYPES[scan_type][0]}")
        self.window.geometry("880x650")
        self.window.minsize(760, 560)
        self.window.configure(bg="#090c12")
        self.window.protocol("WM_DELETE_WINDOW", self.discard)
        self.window.transient(owner.root)
        self.build_ui()
        self.window.after(120, self.poll)
        threading.Thread(target=self.capture_loop, daemon=True).start()
        threading.Thread(target=self.ocr_loop, daemon=True).start()
        self.window.after(300, self.use_full_game_window)

    def build_ui(self):
        header = tk.Frame(self.window, bg="#10151e")
        header.pack(fill="x")
        tk.Label(header, text="LIVE OCR SCAN", bg="#10151e", fg="#ff9a5a", font=("Segoe UI", 9, "bold")).pack(anchor="w", padx=20, pady=(14, 2))
        tk.Label(header, text=SCAN_TYPES[self.scan_type][0], bg="#10151e", fg="#f3f6fb", font=("Segoe UI", 18, "bold")).pack(anchor="w", padx=20)
        tk.Label(header, text=f"Open {SCAN_TYPES[self.scan_type][1]} in Dark War. The full game window is captured automatically; scroll slowly. Maximum {self.accumulator.limit} rows.", bg="#10151e", fg="#9eabc0", font=("Segoe UI", 10)).pack(anchor="w", padx=20, pady=(3, 15))
        status_row = tk.Frame(self.window, bg="#090c12")
        status_row.pack(fill="x", padx=20, pady=(14, 8))
        self.status_dot = tk.Label(status_row, text="●", bg="#090c12", fg="#62a5ff", font=("Segoe UI", 13))
        self.status_dot.pack(side="left")
        self.status = tk.Label(status_row, text="Starting OCR engine…", bg="#090c12", fg="#e8edf5", font=("Segoe UI", 10, "bold"))
        self.status.pack(side="left", padx=8)
        self.counter = tk.Label(status_row, text="0 rows", bg="#090c12", fg="#8b96a8", font=("Segoe UI", 10))
        self.counter.pack(side="right")
        region_row = tk.Frame(self.window, bg="#090c12")
        region_row.pack(fill="x", padx=20, pady=(0, 10))
        self.region_status = tk.Label(region_row, text="Waiting for the Dark War window", bg="#090c12", fg="#f6bd60", font=("Segoe UI", 9))
        self.region_status.pack(side="left")
        ttk.Button(region_row, text="Refresh full game window", style="Secondary.TButton", command=self.use_full_game_window).pack(side="right")
        self.column_specs = TABLE_COLUMNS[self.scan_type]
        columns = tuple(column for column, _heading, _width in self.column_specs)
        frame = tk.Frame(self.window, bg="#10151e", highlightbackground="#2a3545", highlightthickness=1)
        frame.pack(fill="both", expand=True, padx=20, pady=(0, 14))
        self.table = ttk.Treeview(frame, columns=columns, show="headings", selectmode="browse")
        for column, heading, width in self.column_specs:
            self.table.heading(column, text=heading)
            self.table.column(column, width=width, anchor="w" if column in {"name", "status"} else "center")
        self.table.tag_configure("confirmed", background="#17392c", foreground="#e7fff2")
        self.table.tag_configure("review", background="#3b2d1c", foreground="#fff0d2")
        self.table.tag_configure("low", background="#3a2025", foreground="#ffe6e8")
        scrollbar = ttk.Scrollbar(frame, orient="vertical", command=self.table.yview)
        self.table.configure(yscrollcommand=scrollbar.set)
        self.table.pack(side="left", fill="both", expand=True)
        scrollbar.pack(side="right", fill="y")
        actions = tk.Frame(self.window, bg="#090c12")
        actions.pack(fill="x", padx=20, pady=(0, 18))
        self.stop_button = ttk.Button(actions, text="Stop & review", style="Primary.TButton", command=self.stop_scan)
        self.stop_button.pack(side="left")
        self.edit_button = ttk.Button(actions, text="Edit selected", style="Secondary.TButton", command=self.edit_selected, state="disabled")
        self.edit_button.pack(side="left", padx=(10, 0))
        self.delete_button = ttk.Button(actions, text="Remove selected", style="Secondary.TButton", command=self.delete_selected, state="disabled")
        self.delete_button.pack(side="left", padx=(10, 0))
        self.approve_button = ttk.Button(actions, text="Approve & keep", style="Primary.TButton", command=self.approve, state="disabled")
        self.approve_button.pack(side="right")
        ttk.Button(actions, text="Discard", style="Secondary.TButton", command=self.discard).pack(side="right", padx=(0, 10))

    def capture_loop(self):
        while not self.stop_event.is_set():
            started = time.perf_counter()
            if self.pause_event.is_set() or self.region is None:
                if self.stop_event.wait(0.05):
                    break
                continue
            try:
                image = capture_darkwar_window(self.region)
                self.captures += 1
                signature = image.resize((24, 24), Image.Resampling.BILINEAR).convert("L").tobytes()
                if self.last_signature is not None:
                    difference = sum(abs(left - right) for left, right in zip(signature, self.last_signature)) / len(signature)
                    if difference < 2.0:
                        self.stop_event.wait(max(0.0, 0.20 - (time.perf_counter() - started)))
                        continue
                self.last_signature = signature
                if self.frame_queue.full():
                    try:
                        self.frame_queue.get_nowait()
                    except queue.Empty:
                        pass
                self.frame_queue.put_nowait(image)
            except Exception as error:
                self.events.put(("error", str(error)))
            self.stop_event.wait(max(0.0, 0.20 - (time.perf_counter() - started)))

    def ocr_loop(self):
        while not self.stop_event.is_set():
            try:
                image = self.frame_queue.get(timeout=0.20)
            except queue.Empty:
                continue
            try:
                rows = parse_image(image, self.scan_type)
                if any(float(row.get("confidence") or 0) < OcrAccumulator.MIN_CONFIDENCE for row in rows):
                    # Allow the unchanged visible frame to be sampled again;
                    # weak readings are never admitted into the table.
                    self.last_signature = None
                self.accumulator.add(rows)
                self.frames += 1
                current_rows = self.accumulator.rows()
                self.events.put(("rows", current_rows))
                if len(current_rows) >= self.accumulator.limit:
                    self.stop_event.set()
                    break
            except Exception as error:
                self.events.put(("error", str(error)))
        self.events.put(("stopped", self.accumulator.rows()))

    def select_region(self):
        if self.stop_event.is_set():
            return
        if self.region is None:
            self.pause_event.set()
        self.status.configure(text="Select the ranking list area")
        self.status_dot.configure(fg="#f6bd60")
        try:
            image, bounds = capture_darkwar_window_with_bounds()
        except Exception as error:
            self.status.configure(text=str(error))
            self.status_dot.configure(fg="#ff6b73")
            return
        if self.selector is not None and self.selector.window.winfo_exists():
            self.selector.close()
        self.selector = RegionSelector(self.window, image, bounds, self.set_region)

    def use_full_game_window(self):
        if self.stop_event.is_set():
            return
        self.pause_event.set()
        self.status.configure(text="Finding the full Dark War window…")
        self.status_dot.configure(fg="#f6bd60")
        try:
            image, _bounds = capture_darkwar_window_with_bounds()
        except Exception as error:
            self.status.configure(text=str(error))
            self.status_dot.configure(fg="#ff6b73")
            return
        self.set_region((0, 0, image.width, image.height), image.size)

    def set_region(self, region: tuple[int, int, int, int], image_size: tuple[int, int]):
        self.region = region
        self.last_signature = None
        while not self.frame_queue.empty():
            try:
                self.frame_queue.get_nowait()
            except queue.Empty:
                break
        left, top, right, bottom = region
        self.region_status.configure(
            text=f"Scan area: {right - left} × {bottom - top} at {left},{top} · game {image_size[0]} × {image_size[1]}",
            fg="#61d095",
        )
        self.status.configure(text="Scanning selected area…")
        self.status_dot.configure(fg="#62a5ff")
        self.pause_event.clear()

    def poll(self):
        try:
            while True:
                kind, value = self.events.get_nowait()
                if kind == "rows":
                    rows = value if isinstance(value, list) else []
                    self.refresh_table(rows)
                    self.status.configure(text=f"Capturing at 5 FPS · {self.frames} changed frames recognized · {self.captures} captures")
                    self.status_dot.configure(fg="#62a5ff")
                elif kind == "error":
                    self.status.configure(text=str(value))
                    self.status_dot.configure(fg="#ff6b73")
                elif kind == "stopped":
                    rows = value if isinstance(value, list) else []
                    self.refresh_table(rows)
                    self.status.configure(text="Review the rows, then approve or discard this scan")
                    self.status_dot.configure(fg="#f6bd60")
                    self.approve_button.configure(state="normal" if rows else "disabled")
                    self.edit_button.configure(state="normal" if rows else "disabled")
                    self.delete_button.configure(state="normal" if rows else "disabled")
                    self.stop_button.configure(state="disabled")
        except queue.Empty:
            pass
        if self.window.winfo_exists():
            self.window.after(120, self.poll)

    def refresh_table(self, rows: list[dict]):
        children = self.table.get_children()
        if children:
            self.table.delete(*children)
        for row in rows:
            confidence = float(row.get("confidence") or 0)
            observations = int(row.get("observations") or 1)
            status = (
                "Confirmed"
                if confidence >= CanonicalNameRegistry.LOCK_THRESHOLD
                else f"Verified ×{observations}"
                if observations >= 2
                else "Verify again"
            )
            display = {
                **row,
                "value": f"{int(row.get('value') or 0):,}" if row.get("value") not in (None, "") else "",
                "role": row.get("allianceRank", ""),
                "sex": {1: "Male", 2: "Female"}.get(int(row.get("sex") or 0), "—"),
                "confidence": f"{confidence * 100:.1f}%",
                "status": status,
            }
            tag = "confirmed" if confidence >= CanonicalNameRegistry.LOCK_THRESHOLD else "review" if confidence >= 0.95 else "low"
            self.table.insert("", "end", values=tuple(display.get(column, "") for column, _heading, _width in self.column_specs), tags=(tag,))
        self.counter.configure(text=f"{len(rows)} / {self.accumulator.limit} rows")

    def stop_scan(self):
        if self.scanning:
            self.scanning = False
            self.stop_event.set()
            self.stop_button.configure(state="disabled")
            self.status.configure(text="Finishing the current frame…")

    def selected_index(self) -> int | None:
        selected = self.table.selection()
        return self.table.index(selected[0]) if selected else None

    def replace_rows(self, rows: list[dict]):
        self.accumulator = OcrAccumulator(self.scan_type, rows, self.registry)
        self.refresh_table(self.accumulator.rows())

    def edit_selected(self):
        index, rows = self.selected_index(), self.accumulator.rows()
        if index is None or index >= len(rows):
            messagebox.showinfo("Review OCR", "Select a row first.", parent=self.window)
            return
        row = dict(rows[index])
        old_name = str(row.get("name") or "")
        name = simpledialog.askstring("Edit OCR row", "Name", initialvalue=row.get("name", ""), parent=self.window)
        if not name:
            return
        scope = "alliance" if self.scan_type in {"alliance_info", "state_alliance_power", "state_alliance_kills"} else "player"
        row["name"] = self.registry.correct(old_name, name.strip(), str(row.get("tag") or ""), scope)
        row["confidence"] = 1.0
        field = "level" if self.scan_type == "alliance_members" else "value"
        value_label = "Watchtower level" if self.scan_type in {"alliance_members", "state_player_level"} else "CP / kills"
        value = simpledialog.askinteger("Edit OCR row", value_label, initialvalue=int(row.get(field) or 0), minvalue=0, parent=self.window)
        if value is None:
            return
        row[field] = value
        rows[index] = row
        self.replace_rows(rows)

    def delete_selected(self):
        index, rows = self.selected_index(), self.accumulator.rows()
        if index is None or index >= len(rows):
            messagebox.showinfo("Review OCR", "Select a row first.", parent=self.window)
            return
        rows.pop(index)
        self.replace_rows(rows)

    def approve(self):
        rows = self.accumulator.rows()
        if rows:
            self.stop_event.set()
            self.owner.approve_scan(self.scan_type, rows)
            self.window.destroy()

    def discard(self):
        self.stop_event.set()
        if self.selector is not None and self.selector.window.winfo_exists():
            self.selector.close()
        self.window.destroy()


class SyncWindow:
    def __init__(self, site_url: str):
        self.site_url = site_url
        self.registry_path = Path(os.getenv("LOCALAPPDATA", str(Path.home()))) / "KVI-DarkWar-OCR" / "canonical-names.json"
        self.session_path = self.registry_path.with_name("pending-session.json")
        self.name_registry = CanonicalNameRegistry(self.load_locked_names())
        self.scans = self.load_pending_session()
        self.persist_lock = threading.Lock()
        self.root = tk.Tk()
        self.root.title("KVI Dark War OCR Sync")
        self.root.geometry("1040x780")
        self.root.minsize(900, 680)
        self.root.configure(bg="#090c12")
        self.configure_styles()
        self.build_ui()
        self.restore_session_ui()

    def configure_styles(self):
        style = ttk.Style(self.root)
        style.theme_use("clam")
        style.configure("Primary.TButton", background="#f27932", foreground="#17100b", borderwidth=0, padding=(16, 10), font=("Segoe UI", 10, "bold"))
        style.map("Primary.TButton", background=[("active", "#ff9555")])
        style.configure("Secondary.TButton", background="#18202c", foreground="#e8edf5", borderwidth=1, padding=(14, 9), font=("Segoe UI", 10))
        style.map("Secondary.TButton", background=[("active", "#253143")])
        style.configure("Treeview", background="#10151e", fieldbackground="#10151e", foreground="#dbe3ef", rowheight=27, borderwidth=0)
        style.configure("Treeview.Heading", background="#18202c", foreground="#ffb27d", font=("Segoe UI", 9, "bold"))

    def build_ui(self):
        header = tk.Frame(self.root, bg="#10151e", height=82)
        header.pack(fill="x")
        header.pack_propagate(False)
        tk.Label(header, text="KVI", bg="#2a170f", fg="#ff9a5a", font=("Segoe UI", 14, "bold"), width=5, height=2).pack(side="left", padx=(22, 14), pady=16)
        titles = tk.Frame(header, bg="#10151e")
        titles.pack(side="left", pady=16)
        tk.Label(titles, text="DARK WAR OCR SYNC", bg="#10151e", fg="#ff9a5a", font=("Segoe UI", 9, "bold")).pack(anchor="w")
        tk.Label(titles, text="Visible ranking reader", bg="#10151e", fg="#e8edf5", font=("Segoe UI", 16, "bold")).pack(anchor="w")
        tk.Label(header, text="Read-only · no game input", bg="#10151e", fg="#61d095", font=("Segoe UI", 9, "bold")).pack(side="right", padx=22)
        body = tk.Frame(self.root, bg="#090c12")
        body.pack(fill="both", expand=True, padx=24, pady=20)
        intro = tk.Frame(body, bg="#10151e", highlightbackground="#2a3545", highlightthickness=1)
        intro.pack(fill="x")
        tk.Label(intro, text="Build one reviewed Game Data JSON", bg="#10151e", fg="#f3f6fb", font=("Segoe UI", 13, "bold")).pack(anchor="w", padx=18, pady=(14, 2))
        tk.Label(intro, text="Start a category, scroll its Dark War list slowly, stop, review the OCR rows and approve. Approved categories stay in this session until you save JSON.", bg="#10151e", fg="#9eabc0", font=("Segoe UI", 9), wraplength=900, justify="left").pack(anchor="w", padx=18, pady=(0, 14))
        content = tk.Frame(body, bg="#090c12")
        content.pack(fill="both", expand=True, pady=(16, 12))
        left = tk.Frame(content, bg="#090c12")
        left.pack(side="left", fill="both", expand=True)
        canvas = tk.Canvas(left, bg="#090c12", highlightthickness=0)
        scrollbar = ttk.Scrollbar(left, orient="vertical", command=canvas.yview)
        canvas.configure(yscrollcommand=scrollbar.set)
        canvas.pack(side="left", fill="both", expand=True)
        scrollbar.pack(side="right", fill="y")
        grid = tk.Frame(canvas, bg="#090c12")
        grid_window = canvas.create_window((0, 0), window=grid, anchor="nw")
        grid.bind("<Configure>", lambda _event: canvas.configure(scrollregion=canvas.bbox("all")))
        canvas.bind("<Configure>", lambda event: canvas.itemconfigure(grid_window, width=event.width))
        canvas.bind("<MouseWheel>", lambda event: canvas.yview_scroll(int(-event.delta / 120), "units"))
        self.status_labels = {}
        self.scan_buttons = {}
        groups = [
            ("ALLIANCE", ["alliance_info", "alliance_members", "alliance_power", "alliance_kills"]),
            ("STATE · RUN TOP TO BOTTOM", ["state_alliance_power", "state_alliance_kills", "state_player_power", "state_player_kills", "state_player_level"]),
        ]
        row_index = 0
        for group, keys in groups:
            tk.Label(grid, text=group, bg="#090c12", fg="#ff9a5a", font=("Segoe UI", 9, "bold")).grid(row=row_index, column=0, sticky="w", pady=(4 if row_index else 0, 7))
            row_index += 1
            for key in keys:
                card = tk.Frame(grid, bg="#10151e", highlightbackground="#2a3545", highlightthickness=1)
                card.grid(row=row_index, column=0, sticky="ew", pady=4)
                card.columnconfigure(0, weight=1)
                text = tk.Frame(card, bg="#10151e")
                text.grid(row=0, column=0, sticky="ew", padx=14, pady=10)
                tk.Label(text, text=SCAN_TYPES[key][0], bg="#10151e", fg="#e8edf5", font=("Segoe UI", 10, "bold")).pack(anchor="w")
                status = tk.Label(text, text=f"Not scanned · open {SCAN_TYPES[key][1]} · max {OcrAccumulator(key).limit}", bg="#10151e", fg="#7f8a9d", font=("Segoe UI", 9))
                status.pack(anchor="w")
                self.status_labels[key] = status
                button = ttk.Button(card, text="Scan", style="Secondary.TButton", command=lambda selected=key: self.open_scan(selected))
                button.grid(row=0, column=1, padx=12, pady=9)
                self.scan_buttons[key] = button
                row_index += 1
        grid.columnconfigure(0, weight=1)
        summary = tk.Frame(content, bg="#10151e", width=300, highlightbackground="#2a3545", highlightthickness=1)
        summary.pack(side="right", fill="y", padx=(18, 0))
        summary.pack_propagate(False)
        tk.Label(summary, text="SESSION", bg="#10151e", fg="#ff9a5a", font=("Segoe UI", 9, "bold")).pack(anchor="w", padx=17, pady=(16, 8))
        self.summary = tk.Label(summary, text="No approved rows yet", bg="#10151e", fg="#c8d1de", font=("Segoe UI", 10), justify="left", anchor="nw", wraplength=260)
        self.summary.pack(fill="both", expand=True, padx=17)
        self.save_button = ttk.Button(summary, text="Save Game Data JSON", style="Primary.TButton", command=self.save_json, state="disabled")
        self.save_button.pack(fill="x", padx=16, pady=(8, 10))
        ttk.Button(summary, text="Reset session", style="Secondary.TButton", command=self.reset_session).pack(fill="x", padx=16, pady=(0, 16))
        footer = tk.Frame(body, bg="#090c12")
        footer.pack(fill="x")
        self.last_saved = tk.Label(footer, text="", bg="#090c12", fg="#8b96a8", font=("Segoe UI", 9), anchor="w")
        self.last_saved.pack(side="left", fill="x", expand=True)
        ttk.Button(footer, text="Open saved files", style="Secondary.TButton", command=self.open_saved_folder).pack(side="right")
        ttk.Button(footer, text="Open KVI Planner", style="Secondary.TButton", command=lambda: webbrowser.open(self.site_url)).pack(side="right", padx=(0, 9))

    def open_scan(self, scan_type: str):
        ScanDialog(self, scan_type, self.scans.get(scan_type, []), self.name_registry)

    def approve_scan(self, scan_type: str, rows: list[dict]):
        self.scans[scan_type] = OcrAccumulator(scan_type, rows, self.name_registry).rows()
        self.persist_pending_session()
        self.status_labels[scan_type].configure(text=f"Approved · {len(self.scans[scan_type])} rows", fg="#61d095")
        self.scan_buttons[scan_type].configure(text="Verify again")
        self.refresh_summary()

    def load_locked_names(self) -> list[str]:
        try:
            payload = json.loads(self.registry_path.read_text(encoding="utf-8"))
            return [str(name) for name in payload.get("lockedNames", []) if str(name).strip()]
        except (OSError, ValueError, TypeError):
            return []

    def save_locked_names(self):
        self.registry_path.parent.mkdir(parents=True, exist_ok=True)
        self.registry_path.write_text(
            json.dumps({"lockedNames": self.name_registry.locked_names()}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    def load_pending_session(self) -> dict[str, list[dict]]:
        try:
            payload = json.loads(self.session_path.read_text(encoding="utf-8"))
            scans = payload.get("scans", {})
            return {
                key: OcrAccumulator(key, rows, self.name_registry).rows()
                for key, rows in scans.items()
                if key in SCAN_TYPES and isinstance(rows, list)
            }
        except (OSError, ValueError, TypeError):
            return {}

    def persist_pending_session(self):
        snapshot = {key: [dict(row) for row in rows] for key, rows in self.scans.items()}
        locked_names = self.name_registry.locked_names()

        def worker():
            with self.persist_lock:
                self.session_path.parent.mkdir(parents=True, exist_ok=True)
                session_temp = self.session_path.with_suffix(".tmp")
                names_temp = self.registry_path.with_suffix(".tmp")
                session_temp.write_text(
                    json.dumps({"scans": snapshot}, ensure_ascii=False, indent=2),
                    encoding="utf-8",
                )
                names_temp.write_text(
                    json.dumps({"lockedNames": locked_names}, ensure_ascii=False, indent=2),
                    encoding="utf-8",
                )
                session_temp.replace(self.session_path)
                names_temp.replace(self.registry_path)

        threading.Thread(target=worker, daemon=True).start()

    def restore_session_ui(self):
        for key, rows in self.scans.items():
            self.status_labels[key].configure(
                text=f"Recovered · {len(rows)} rows · verify or continue",
                fg="#f6bd60",
            )
            self.scan_buttons[key].configure(text="Verify again")
        self.refresh_summary()

    def refresh_summary(self):
        lines = [f"{SCAN_TYPES[key][0]}: {len(self.scans.get(key, []))}" for key in SCAN_TYPES if self.scans.get(key)]
        total = sum(len(rows) for rows in self.scans.values())
        self.summary.configure(text=("\n".join(lines) + f"\n\nTotal approved rows: {total}") if lines else "No approved rows yet")
        self.save_button.configure(state="normal" if total else "disabled")

    def save_json(self):
        self.save_button.configure(state="disabled", text="Saving…")
        self.last_saved.configure(text="Building Game Data in the background…")
        snapshot = {key: [dict(row) for row in rows] for key, rows in self.scans.items()}

        def worker():
            try:
                result = snapshot_io.save_game_snapshot(build_game_data(snapshot))
                self.root.after(0, lambda: self.finish_save(result, None))
            except Exception as error:
                self.root.after(0, lambda: self.finish_save(None, str(error)))

        threading.Thread(target=worker, daemon=True).start()

    def finish_save(self, result, error: str | None):
        self.save_button.configure(state="normal", text="Save Game Data JSON")
        if error:
            self.last_saved.configure(text="Save failed")
            messagebox.showerror("KVI OCR Sync", error, parent=self.root)
            return
        json_path, csv_path = result
        try:
            self.session_path.unlink(missing_ok=True)
        except OSError:
            pass
        self.scans.clear()
        for key, label in self.status_labels.items():
            label.configure(text=f"Not scanned · open {SCAN_TYPES[key][1]} · max {OcrAccumulator(key).limit}", fg="#7f8a9d")
            self.scan_buttons[key].configure(text="Scan")
        self.refresh_summary()
        self.last_saved.configure(text=f"Saved: {json_path.name}")
        messagebox.showinfo("Game Data saved", f"Upload this file on the Alliance page:\n\n{json_path}\n\nAlliance CSV was also saved:\n{csv_path}", parent=self.root)

    def reset_session(self):
        if self.scans and not messagebox.askyesno("Reset OCR session", "Discard every approved OCR category?", parent=self.root):
            return
        self.scans.clear()
        try:
            self.session_path.unlink(missing_ok=True)
        except OSError:
            pass
        for key, label in self.status_labels.items():
            label.configure(text=f"Not scanned · open {SCAN_TYPES[key][1]} · max {OcrAccumulator(key).limit}", fg="#7f8a9d")
            self.scan_buttons[key].configure(text="Scan")
        self.refresh_summary()

    def open_saved_folder(self):
        folder = snapshot_io.desktop_directory() / "KVI Dark War Sync"
        folder.mkdir(parents=True, exist_ok=True)
        os.startfile(folder)

    def run(self):
        self.root.mainloop()


def main():
    parser = argparse.ArgumentParser(description="Read visible Dark War rankings with OCR.")
    parser.add_argument("--site-url", default=DEFAULT_SITE)
    parser.add_argument("--ocr-image", nargs=2, metavar=("SCAN_TYPE", "IMAGE"), help="Parse one screenshot and print rows as JSON.")
    args = parser.parse_args()
    if args.ocr_image:
        from PIL import Image
        scan_type, path = args.ocr_image
        print(json.dumps(parse_image(Image.open(Path(path)), scan_type), ensure_ascii=False, indent=2))
        return
    mutex = ctypes.windll.kernel32.CreateMutexW(None, False, "Local\\KVI_DarkWar_OCR_Sync_GUI")
    if not mutex:
        return
    if ctypes.windll.kernel32.GetLastError() == 183:
        ctypes.windll.kernel32.CloseHandle(mutex)
        ctypes.windll.user32.MessageBoxW(None, "KVI Dark War OCR Sync is already open.", "KVI OCR Sync", 0x40)
        return
    try:
        SyncWindow(args.site_url).run()
    finally:
        ctypes.windll.kernel32.CloseHandle(mutex)


if __name__ == "__main__":
    main()
