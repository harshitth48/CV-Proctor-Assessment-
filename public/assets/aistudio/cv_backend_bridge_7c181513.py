import base64
from datetime import datetime
import json
from pathlib import Path
import time
from typing import Any, Dict, List

import cv2
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
import numpy as np
import uvicorn

# Imports from your existing files
from config import (
    BASE_DIR,
    CONFIDENCE_THRESHOLD,
    MODEL_PATH,
    MODEL_PATH_CUSTOM,
    MODEL_PATH_FALLBACK,
    RESTRICTED_OBJECTS,
    FACE_MODEL_PATH,
    POSE_MODEL_PATH,
)
from desktop_monitor import DesktopMonitor
from evidence_logger import global_event_manager, global_telemetry_logger
from final_detection import (
    ComprehensiveActivityTracker,
    TasksHandAnalyzer,
    analyze_desk_environment,
    analyze_eye_gaze,
    analyze_face_and_pose,
    analyze_posture,
    analyze_upper_body,
    detect_pen_and_stationery_candidates,
    draw_full_landmarks,
    evaluate_hand_object_holding,
    mp,
    python,
    vision,
    YOLO,
)

app = FastAPI(title="CV Assessment Proctoring WebSocket Bridge")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def health_check():
    return {"status": "online", "service": "CV Assessment Proctoring Bridge"}


@app.websocket("/ws/proctor/{student_id}")
async def websocket_proctor_endpoint(websocket: WebSocket, student_id: str):
    await websocket.accept()
    session_id = str(student_id).strip() or "candidate_01"
    print(f"\n[PROCTOR BRIDGE] Client connected. Session ID: {session_id}")

    # 1. Start Desktop & Screen Monitoring for this candidate
    desktop_monitor = DesktopMonitor(session_id=session_id)
    desktop_monitor.start()

    # 2. Load Models
    custom_model = None
    for cand in [Path("weights/best.pt"), BASE_DIR / "weights" / "best.pt", Path("best.pt"), Path(MODEL_PATH_CUSTOM)]:
        if cand.exists():
            try:
                custom_model = YOLO(str(cand.resolve()))
                print(f"[PROCTOR BRIDGE] Loaded custom weights: {cand}")
                break
            except Exception as e:
                print(f"[PROCTOR BRIDGE] Custom model note: {e}")

    base_model = None
    for cand in [Path(MODEL_PATH), BASE_DIR / MODEL_PATH, Path(MODEL_PATH_FALLBACK), BASE_DIR / MODEL_PATH_FALLBACK]:
        if cand.exists():
            try:
                base_model = YOLO(str(cand.resolve()))
                print(f"[PROCTOR BRIDGE] Loaded base model: {cand}")
                break
            except Exception as e:
                print(f"[PROCTOR BRIDGE] Base model note: {e}")

    if base_model is None:
        base_model = YOLO("yolov8n.pt")

    pose_landmarker = vision.PoseLandmarker.create_from_options(
        vision.PoseLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_path=POSE_MODEL_PATH),
            running_mode=vision.RunningMode.IMAGE,
            num_poses=1,
        )
    )

    face_landmarker = vision.FaceLandmarker.create_from_options(
        vision.FaceLandmarkerOptions(
            base_options=python.BaseOptions(model_asset_path=FACE_MODEL_PATH),
            running_mode=vision.RunningMode.IMAGE,
            num_faces=1,
        )
    )

    hand_analyzer = TasksHandAnalyzer()
    activity_tracker = ComprehensiveActivityTracker(grace_period_sec=0.8)

    smoothed_gaze_h, smoothed_gaze_v = 0.50, 0.50
    reference_shoulder_x = None
    frame_id = 0
    start_wall = time.time()

    try:
        while True:
            raw_text = await websocket.receive_text()
            data = json.loads(raw_text)

            if data.get("action") == "stop":
                print(f"[PROCTOR BRIDGE] Received stop signal for session: {session_id}")
                break

            img_data = data.get("image", "")
            if not img_data:
                continue

            # Decode browser base64 JPEG into OpenCV image
            header, encoded = img_data.split(",", 1) if "," in img_data else ("", img_data)
            frame_bytes = base64.b64decode(encoded)
            np_arr = np.frombuffer(frame_bytes, np.uint8)
            frame = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)

            if frame is None:
                continue

            frame_id += 1
            frame_start_t = time.perf_counter()
            current_mono = time.monotonic()
            current_wall_time = time.time()
            video_rel_time = current_wall_time - start_wall
            frame_h, frame_w = frame.shape[:2]

            # ----------------------------------------------------------------
            # A. YOLO Inference
            # ----------------------------------------------------------------
            raw_yolo_boxes = []
            if custom_model is not None:
                try:
                    c_res = custom_model(frame, imgsz=480, conf=CONFIDENCE_THRESHOLD, verbose=False)
                    for b in c_res[0].boxes:
                        c_name = custom_model.names[int(b.cls[0])].lower()
                        conf = float(b.conf[0])
                        coords = [round(float(c), 1) for c in b.xyxy[0].tolist()]
                        raw_yolo_boxes.append((c_name, conf, coords))
                except Exception:
                    pass

            if base_model is not None:
                try:
                    b_res = base_model(frame, imgsz=480, conf=0.15, verbose=False)
                    for b in b_res[0].boxes:
                        c_name = base_model.names[int(b.cls[0])].lower()
                        if c_name in ["book", "laptop", "cell phone", "chair", "dining table", "scissors"]:
                            if c_name == "cell phone":
                                c_name = "mobile_phone"
                            elif c_name == "dining table":
                                c_name = "desk"
                            conf = float(b.conf[0])
                            coords = [round(float(c), 1) for c in b.xyxy[0].tolist()]
                            raw_yolo_boxes.append((c_name, conf, coords))
                except Exception:
                    pass

            # ----------------------------------------------------------------
            # B. MediaPipe Ingestion
            # ----------------------------------------------------------------
            rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            rgb_contiguous = np.ascontiguousarray(rgb_frame)
            mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_contiguous)

            pose_result = pose_landmarker.detect(mp_image)
            face_result = face_landmarker.detect(mp_image)
            hands_data = hand_analyzer.detect(rgb_contiguous)

            pose_present = bool(pose_result.pose_landmarks)
            face_present = bool(face_result.face_landmarks)

            upper_body, body_shift_score = "Unknown", 0.0
            posture, shoulder_tilt_deg, is_significant_lean = "Unknown", 0.0, False
            elbow_y_norm = None

            if pose_present:
                landmarks = pose_result.pose_landmarks[0]
                if reference_shoulder_x is None:
                    reference_shoulder_x = (landmarks[11].x + landmarks[12].x) / 2.0
                upper_body, body_shift_score, _ = analyze_upper_body(landmarks, reference_shoulder_x)
                posture, shoulder_tilt_deg, is_significant_lean = analyze_posture(landmarks)
                elbow_y_norm = max(landmarks[13].y, landmarks[14].y)

            head_dir, face_pos = "No Face", "No Face"
            eye_gaze = "No Face"
            gaze_score_h, gaze_score_v = 0.50, 0.50

            if face_present:
                face_lms = face_result.face_landmarks[0]
                head_dir, face_pos, _, _ = analyze_face_and_pose(face_lms)
                eye_gaze, gaze_score_h, gaze_score_v = analyze_eye_gaze(face_lms, smoothed_gaze_h, smoothed_gaze_v)
                smoothed_gaze_h, smoothed_gaze_v = gaze_score_h, gaze_score_v

            hands_overview = {
                "left_detected": False,
                "right_detected": False,
                "current_gesture": "None",
                "is_pointing": False,
                "pointing_direction": "None",
            }
            for h_info in hands_data:
                if h_info["handedness"] == "Left":
                    hands_overview["left_detected"] = True
                else:
                    hands_overview["right_detected"] = True
                gesture_name, is_point, point_dir, _ = hand_analyzer.analyze_gestures(h_info)
                hands_overview["current_gesture"] = gesture_name
                if is_point:
                    hands_overview["is_pointing"] = True
                    hands_overview["pointing_direction"] = point_dir

            # ----------------------------------------------------------------
            # C. Desk & Object Interaction
            # ----------------------------------------------------------------
            pen_candidates = detect_pen_and_stationery_candidates(
                frame, hands_data,
                elbow_y_norm * frame_h if elbow_y_norm else frame_h * 0.55,
                frame_w, frame_h
            )
            all_objects = raw_yolo_boxes + pen_candidates
            categorized_objects, desk_area_visible, desk_boundary_y = analyze_desk_environment(all_objects, frame_h, elbow_y_norm)
            active_held_objects = evaluate_hand_object_holding(categorized_objects, hands_data, frame_w, frame_h)

            # Activity synthesis
            current_activities = {}
            for h_label, h_info in active_held_objects.items():
                is_restr = h_info["object"].lower() in RESTRICTED_OBJECTS
                current_activities[f"{h_info['object']} Holding"] = "Restricted" if is_restr else "Object"

            if face_present and eye_gaze in ["Left", "Right", "Up", "Down"]:
                current_activities[f"Looking {eye_gaze}"] = "Gaze"

            individual_live, combined_live, _ = activity_tracker.update(current_activities, current_mono)

            active_policy_events = []
            for act in individual_live + combined_live:
                if ("Holding" in act["name"] and any(r in act["name"].lower() for r in RESTRICTED_OBJECTS)) or "Contraband" in act["name"]:
                    active_policy_events.append("Prohibited Item Detected")
                elif "Looking" in act["name"]:
                    active_policy_events.append("Looking Away")

            for sys_ev in desktop_monitor.get_events():
                active_policy_events.append(sys_ev)

            # ----------------------------------------------------------------
            # D. Annotations & Drawing
            # ----------------------------------------------------------------
            annotated_cam = frame.copy()
            draw_full_landmarks(
                annotated_cam,
                pose_result.pose_landmarks if pose_present else None,
                face_result.face_landmarks if face_present else None,
                hands_data,
            )

            # Draw YOLO Object Boxes
            for obj in categorized_objects:
                x1, y1, x2, y2 = map(int, obj["box"])
                c_name = obj["class"].title()
                is_restr = obj.get("is_restricted", False)
                box_col = (0, 0, 255) if is_restr else (0, 255, 255)
                cv2.rectangle(annotated_cam, (x1, y1), (x2, y2), box_col, 2)
                cv2.putText(annotated_cam, f"{c_name} ({obj['conf']:.2f})", (x1, max(15, y1 - 5)), cv2.FONT_HERSHEY_SIMPLEX, 0.4, box_col, 1)

            # Live Clock
            cv2.putText(annotated_cam, datetime.now().strftime("%H:%M:%S"), (15, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 0), 1)

            loop_fps = 1000.0 / max(1.0, (time.perf_counter() - frame_start_t) * 1000.0)

            # ----------------------------------------------------------------
            # E. Evidence Logging
            # ----------------------------------------------------------------
            frame_info = {
                "frame_id": frame_id,
                "video_timestamp": f"{video_rel_time:.2f}",
                "fps": f"{loop_fps:.1f}",
                "head_direction": head_dir,
                "eye_gaze": eye_gaze,
                "posture": posture,
                "active_gesture": hands_overview["current_gesture"],
                "active_window": desktop_monitor.get_current_window(),
            }

            global_event_manager.process_events(
                current_events=active_policy_events,
                current_time=current_wall_time,
                frame_info=frame_info,
                cv_frame=annotated_cam,
                student_id=session_id,
                session_name=session_id,
            )

            global_telemetry_logger.log_frame({
                "timestamp": datetime.now().isoformat(timespec="milliseconds"),
                "student_id": session_id,
                "session_name": session_id,
                "frame_id": frame_id,
                "performance": {"fps": round(loop_fps, 1)},
                "active_events": active_policy_events,
            })

            # ----------------------------------------------------------------
            # F. Return Annotated Frame to Browser
            # ----------------------------------------------------------------
            _, out_buffer = cv2.imencode(".jpg", annotated_cam, [cv2.IMWRITE_JPEG_QUALITY, 60])
            out_b64 = "data:image/jpeg;base64," + base64.b64encode(out_buffer).decode("utf-8")

            await websocket.send_json({
                "status": "active",
                "frame_id": frame_id,
                "annotated_image": out_b64,
                "fps": round(loop_fps, 1),
                "head_direction": head_dir,
                "eye_gaze": eye_gaze,
                "active_events": active_policy_events,
            })

    except WebSocketDisconnect:
        print(f"[PROCTOR BRIDGE] Client disconnected for session: {session_id}")
    finally:
        desktop_monitor.stop()
        pose_landmarker.close()
        face_landmarker.close()
        hand_analyzer.close()
        global_telemetry_logger.close()
        print(f"[PROCTOR BRIDGE] Cleaned up session: {session_id}")
if __name__ == "__main__":
    print("=" * 60)
    print("Starting Computer Vision Proctoring WebSocket Bridge on port 8000...")
    print("WebSocket URL: ws://127.0.0.1:8000/ws/proctor/{student_id}")
    print("=" * 60)
    uvicorn.run(app, host="127.0.0.1", port=8000)