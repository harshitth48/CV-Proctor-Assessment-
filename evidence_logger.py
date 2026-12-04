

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
try:
    import mss
    import mss.tools
except ImportError:
    mss = None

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
            sys.stderr.write(f"[TELEMETRY ERROR] Flush failed: {err}\n")
            sys.stderr.flush()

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
        self.active_events: Dict[Tuple[str, str], EventState] = {}
        self.last_screen_saved_path: str = ""
        self.last_cv_saved_path: str = ""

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
        session_name: str,
        min_frame_duration: float = 0.0,
        log_non_screenshot_events: bool = False,
        screen_frame: Optional[Any] = None,
    ) -> Dict[str, float]:
        session_label = safe_filename(session_name)
        active_set = set(current_events)
        self.last_screen_saved_path = ""
        self.last_cv_saved_path = ""

        # 1. Reset inactive events for this session
        for key in list(self.active_events.keys()):
            if key[0] == session_label and key[1] not in active_set:
                del self.active_events[key]

        event_durations = {}

        # 2. Evaluate active events
        for ev in active_set:
            key = (session_label, ev)
            if key not in self.active_events:
                self.active_events[key] = EventState(ev, current_time)

            state = self.active_events[key]
            dur = state.duration(current_time) + max(0.0, min_frame_duration)
            event_durations[ev] = dur

            policy = self.get_policy(ev)
            screenshot_eligible = policy.get("capture_screenshot", False)

            # Skip logging if neither screenshot-eligible nor explicitly logging CSV-only events
            if not screenshot_eligible and not log_non_screenshot_events:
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
                    student_id=student_id,
                    capture_images=bool(screenshot_eligible),
                    screen_frame=screen_frame,
                )
                state.last_capture_time = current_time
                state.first_capture_done = True

        return event_durations

    def save_periodic_screen_frame(
        self,
        screen_frame: Any,
        session_name: str,
        student_id: str = "student",
    ) -> str:
        """Saves a real sampled browser shared-screen frame under screen_captures/student/<sid>/periodic/."""
        if screen_frame is None:
            return ""
        session_label = safe_filename(session_name)
        target_dir = EVIDENCE_DIR / session_label / "periodic"
        target_dir.mkdir(parents=True, exist_ok=True)
        capture_dt = datetime.now()
        time_str = capture_dt.strftime(EVIDENCE_TIME_FORMAT)
        out_path = target_dir / f"{session_label}_{time_str}_screen.jpg"
        seq = 1
        while out_path.exists():
            out_path = target_dir / f"{session_label}_{time_str}_{seq:02d}_screen.jpg"
            seq += 1
        if cv2.imwrite(str(out_path), screen_frame, [int(cv2.IMWRITE_JPEG_QUALITY), 85]):
            return str(out_path.relative_to(BASE_DIR)).replace("\\", "/")
        return ""

    def _record_evidence(
        self,
        event_name: str,
        severity: str,
        event_duration: float,
        frame_info: Dict[str, Any],
        cv_frame: Optional[Any],
        session_label: str,
        student_id: str = "student",
        capture_images: bool = True,
        screen_frame: Optional[Any] = None,
    ):
        capture_dt = datetime.now()
        screen_saved_path = ""
        cv_saved_path = ""

        if capture_images:
            # Target Directory: screen_captures/student/<ID>/
            target_dir = EVIDENCE_DIR / session_label
            target_dir.mkdir(parents=True, exist_ok=True)

            camera_path, desktop_path, _camera_rel_name, _desktop_rel_name = generate_unique_evidence_paths(
                target_dir=target_dir,
                session_id=session_label,
                capture_time=capture_dt
            )

            # 1. Browser Shared-Screen Frame (preferred when browser getDisplayMedia stream is active)
            if screen_frame is not None:
                screen_jpg_path = desktop_path.with_suffix(".jpg")
                if cv2.imwrite(str(screen_jpg_path), screen_frame, [int(cv2.IMWRITE_JPEG_QUALITY), 85]):
                    screen_saved_path = str(screen_jpg_path.relative_to(BASE_DIR)).replace("\\", "/")
                else:
                    sys.stderr.write(f"[EVIDENCE ERROR] Failed writing browser screen frame {screen_jpg_path}\n")
                    sys.stderr.flush()
            elif mss is not None:
                # Standalone desktop fallback when running locally outside browser
                try:
                    with mss.mss() as sct:
                        idx = MONITOR_NUMBER if 0 <= MONITOR_NUMBER < len(sct.monitors) else 1
                        screenshot = sct.grab(sct.monitors[idx])
                        mss.tools.to_png(screenshot.rgb, screenshot.size, output=str(desktop_path))
                        screen_saved_path = str(desktop_path.relative_to(BASE_DIR)).replace("\\", "/")
                except Exception as sct_err:
                    sys.stderr.write(f"[EVIDENCE ERROR] Desktop capture failed: {sct_err}\n")
                    sys.stderr.flush()

            # 2. Webcam Frame with Red Annotation
            if cv_frame is not None:
                if cv2.imwrite(str(camera_path), cv_frame):
                    cv_saved_path = str(camera_path.relative_to(BASE_DIR)).replace("\\", "/")
                else:
                    sys.stderr.write(f"[EVIDENCE ERROR] Failed writing {camera_path}\n")
                    sys.stderr.flush()

        self.last_screen_saved_path = screen_saved_path
        self.last_cv_saved_path = cv_saved_path

        active_window_val = (
            frame_info.get("active_window_title")
            or frame_info.get("active_window")
            or get_active_window_title()
        )

        # 3. CSV Log Row
        row = {
            "capture_time": capture_dt.isoformat(timespec="milliseconds"),
            "student_id": str(student_id or "student").strip() or "student",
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
            "active_window_title": active_window_val,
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
                sys.stderr.write(f"[EVIDENCE SAVED] {event_name} -> {cv_saved_path or 'CSV-only'}\n")
                sys.stderr.flush()
            except Exception as csv_err:
                sys.stderr.write(f"[CSV WRITE ERROR] {csv_err}\n")
                sys.stderr.flush()


global_event_manager = EventManager()
global_telemetry_logger = TelemetryLogger()