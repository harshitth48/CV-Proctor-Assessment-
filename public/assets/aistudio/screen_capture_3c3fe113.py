
# """Save desktop screenshots and annotated CV frames in one student folder."""

# import csv
# import json
# import re
# from datetime import datetime
# from pathlib import Path

# import cv2
# import mss
# import mss.tools

# BASE_DIR = Path(__file__).resolve().parent
# EVIDENCE_DIR = BASE_DIR / "screen_captures"
# EVENT_LOG_FILE = BASE_DIR / "event_frame_info.csv"

# CSV_FIELDS = [
#     "capture_time", "student_id", "session_name", "event_name",
#     "frame_id", "video_timestamp", "event_duration", "fps",
#     "yolo_inference_ms", "pose_inference_ms", "face_inference_ms",
#     "head_direction", "face_position", "upper_body", "posture",
#     "shoulder_visibility", "eye_gaze", "elbow_movement",
#     "wrist_movement", "arm_movement", "audio_detected",
#     "detected_objects", "screen_image", "cv_frame_image",
# ]


# def safe_filename(value):
#     """Convert a value into a safe filename component."""
#     cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", str(value)).strip("_")
#     return cleaned[:100] or "student"


# def capture_screen_for_event(
#     event_name,
#     frame_info,
#     cv_frame=None,
#     monitor_number=1,
#     session_name="default_test",
#     student_id="student",
# ):
#     """Save both evidence images in one folder for the student."""
#     student_label = safe_filename(student_id)
#     student_dir = EVIDENCE_DIR / student_label
#     student_dir.mkdir(parents=True, exist_ok=True)

#     session_label = safe_filename(session_name)
#     capture_time = datetime.now()
#     time_label = capture_time.strftime("%Y%m%d_%H%M%S_%f")
#     base_name = f"{student_label}_{time_label}"

#     screen_image_path = ""
#     cv_frame_image_path = ""

#     try:
#         with mss.mss() as screen_capture:
#             if not 0 <= monitor_number < len(screen_capture.monitors):
#                 raise ValueError(f"Monitor {monitor_number} is unavailable.")

#             monitor = screen_capture.monitors[monitor_number]
#             screenshot = screen_capture.grab(monitor)
#             screen_image_path = str(student_dir / f"{base_name}.png")
#             mss.tools.to_png(
#                 screenshot.rgb,
#                 screenshot.size,
#                 output=screen_image_path,
#             )
#         print(f"Screen image saved: {screen_image_path}")
#     except Exception as error:
#         print(f"Screen capture failed: {error}")

#     if cv_frame is not None:
#         cv_frame_image_path = str(student_dir / f"{base_name}.jpg")
#         if cv2.imwrite(cv_frame_image_path, cv_frame):
#             print(f"CV frame saved: {cv_frame_image_path}")
#         else:
#             print("Failed to save the CV frame.")
#             cv_frame_image_path = ""

#     row = {
#         "capture_time": capture_time.isoformat(timespec="milliseconds"),
#         "student_id": student_label,
#         "session_name": session_label,
#         "event_name": event_name,
#         "frame_id": frame_info.get("frame_id", ""),
#         "video_timestamp": frame_info.get("video_timestamp", ""),
#         "event_duration": frame_info.get("event_duration", ""),
#         "fps": frame_info.get("fps", ""),
#         "yolo_inference_ms": frame_info.get("yolo_inference_ms", ""),
#         "pose_inference_ms": frame_info.get("pose_inference_ms", ""),
#         "face_inference_ms": frame_info.get("face_inference_ms", ""),
#         "head_direction": frame_info.get("head_direction", ""),
#         "face_position": frame_info.get("face_position", ""),
#         "upper_body": frame_info.get("upper_body", ""),
#         "posture": frame_info.get("posture", ""),
#         "shoulder_visibility": frame_info.get("shoulder_visibility", ""),
#         "eye_gaze": frame_info.get("eye_gaze", ""),
#         "elbow_movement": frame_info.get("elbow_movement", ""),
#         "wrist_movement": frame_info.get("wrist_movement", ""),
#         "arm_movement": frame_info.get("arm_movement", ""),
#         "audio_detected": frame_info.get("audio_detected", ""),
#         "detected_objects": json.dumps(
#             frame_info.get("detected_objects", []),
#             ensure_ascii=False,
#             default=str,
#         ),
#         "screen_image": screen_image_path,
#         "cv_frame_image": cv_frame_image_path,
#     }

#     try:
#         if EVENT_LOG_FILE.exists() and EVENT_LOG_FILE.stat().st_size > 0:
#             with EVENT_LOG_FILE.open(
#                 "r", newline="", encoding="utf-8"
#             ) as file:
#                 old_reader = csv.DictReader(file)
#                 old_rows = list(old_reader)
#                 old_fields = list(old_reader.fieldnames or [])

#             fields = list(dict.fromkeys(old_fields + CSV_FIELDS))
#             with EVENT_LOG_FILE.open(
#                 "w", newline="", encoding="utf-8"
#             ) as file:
#                 writer = csv.DictWriter(
#                     file, fieldnames=fields, extrasaction="ignore"
#                 )
#                 writer.writeheader()
#                 writer.writerows(old_rows)
#                 writer.writerow(row)
#         else:
#             with EVENT_LOG_FILE.open(
#                 "w", newline="", encoding="utf-8"
#             ) as file:
#                 writer = csv.DictWriter(
#                     file, fieldnames=CSV_FIELDS, extrasaction="ignore"
#                 )
#                 writer.writeheader()
#                 writer.writerow(row)

#         print(f"Event details saved: {EVENT_LOG_FILE}")
#     except OSError as error:
#         print(f"Could not write event details: {error}")

#     return row

"""Save desktop screenshots and annotated CV frames in one student folder."""

import csv
import json
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path

import cv2
import mss
import mss.tools

BASE_DIR = Path(__file__).resolve().parent
EVIDENCE_DIR = BASE_DIR / "screen_captures"
EVENT_LOG_FILE = BASE_DIR / "event_frame_info.csv"

CSV_FIELDS = [
    "capture_time", "student_id", "session_name", "event_name",
    "frame_id", "video_timestamp", "event_duration", "fps",
    "yolo_inference_ms", "pose_inference_ms", "face_inference_ms",
    "head_direction", "face_position", "upper_body", "posture",
    "shoulder_visibility", "eye_gaze", "elbow_movement",
    "wrist_movement", "arm_movement", "audio_detected",
    "detected_objects", "running_processes", "screen_image", "cv_frame_image",
]


def safe_filename(value):
    """Convert a value into a safe filename component."""
    cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", str(value)).strip("_")
    return cleaned[:100] or "student"


def get_running_processes():
    """Return a best-effort snapshot of running application process names.

    This does NOT identify active browser extensions or prove what a student
    was doing. It is included only as supplementary, disclosed exam telemetry.
    """
    try:
        if sys.platform == "win32":
            result = subprocess.run(
                ["tasklist", "/FO", "CSV", "/NH"],
                capture_output=True,
                text=True,
                timeout=3,
                check=False,
                encoding="utf-8",
                errors="replace",
            )
            names = []
            for line in result.stdout.splitlines():
                name = line.split('","', 1)[0].strip().strip('"')
                if name:
                    names.append(name)
            return "; ".join(sorted(set(names))[:100])

        try:
            import psutil

            names = {
                process.info.get("name", "")
                for process in psutil.process_iter(["name"])
                if process.info.get("name")
            }
            return "; ".join(sorted(names)[:100])
        except ImportError:
            return "Unavailable (install psutil for process listing)"

    except Exception as error:
        return f"Unavailable: {type(error).__name__}"


def capture_screen_for_event(
    event_name,
    frame_info,
    cv_frame=None,
    monitor_number=1,
    session_name="default_test",
    student_id="student",
):
    """Save filtered evidence in a student/session folder and append an event log."""

    student_label = safe_filename(student_id)
    session_label = safe_filename(session_name)

    student_dir = EVIDENCE_DIR / student_label / session_label
    student_dir.mkdir(parents=True, exist_ok=True)

    capture_time = datetime.now()
    time_label = capture_time.strftime("%Y%m%d_%H%M%S")
    base_name = f"{student_label}_{time_label}"

    screen_image_path = ""
    cv_frame_image_path = ""

    # Save a desktop screenshot only when this function is called
    # by the event-filtering logic in the main CV script.
    try:
        with mss.mss() as screen_capture:
            if not 0 <= monitor_number < len(screen_capture.monitors):
                raise ValueError(
                    f"Monitor {monitor_number} is unavailable."
                )

            monitor = screen_capture.monitors[monitor_number]
            screenshot = screen_capture.grab(monitor)

            screen_image_path = str(
                student_dir / f"{base_name}.png"
            )

            mss.tools.to_png(
                screenshot.rgb,
                screenshot.size,
                output=screen_image_path,
            )

        print(f"Screen image saved: {screen_image_path}")

    except Exception as error:
        print(f"Screen capture failed: {error}")

    # Save one annotated computer-vision frame for this event.
    if cv_frame is not None:
        cv_frame_image_path = str(
            student_dir / f"{base_name}.jpg"
        )

        if cv2.imwrite(cv_frame_image_path, cv_frame):
            print(f"CV frame saved: {cv_frame_image_path}")
        else:
            print("Failed to save the CV frame.")
            cv_frame_image_path = ""

    # Record event metadata and a best-effort process snapshot.
    row = {
        "capture_time": capture_time.isoformat(
            timespec="milliseconds"
        ),
        "student_id": student_label,
        "session_name": session_label,
        "event_name": event_name,
        "frame_id": frame_info.get("frame_id", ""),
        "video_timestamp": frame_info.get("video_timestamp", ""),
        "event_duration": frame_info.get("event_duration", ""),
        "fps": frame_info.get("fps", ""),
        "yolo_inference_ms": frame_info.get("yolo_inference_ms", ""),
        "pose_inference_ms": frame_info.get("pose_inference_ms", ""),
        "face_inference_ms": frame_info.get("face_inference_ms", ""),
        "head_direction": frame_info.get("head_direction", ""),
        "face_position": frame_info.get("face_position", ""),
        "upper_body": frame_info.get("upper_body", ""),
        "posture": frame_info.get("posture", ""),
        "shoulder_visibility": frame_info.get(
            "shoulder_visibility", ""
        ),
        "eye_gaze": frame_info.get("eye_gaze", ""),
        "elbow_movement": frame_info.get("elbow_movement", ""),
        "wrist_movement": frame_info.get("wrist_movement", ""),
        "arm_movement": frame_info.get("arm_movement", ""),
        "audio_detected": frame_info.get("audio_detected", ""),
        "detected_objects": json.dumps(
            frame_info.get("detected_objects", []),
            ensure_ascii=False,
            default=str,
        ),
        "running_processes": get_running_processes(),
        "screen_image": screen_image_path,
        "cv_frame_image": cv_frame_image_path,
    }

    # Append to the CSV while preserving existing columns and records.
    try:
        if (
            EVENT_LOG_FILE.exists()
            and EVENT_LOG_FILE.stat().st_size > 0
        ):
            with EVENT_LOG_FILE.open(
                "r", newline="", encoding="utf-8"
            ) as file:
                old_reader = csv.DictReader(file)
                old_rows = list(old_reader)
                old_fields = list(old_reader.fieldnames or [])

            fields = list(dict.fromkeys(old_fields + CSV_FIELDS))

            with EVENT_LOG_FILE.open(
                "w", newline="", encoding="utf-8"
            ) as file:
                writer = csv.DictWriter(
                    file,
                    fieldnames=fields,
                    extrasaction="ignore",
                )
                writer.writeheader()
                writer.writerows(old_rows)
                writer.writerow(row)

        else:
            with EVENT_LOG_FILE.open(
                "w", newline="", encoding="utf-8"
            ) as file:
                writer = csv.DictWriter(
                    file,
                    fieldnames=CSV_FIELDS,
                    extrasaction="ignore",
                )
                writer.writeheader()
                writer.writerow(row)

        print(f"Event details saved: {EVENT_LOG_FILE}")

    except OSError as error:
        print(f"Could not write event details: {error}")

    return row
