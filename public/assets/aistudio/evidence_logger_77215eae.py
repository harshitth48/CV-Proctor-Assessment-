

"""
Centralized Event Handling, Evidence Capture, and Continuous Telemetry Logger.
Saves high-value assessment evidence strictly under:
    screen_captures/student/{session_id}/
"""

import csv
import json
import re
import subprocess
import sys
import threading
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import mss
import mss.tools

try:
    from config import BASE_DIR
except ImportError:
    BASE_DIR = Path(__file__).resolve().parent

from config import (
    EVIDENCE_DIR,
    EVENT_LOG_FILE,
    TELEMETRY_LOG_FILE,
    MONITOR_NUMBER,
    EVENT_POLICIES,
    DEFAULT_EVENT_POLICY,
    EVIDENCE_TIME_FORMAT,
    TELEMETRY_ENABLED,
    TELEMETRY_FLUSH_INTERVAL,
)

try:
    import win32gui
except ImportError:
    win32gui = None

_csv_lock = threading.Lock()
_telemetry_lock = threading.Lock()

CSV_FIELDS = [
    "capture_time", "student_id", "session_name", "event_name", "severity",
    "frame_id", "video_timestamp", "event_duration", "fps",
    "yolo_inference_ms", "pose_inference_ms", "face_inference_ms",
    "head_direction", "face_position", "upper_body", "posture",
    "eye_gaze", "voice_detected", "audio_level",
    "mouth_status", "mouth_opening_score", "gaze_position_score",
    "person_count", "active_window_title", "detected_objects",
    "screen_image", "cv_frame_image",
]


def safe_filename(value: Any) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", str(value)).strip("_")
    return cleaned[:100] or "candidate"


def get_active_window_title() -> str:
    if win32gui is None:
        return "(win32gui unavailable)"
    try:
        hwnd = win32gui.GetForegroundWindow()
        if hwnd:
            title = win32gui.GetWindowText(hwnd).strip()
            return title if title else "(No Window Title)"
        return "(No foreground window)"
    except Exception as exc:
        return f"Error: {exc}"


def generate_unique_evidence_paths(
    target_dir: Path,
    session_id: str,
    capture_time: datetime
) -> Tuple[Path, Path, str, str]:
    """
    Generates evidence filenames conforming to:
        {session_id}_{datetime}.jpg
        {session_id}_{datetime}_screen.png
    """
    time_str = capture_time.strftime(EVIDENCE_TIME_FORMAT)
    base_prefix = f"{session_id}_{time_str}"

    camera_path = target_dir / f"{base_prefix}.jpg"
    desktop_path = target_dir / f"{base_prefix}_screen.png"

    seq = 1
    while camera_path.exists() or desktop_path.exists():
        camera_path = target_dir / f"{base_prefix}_{seq:02d}.jpg"
        desktop_path = target_dir / f"{base_prefix}_{seq:02d}_screen.png"
        seq += 1

    return camera_path, desktop_path, camera_path.name, desktop_path.name


# ====================================================================
# CONTINUOUS TELEMETRY LOGGER (EVERY FRAME)
# ====================================================================
class TelemetryLogger:
    def __init__(self, log_path: Path = TELEMETRY_LOG_FILE):
        self.log_path = log_path
        self.buffer: List[Dict[str, Any]] = []
        self.flush_interval = TELEMETRY_FLUSH_INTERVAL
        self.log_path.parent.mkdir(parents=True, exist_ok=True)

    def log_frame(self, telemetry_record: Dict[str, Any]):
        if not TELEMETRY_ENABLED:
            return
        with _telemetry_lock:
            self.buffer.append(telemetry_record)
            if len(self.buffer) >= self.flush_interval:
                self.flush()

    def flush(self):
        if not self.buffer:
            return
        try:
            with open(self.log_path, "a", encoding="utf-8") as f:
                for entry in self.buffer:
                    f.write(json.dumps(entry, ensure_ascii=False, default=str) + "\n")
            self.buffer.clear()
        except Exception as err:
            print(f"[TELEMETRY ERROR] Flush failed: {err}")

    def close(self):
        with _telemetry_lock:
            self.flush()


# ====================================================================
# CENTRALIZED EVENT & EVIDENCE MANAGER
# ====================================================================
class EventState:
    def __init__(self, event_name: str, start_time: float):
        self.event_name = event_name
        self.start_time = start_time
        self.last_capture_time: float = 0.0
        self.first_capture_done: bool = False

    def duration(self, current_time: float) -> float:
        return max(0.0, current_time - self.start_time)


class EventManager:
    def __init__(self):
        self.active_events: Dict[str, EventState] = {}

    def get_policy(self, event_name: str) -> Dict[str, Any]:
        for key, policy in EVENT_POLICIES.items():
            if key in event_name or event_name.startswith(key):
                return policy
        return DEFAULT_EVENT_POLICY

    def process_events(
        self,
        current_events: List[str],
        current_time: float,
        frame_info: Dict[str, Any],
        cv_frame: Optional[Any],
        student_id: str,
        session_name: str
    ) -> Dict[str, float]:
        session_label = safe_filename(session_name)
        active_set = set(current_events)

        # 1. Reset inactive events
        for dead_name in list(self.active_events.keys()):
            if dead_name not in active_set:
                del self.active_events[dead_name]

        event_durations = {}

        # 2. Evaluate active events
        for ev in active_set:
            if ev not in self.active_events:
                self.active_events[ev] = EventState(ev, current_time)

            state = self.active_events[ev]
            dur = state.duration(current_time)
            event_durations[ev] = dur

            policy = self.get_policy(ev)
            screenshot_eligible = policy.get("capture_screenshot", False)

            # Skip capture entirely if policy marks event as non-eligible
            if not screenshot_eligible:
                continue

            min_dur = policy.get("min_duration", 0.0)
            cooldown = policy.get("cooldown", 5.0)
            allow_repeat = policy.get("allow_repeat", False)
            repeat_interval = policy.get("repeat_interval", 8.0)

            should_capture = False
            if dur >= min_dur:
                if not state.first_capture_done:
                    should_capture = True
                elif allow_repeat:
                    elapsed = current_time - state.last_capture_time
                    if elapsed >= repeat_interval and elapsed >= cooldown:
                        should_capture = True

            if should_capture:
                self._record_evidence(
                    event_name=ev,
                    severity=policy.get("severity", "CRITICAL"),
                    event_duration=dur,
                    frame_info=frame_info,
                    cv_frame=cv_frame,
                    session_label=session_label,
                )
                state.last_capture_time = current_time
                state.first_capture_done = True

        return event_durations

    def _record_evidence(
        self,
        event_name: str,
        severity: str,
        event_duration: float,
        frame_info: Dict[str, Any],
        cv_frame: Optional[Any],
        session_label: str
    ):
        # Target Directory: screen_captures/student/<ID>/
        target_dir = EVIDENCE_DIR / session_label
        target_dir.mkdir(parents=True, exist_ok=True)
        capture_dt = datetime.now()

        camera_path, desktop_path, camera_rel_name, desktop_rel_name = generate_unique_evidence_paths(
            target_dir=target_dir,
            session_id=session_label,
            capture_time=capture_dt
        )

        screen_saved_path = ""
        cv_saved_path = ""

        # 1. Desktop Screenshot
        try:
            with mss.mss() as sct:
                idx = MONITOR_NUMBER if 0 <= MONITOR_NUMBER < len(sct.monitors) else 1
                screenshot = sct.grab(sct.monitors[idx])
                mss.tools.to_png(screenshot.rgb, screenshot.size, output=str(desktop_path))
                screen_saved_path = str(desktop_path.relative_to(BASE_DIR))
        except Exception as sct_err:
            print(f"[EVIDENCE ERROR] Desktop capture failed: {sct_err}")

        # 2. Camera Frame with Red Annotation
        if cv_frame is not None:
            if cv2.imwrite(str(camera_path), cv_frame):
                cv_saved_path = str(camera_path.relative_to(BASE_DIR))
            else:
                print(f"[EVIDENCE ERROR] Failed writing {camera_path}")

        # 3. CSV Log Row
        row = {
            "capture_time": capture_dt.isoformat(timespec="milliseconds"),
            "student_id": "student",
            "session_name": session_label,
            "event_name": event_name,
            "severity": severity,
            "frame_id": frame_info.get("frame_id", ""),
            "video_timestamp": frame_info.get("video_timestamp", ""),
            "event_duration": f"{event_duration:.2f}",
            "fps": frame_info.get("fps", ""),
            "yolo_inference_ms": frame_info.get("yolo_inference_ms", ""),
            "pose_inference_ms": frame_info.get("pose_inference_ms", ""),
            "face_inference_ms": frame_info.get("face_inference_ms", ""),
            "head_direction": frame_info.get("head_direction", ""),
            "face_position": frame_info.get("face_position", ""),
            "upper_body": frame_info.get("upper_body", ""),
            "posture": frame_info.get("posture", ""),
            "eye_gaze": frame_info.get("eye_gaze", ""),
            "voice_detected": frame_info.get("voice_detected", False),
            "audio_level": frame_info.get("audio_level", 0.0),
            "mouth_status": frame_info.get("mouth_status", ""),
            "mouth_opening_score": frame_info.get("mouth_opening_score", 0.0),
            "gaze_position_score": frame_info.get("gaze_position_score", 0.0),
            "person_count": frame_info.get("person_count", 1),
            "active_window_title": get_active_window_title(),
            "detected_objects": json.dumps(frame_info.get("detected_objects", []), ensure_ascii=False),
            "screen_image": screen_saved_path,
            "cv_frame_image": cv_saved_path,
        }

        with _csv_lock:
            try:
                write_hdr = not EVENT_LOG_FILE.exists() or EVENT_LOG_FILE.stat().st_size == 0
                with EVENT_LOG_FILE.open("a", newline="", encoding="utf-8") as f:
                    writer = csv.DictWriter(f, fieldnames=CSV_FIELDS, extrasaction="ignore")
                    if write_hdr:
                        writer.writeheader()
                    writer.writerow(row)
                print(f"[EVIDENCE SAVED] {event_name} -> {camera_path.name}")
            except Exception as csv_err:
                print(f"[CSV WRITE ERROR] {csv_err}")


global_event_manager = EventManager()
global_telemetry_logger = TelemetryLogger()