
"""
ProctorService.py — Real-Time Computer Vision Proctoring Service

Integrates with:
  - config.py (thresholds, paths, event policies)
  - final_detection.py (YOLO, MediaPipe, posture, gaze, gestures, activity tracker)
  - evidence_logger.py (global_event_manager, global_telemetry_logger)

Communication:
  - stdin:  Single-line JSON commands (e.g. process_frame, session_stop, ping)
  - stdout: Single-line JSON responses with matching req_id
  - stderr: Operational and debugging logs
"""

import sys
import os
import json
import time
import base64
import math
from pathlib import Path
from collections import deque
from datetime import datetime
from typing import Dict, Any, List, Optional, Tuple

import cv2
import numpy as np

# Ensure project root is in sys.path
SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

# Import existing configuration
try:
    from config import (
        BASE_DIR,
        MODEL_PATH,
        MODEL_PATH_FALLBACK,
        MODEL_PATH_CUSTOM,
        POSE_MODEL_PATH,
        FACE_MODEL_PATH,
        CONFIDENCE_THRESHOLD,
        MULTI_PERSON_CONFIDENCE,
        RESTRICTED_OBJECTS,
        MOUTH_HISTORY_LEN,
        HAND_FACE_PROXIMITY_RATIO,
        EVENT_POLICIES,
        DEFAULT_EVENT_POLICY,
    )
except ImportError as err:
    sys.stderr.write(f"[ProctorService CRITICAL] Could not import config.py: {err}\n")
    sys.stderr.flush()
    sys.exit(1)

# Import existing evidence loggers
try:
    from evidence_logger import global_event_manager, global_telemetry_logger
except ImportError as err:
    sys.stderr.write(f"[ProctorService CRITICAL] Could not import evidence_logger.py: {err}\n")
    sys.stderr.flush()
    sys.exit(1)

# Import existing detection heuristics and classes from final_detection.py
try:
    from final_detection import (
        TasksHandAnalyzer,
        ComprehensiveActivityTracker,
        detect_pen_and_stationery_candidates,
        analyze_desk_environment,
        evaluate_hand_object_holding,
        analyze_upper_body,
        analyze_posture,
        analyze_face_and_pose,
        analyze_eye_gaze,
        analyze_mouth_talking,
    )
except ImportError as err:
    sys.stderr.write(f"[ProctorService CRITICAL] Could not import final_detection.py: {err}\n")
    sys.stderr.flush()
    sys.exit(1)

import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision
from ultralytics import YOLO


def resolve_path(relative_or_absolute: str) -> Path:
    """Resolves model and file paths against BASE_DIR and current directory."""
    p = Path(relative_or_absolute)
    if p.exists():
        return p.resolve()
    base_p = BASE_DIR / relative_or_absolute
    if base_p.exists():
        return base_p.resolve()
    return p


class SessionState:
    """Maintains isolated behavioral tracking per active candidate assessment."""

    def __init__(self, session_id: str, student_id: str):
        self.session_id = session_id
        self.student_id = student_id
        self.activity_tracker = ComprehensiveActivityTracker(grace_period_sec=0.8)
        self.mouth_history = deque(maxlen=MOUTH_HISTORY_LEN)
        self.smoothed_gaze_h = 0.50
        self.smoothed_gaze_v = 0.50
        self.reference_shoulder_x: Optional[float] = None
        self.created_at = time.time()
        self.last_seen = time.time()
        self.frame_count = 0


class ProctorEngine:
    """Loads CV models once and processes incoming base64 video frames."""

    def __init__(self):
        sys.stderr.write("[ProctorService] Loading YOLO and MediaPipe models...\n")
        sys.stderr.flush()

        # 1. Load Custom & Base YOLO Models
        self.custom_model = None
        for cand in [
            BASE_DIR / "weights" / "best.pt",
            Path("weights/best.pt"),
            resolve_path(MODEL_PATH_CUSTOM),
        ]:
            if cand.exists():
                try:
                    self.custom_model = YOLO(str(cand))
                    sys.stderr.write(f"[ProctorService] Custom YOLO loaded: {cand.name}\n")
                    break
                except Exception as e:
                    sys.stderr.write(f"[ProctorService WARN] Custom YOLO load failed: {e}\n")

        self.base_model = None
        for cand in [
            resolve_path(MODEL_PATH),
            resolve_path(MODEL_PATH_FALLBACK),
            BASE_DIR / "yolov8n.pt",
            Path("yolov8n.pt"),
        ]:
            if cand.exists():
                try:
                    self.base_model = YOLO(str(cand))
                    sys.stderr.write(f"[ProctorService] Base YOLO loaded: {cand.name}\n")
                    break
                except Exception:
                    pass

        if self.base_model is None:
            sys.stderr.write("[ProctorService] Downloading/Loading fallback yolov8n.pt...\n")
            self.base_model = YOLO("yolov8n.pt")

        # 2. MediaPipe Pose & Face in IMAGE mode (Robust for frame-by-frame HTTP streams)
        pose_path = str(resolve_path(POSE_MODEL_PATH))
        face_path = str(resolve_path(FACE_MODEL_PATH))

        self.pose_landmarker = vision.PoseLandmarker.create_from_options(
            vision.PoseLandmarkerOptions(
                base_options=python.BaseOptions(model_asset_path=pose_path),
                running_mode=vision.RunningMode.IMAGE,
                num_poses=1,
            )
        )

        self.face_landmarker = vision.FaceLandmarker.create_from_options(
            vision.FaceLandmarkerOptions(
                base_options=python.BaseOptions(model_asset_path=face_path),
                running_mode=vision.RunningMode.IMAGE,
                num_faces=1,
            )
        )

        # 3. MediaPipe 21-Landmark Hand Analyzer from final_detection.py
        self.hand_analyzer = TasksHandAnalyzer()

        # 4. Multi-session container
        self.sessions: Dict[str, SessionState] = {}
        sys.stderr.write("[ProctorService] Initialization complete. Ready to receive frames.\n")
        sys.stderr.flush()

    def get_or_create_session(self, session_id: str, student_id: str) -> SessionState:
        if session_id not in self.sessions:
            self.sessions[session_id] = SessionState(session_id, student_id)
            sys.stderr.write(f"[ProctorService] Created new state tracking for session {session_id}\n")
            sys.stderr.flush()
        session = self.sessions[session_id]
        session.last_seen = time.time()
        session.student_id = student_id
        return session

    def close_session(self, session_id: str) -> bool:
        if session_id in self.sessions:
            del self.sessions[session_id]
            sys.stderr.write(f"[ProctorService] Session state removed for {session_id}\n")
            sys.stderr.flush()
            return True
        return False

    def decode_frame(self, base64_str: str) -> Optional[np.ndarray]:
        """Safely decodes raw base64 or DataURL JPEG/PNG strings into a BGR frame."""
        try:
            if "," in base64_str:
                base64_str = base64_str.split(",", 1)[1]
            data = base64.b64decode(base64_str)
            arr = np.frombuffer(data, dtype=np.uint8)
            frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
            return frame
        except Exception as err:
            sys.stderr.write(f"[ProctorService ERROR] Frame decode failed: {err}\n")
            sys.stderr.flush()
            return None

    def process_frame(
        self,
        student_id: str,
        session_id: str,
        frame_id: int,
        timestamp_str: str,
        frame_bgr: np.ndarray,
        window_focused: bool = True,
    ) -> List[Dict[str, Any]]:
        """Processes one candidate frame through existing YOLO and MediaPipe pipelines."""
        session = self.get_or_create_session(session_id, student_id)
        session.frame_count += 1

        frame_h, frame_w = frame_bgr.shape[:2]
        current_wall_time = time.time()
        current_mono = time.monotonic()

        # ------------------------------------------------------------------
        # A. YOLO Inference: Custom Model & Base COCO Model
        # ------------------------------------------------------------------
        raw_yolo_boxes = []
        person_count = 0

        if self.custom_model is not None:
            try:
                c_res = self.custom_model(frame_bgr, imgsz=480, conf=CONFIDENCE_THRESHOLD, verbose=False)
                for b in c_res[0].boxes:
                    c_name = self.custom_model.names[int(b.cls[0])].lower()
                    conf = float(b.conf[0])
                    coords = [round(float(c), 1) for c in b.xyxy[0].tolist()]
                    raw_yolo_boxes.append((c_name, conf, coords))
            except Exception as e:
                sys.stderr.write(f"[ProctorService WARN] Custom YOLO inference error: {e}\n")

        if self.base_model is not None:
            try:
                b_res = self.base_model(frame_bgr, imgsz=480, conf=0.20, verbose=False)
                for b in b_res[0].boxes:
                    c_name = self.base_model.names[int(b.cls[0])].lower()
                    conf = float(b.conf[0])
                    coords = [round(float(c), 1) for c in b.xyxy[0].tolist()]

                    if c_name == "person" and conf >= MULTI_PERSON_CONFIDENCE:
                        person_count += 1

                    if c_name in ["book", "laptop", "cell phone", "chair", "dining table", "scissors"]:
                        mapped_name = "mobile_phone" if c_name == "cell phone" else ("desk" if c_name == "dining table" else c_name)
                        raw_yolo_boxes.append((mapped_name, conf, coords))
            except Exception as e:
                sys.stderr.write(f"[ProctorService WARN] Base YOLO inference error: {e}\n")

        # ------------------------------------------------------------------
        # B. MediaPipe Ingestion (Pose, Face, Hands)
        # ------------------------------------------------------------------
        rgb_frame = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
        rgb_contiguous = np.ascontiguousarray(rgb_frame)
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_contiguous)

        pose_result = self.pose_landmarker.detect(mp_image)
        face_result = self.face_landmarker.detect(mp_image)
        hands_data = self.hand_analyzer.detect(rgb_contiguous)

        pose_present = bool(pose_result.pose_landmarks)
        face_present = bool(face_result.face_landmarks)

        # 1. Posture & Upper Body
        posture, is_significant_lean = "Balanced", False
        elbow_y_norm = None
        if pose_present:
            landmarks = pose_result.pose_landmarks[0]
            if session.reference_shoulder_x is None:
                session.reference_shoulder_x = (landmarks[11].x + landmarks[12].x) / 2.0
            _, _, _ = analyze_upper_body(landmarks, session.reference_shoulder_x)
            posture, _, is_significant_lean = analyze_posture(landmarks)
            elbow_y_norm = max(landmarks[13].y, landmarks[14].y)

        # 2. Face, Head Direction & Gaze
        head_dir, eye_gaze = "Center", "Center"
        mouth_status = "Not Talking"
        if face_present:
            face_lms = face_result.face_landmarks[0]
            head_dir, _, _, _ = analyze_face_and_pose(face_lms)
            eye_gaze, g_h, g_v = analyze_eye_gaze(face_lms, session.smoothed_gaze_h, session.smoothed_gaze_v)
            session.smoothed_gaze_h = g_h
            session.smoothed_gaze_v = g_v
            mouth_status, _ = analyze_mouth_talking(face_lms, session.mouth_history)

        # 3. Hand Gestures & Pointing
        current_gesture = "None"
        is_pointing = False
        pointing_dir = "None"
        hands_near_face = False

        for h_info in hands_data:
            g_name, is_pt, pt_d, _ = self.hand_analyzer.analyze_gestures(h_info)
            current_gesture = g_name
            if is_pt:
                is_pointing = True
                pointing_dir = pt_d

            if face_present:
                nose_lms = face_result.face_landmarks[0][1]
                wrist_lms = h_info["landmarks"][0]
                if math.hypot(wrist_lms.x - nose_lms.x, wrist_lms.y - nose_lms.y) < HAND_FACE_PROXIMITY_RATIO:
                    hands_near_face = True

        # ------------------------------------------------------------------
        # C. Desk Environment & Stationery Kinematics
        # ------------------------------------------------------------------
        desk_boundary_y = (elbow_y_norm * frame_h) if elbow_y_norm else (frame_h * 0.55)
        pen_candidates = detect_pen_and_stationery_candidates(frame_bgr, hands_data, desk_boundary_y, frame_w, frame_h)
        all_object_candidates = raw_yolo_boxes + pen_candidates

        categorized_objects, _, _ = analyze_desk_environment(all_object_candidates, frame_h, elbow_y_norm)
        active_held_objects = evaluate_hand_object_holding(categorized_objects, hands_data, frame_w, frame_h)

        # ------------------------------------------------------------------
        # D. Behavioral State Machine (Individual & Combined Activity Sessions)
        # ------------------------------------------------------------------
        active_activities_dict = {}

        # Held items
        for h_label, h_info in active_held_objects.items():
            is_restr = h_info["object"].lower() in RESTRICTED_OBJECTS
            active_activities_dict[f"{h_info['object']} Holding"] = "Restricted" if is_restr else "Object"

        # Gaze / Missing candidate
        if face_present:
            if eye_gaze in ["Left", "Right", "Up", "Down"]:
                active_activities_dict[f"Looking {eye_gaze}"] = "Gaze"
            if head_dir in ["Left", "Right", "Down"]:
                active_activities_dict[f"Head Turned {head_dir}"] = "Gaze"
        elif not pose_present:
            active_activities_dict["Candidate Missing (No Face or Body)"] = "Restricted"

        # Posture
        if is_significant_lean:
            active_activities_dict[f"Posture Leaning ({posture})"] = "Posture"

        # Gestures
        if is_pointing:
            active_activities_dict[f"Pointing ({pointing_dir})"] = "Gesture"
        elif current_gesture in ["Open Palm", "Closed Fist", "Pen / Pinch Grip"]:
            active_activities_dict[current_gesture] = "Gesture"

        if hands_near_face:
            active_activities_dict["Hand Near Face"] = "Gesture"

        # Multi-person
        if person_count >= 2:
            active_activities_dict["Multiple People Detected"] = "Restricted"

        # System window status
        if not window_focused:
            active_activities_dict["Window Focus Changed"] = "System"

        # Combined: Writing
        if (eye_gaze == "Down" or head_dir == "Down") and (active_held_objects or current_gesture == "Pen / Pinch Grip"):
            active_activities_dict["Exam Writing / Note-Taking"] = "Combined"

        # Combined: Active Contraband
        if any(h["object"].lower() in RESTRICTED_OBJECTS for h in active_held_objects.values()):
            active_activities_dict["Active Contraband Handling"] = "Combined"

        individual_live, combined_live, _ = session.activity_tracker.update(active_activities_dict, current_mono)

        # ------------------------------------------------------------------
        # E. Map Active Activities to Policy Violations (config.py)
        # ------------------------------------------------------------------
        active_policy_events = []
        for act in individual_live + combined_live:
            aname = act["name"]
            if ("Holding" in aname and any(r in aname.lower() for r in RESTRICTED_OBJECTS)) or "Contraband" in aname:
                active_policy_events.append("Prohibited Item Detected")
            elif "Looking" in aname:
                active_policy_events.append("Looking Away")
            elif "Candidate Missing" in aname:
                active_policy_events.append("Candidate Missing (No Face or Body)")
            elif "Posture Leaning" in aname:
                active_policy_events.append("Significant Leaning")
            elif "Pointing" in aname:
                active_policy_events.append("Index Finger Pointing")
            elif "Hand Near Face" in aname:
                active_policy_events.append("Face Occluded by Hands / Object")
            elif "Holding" in aname or "Writing" in aname:
                active_policy_events.append("Hand-Object Interaction")

        if person_count >= 2:
            active_policy_events.append("Multiple People Detected")
        if not window_focused:
            active_policy_events.append("Window Focus Changed")

        # Deduplicate active policy events
        active_policy_events = list(dict.fromkeys(active_policy_events))

        

        # ------------------------------------------------------------------
        # F. Evidence Capture & Telemetry Logging (evidence_logger.py)
        # ------------------------------------------------------------------
        # Prepare an internal annotated frame for SAVED EVIDENCE ONLY
        annotated_evidence = frame_bgr.copy()

        # 1. Draw MediaPipe landmarks on the evidence frame
        from final_detection import draw_full_landmarks, COLOR_DESK_LINE
        draw_full_landmarks(
            annotated_evidence,
            pose_result.pose_landmarks if pose_present else None,
            face_result.face_landmarks if face_present else None,
            hands_data,
        )

        # 2. Draw desk horizon on the evidence frame
        cv2.line(annotated_evidence, (0, int(desk_boundary_y)), (frame_w, int(desk_boundary_y)), COLOR_DESK_LINE, 1)

        # 3. Draw bounding boxes on detected objects for the evidence snapshot
        for obj in categorized_objects:
            x1, y1, x2, y2 = map(int, obj["box"])
            c_name = obj["class"].title()
            is_restr = obj.get("is_restricted", False)
            box_col = (0, 0, 255) if is_restr else (0, 255, 255)
            cv2.rectangle(annotated_evidence, (x1, y1), (x2, y2), box_col, 2)
            cv2.putText(annotated_evidence, f"{c_name} ({obj['conf']:.2f})", (x1, max(16, y1 - 6)),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.4, box_col, 1)

        # 4. Burn timestamp into top-left of evidence snapshot
        cv2.putText(annotated_evidence, datetime.now().strftime("%Y-%m-%d %H:%M:%S"), (14, 25),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 0), 1)

        frame_info = {
            "frame_id": frame_id,
            "video_timestamp": f"{session.frame_count * 1.5:.2f}",
            "head_direction": head_dir,
            "eye_gaze": eye_gaze,
            "posture": posture,
            "active_window": "Browser Assessment Portal" if window_focused else "External App / Unfocused Tab",
        }

        # process_events receives annotated_evidence and saves to disk only when triggered
        event_durations = global_event_manager.process_events(
            current_events=active_policy_events,
            current_time=current_wall_time,
            frame_info=frame_info,
            cv_frame=annotated_evidence,
            student_id=student_id,
            session_name=session_id,
        )

        # ------------------------------------------------------------------
        # G. Return Clean Structured Event List for Frontend
        # ------------------------------------------------------------------
        dispatched_events = []
        for ev in active_policy_events:
            policy = EVENT_POLICIES.get(ev, DEFAULT_EVENT_POLICY)
            duration = event_durations.get(ev, 0.0)
            dispatched_events.append({
                "event_name": ev,
                "severity": policy.get("severity", "INFO"),
                "timestamp": datetime.now().isoformat(),
                "duration_sec": round(duration, 1),
                "evidence_ref": policy.get("capture_screenshot", False),
                "description": f"{ev} verified by model pipeline (Duration: {duration:.1f}s)",
            })

        return dispatched_events


def main():
    """Main JSON-lines stdin/stdout message processing loop."""
    try:
        engine = ProctorEngine()
    except Exception as err:
        sys.stderr.write(f"[ProctorService CRITICAL] Initialization failed: {err}\n")
        sys.stderr.flush()
        # Emit error startup handshake
        sys.stdout.write(json.dumps({"status": "error", "error": str(err)}) + "\n")
        sys.stdout.flush()
        sys.exit(1)

    # Emit successful startup handshake so Node knows models are warm
    sys.stdout.write(json.dumps({"status": "ready"}) + "\n")
    sys.stdout.flush()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue

        try:
            req = json.loads(line)
        except Exception as e:
            sys.stderr.write(f"[ProctorService WARN] Malformed JSON input: {e}\n")
            sys.stderr.flush()
            continue

        req_id = req.get("req_id")
        cmd = req.get("cmd", "process_frame")

        if cmd == "ping":
            sys.stdout.write(json.dumps({"req_id": req_id, "success": True, "message": "pong"}) + "\n")
            sys.stdout.flush()
            continue

        if cmd == "session_stop":
            sid = req.get("session_id", "")
            closed = engine.close_session(sid)
            sys.stdout.write(json.dumps({"req_id": req_id, "success": True, "closed": closed}) + "\n")
            sys.stdout.flush()
            continue

        if cmd == "process_frame":
            sid = req.get("session_id", "default_session")
            stud_id = req.get("student_id", "candidate_01")
            fid = req.get("frame_id", 0)
            ts = req.get("timestamp", datetime.now().isoformat())
            b64_data = req.get("frame_bgr_base64", "")
            focused = req.get("window_focused", True)

            if not b64_data:
                sys.stdout.write(json.dumps({"req_id": req_id, "success": False, "error": "Empty frame data"}) + "\n")
                sys.stdout.flush()
                continue

            frame_bgr = engine.decode_frame(b64_data)
            if frame_bgr is None:
                sys.stdout.write(json.dumps({"req_id": req_id, "success": False, "error": "Invalid image format"}) + "\n")
                sys.stdout.flush()
                continue

            try:
                events = engine.process_frame(
                    student_id=stud_id,
                    session_id=sid,
                    frame_id=fid,
                    timestamp_str=ts,
                    frame_bgr=frame_bgr,
                    window_focused=focused,
                )
                res = {"req_id": req_id, "success": True, "events": events}
            except Exception as e:
                sys.stderr.write(f"[ProctorService ERROR] Inference pipeline exception: {e}\n")
                sys.stderr.flush()
                res = {"req_id": req_id, "success": False, "error": str(e), "events": []}

            sys.stdout.write(json.dumps(res) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()