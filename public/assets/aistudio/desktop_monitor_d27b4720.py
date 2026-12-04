
"""
Lightweight Desktop Window and Periodic Screen Capture Engine.
Saves periodic background screenshots under:
    screen_captures/student/{session_id}/periodic/
"""

import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

import mss
import mss.tools

try:
    import win32gui
except ImportError:
    win32gui = None

from config import (
    DESKTOP_CHECK_INTERVAL_SECONDS,
    DESKTOP_MONITORING_ENABLED,
    PERIODIC_SCREEN_CAPTURE_ENABLED,
    PERIODIC_SCREEN_CAPTURE_INTERVAL_SECONDS,
    EVIDENCE_DIR,
    MONITOR_NUMBER,
)


class DesktopMonitor:
    def __init__(self, session_id: str = "111"):
        self.session_id = str(session_id).strip() or "111"
        self.running = False

        self._lock = threading.Lock()
        self.current_window = "(Initializing)"
        self.pending_events: List[str] = []

        self.last_capture_time_str = "None"
        self.total_captures_count = 0
        self.last_capture_path = ""

        self._monitor_thread: Optional[threading.Thread] = None
        self._capture_thread: Optional[threading.Thread] = None
        self._stop_event = threading.Event()

    def start(self):
        if self.running:
            return
        self.running = True
        self._stop_event.clear()

        if DESKTOP_MONITORING_ENABLED:
            self._monitor_thread = threading.Thread(
                target=self._window_poll_loop,
                name="DesktopWindowMonitor",
                daemon=True,
            )
            self._monitor_thread.start()

        if PERIODIC_SCREEN_CAPTURE_ENABLED:
            self._capture_thread = threading.Thread(
                target=self._periodic_capture_loop,
                name="PeriodicScreenCapture",
                daemon=True,
            )
            self._capture_thread.start()

        print(f"[DESKTOP MONITOR] Active Window & Periodic Capture (every {PERIODIC_SCREEN_CAPTURE_INTERVAL_SECONDS:.0f}s) started.")

    def _window_poll_loop(self):
        while not self._stop_event.is_set():
            try:
                if win32gui is not None:
                    hwnd = win32gui.GetForegroundWindow()
                    raw_title = win32gui.GetWindowText(hwnd).strip()
                    title = raw_title if raw_title else "(No Window Title)"

                    with self._lock:
                        if title != self.current_window and self.current_window != "(Initializing)":
                            event_msg = f"Window Focus Changed: {title[:50]}"
                            self.pending_events.append(event_msg)
                            ts = datetime.now().strftime("%H:%M:%S")
                            print(f"[DESKTOP] {ts} Window Changed -> {title}")
                        self.current_window = title
                else:
                    with self._lock:
                        self.current_window = "(win32gui unavailable)"

            except Exception as poll_err:
                with self._lock:
                    self.current_window = f"Error: {poll_err}"

            time.sleep(DESKTOP_CHECK_INTERVAL_SECONDS)

    def _periodic_capture_loop(self):
        # Target: screen_captures/student/<ID>/periodic/
        target_dir = EVIDENCE_DIR / self.session_id / "periodic"
        target_dir.mkdir(parents=True, exist_ok=True)

        while not self._stop_event.is_set():
            if self._stop_event.wait(timeout=PERIODIC_SCREEN_CAPTURE_INTERVAL_SECONDS):
                break

            try:
                with mss.mss() as sct:
                    valid_idx = MONITOR_NUMBER if 0 <= MONITOR_NUMBER < len(sct.monitors) else 1
                    monitor = sct.monitors[valid_idx]
                    screenshot = sct.grab(monitor)

                    now = datetime.now()
                    time_stamp = now.strftime("%Y%m%d_%H%M%S")
                    out_filename = f"{self.session_id}_periodic_{time_stamp}.png"
                    out_path = target_dir / out_filename

                    mss.tools.to_png(screenshot.rgb, screenshot.size, output=str(out_path))

                    with self._lock:
                        self.last_capture_time_str = now.strftime("%H:%M:%S")
                        self.total_captures_count += 1
                        self.last_capture_path = str(out_path)

                    print(f"[SCREEN CAPTURE] {self.last_capture_time_str} Periodic screenshot #{self.total_captures_count} saved -> {out_filename}")

            except Exception as cap_err:
                print(f"[SCREEN CAPTURE ERROR] Periodic capture failed: {cap_err}")

    def get_events(self) -> List[str]:
        with self._lock:
            events = list(self.pending_events)
            self.pending_events.clear()
            return events

    def get_current_window(self) -> str:
        with self._lock:
            return self.current_window

    def get_capture_status(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "last_capture_time": self.last_capture_time_str,
                "total_captures": self.total_captures_count,
                "last_path": self.last_capture_path,
            }

    def stop(self):
        if not self.running:
            return
        self.running = False
        self._stop_event.set()

        if self._monitor_thread and self._monitor_thread.is_alive():
            self._monitor_thread.join(timeout=1.0)
        if self._capture_thread and self._capture_thread.is_alive():
            self._capture_thread.join(timeout=1.0)

        print("[DESKTOP MONITOR] Monitoring and periodic capture stopped cleanly.")