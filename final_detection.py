




"""Online Assessment Computer Vision Pipeline (PROCTORED).

Comprehensive Real-Time Activity Tracking Engine with:
- MediaPipe Face Mesh & Iris Gaze Tracking
- MediaPipe Pose Arm Kinematics & Horizontal-Plane Shoulder Posture
- MediaPipe 21-Landmark Hand Landmarker (Tasks API via Direct Memory Buffer)
- Object Holding / Usage Duration Engine (Book, Pen, Phone, Notebook, Papers)
- Directional Gaze Activity Timers (Left, Right, Up, Down, Head Turned)
- Hand Movement & Geometric Gesture Lifecycles (Pointing, Palm, Fist, Pinch/Pen Grip)
- Combined Multi-Signal Activity Analysis Layer (Writing, Communication, Contraband)
- Clean Camera Canvas with Live System Clock + Dedicated 9-Section Side Panel
- Preserved Video Ingestion: Pre-recorded, Webcam, and YouTube Shorts
"""

from collections import deque
from datetime import datetime
import math
import os
from pathlib import Path
import sys
import time
from typing import Any, Dict, List, Optional, Tuple
import urllib.request

import cv2
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision
import numpy as np
try:
  import sounddevice as sd
except (ImportError, OSError):
  sd = None
from ultralytics import YOLO

try:
  import yt_dlp
except ImportError:
  yt_dlp = None

# Central Configuration Imports
from config import (
    ARM_TRACKING_HISTORY_LEN,
    AUDIO_BLOCK_SIZE,
    AUDIO_CALIBRATION_BLOCKS,
    AUDIO_MIN_THRESHOLD,
    AUDIO_NOISE_MULTIPLIER,
    AUDIO_SAMPLE_RATE,
    AUDIO_SMOOTHING,
    AUDIO_THRESHOLD,
    BASE_DIR,
    BODY_HORIZONTAL_THRESHOLD,
    CAPTURE_ENABLED,
    CLASS_CONFIDENCE_THRESHOLDS,
    COLOR_DESK_LINE,
    COLOR_FACIAL_PTS,
    COLOR_GAZE_PTS,
    COLOR_LEFT_ARM,
    COLOR_LEFT_HAND,
    COLOR_RIGHT_ARM,
    COLOR_RIGHT_HAND,
    CONDITIONAL_DESK_OBJECTS,
    CONFIDENCE_THRESHOLD,
    DEFAULT_FALLBACK_FPS,
    DEFAULT_STUDENT_ID,
    DESK_OBJECT_PERSISTENCE_SECONDS,
    DESK_ZONE_Y_START_RATIO,
    ELBOW_MOVEMENT_THRESHOLD,
    ENVIRONMENTAL_STATIONERY,
    EVENT_POLICIES,
    FACE_MODEL_PATH,
    FACE_POSITION_LEFT_THRESHOLD,
    FACE_POSITION_RIGHT_THRESHOLD,
    GAZE_HORIZONTAL_THRESHOLD,
    GAZE_SMOOTHING_FACTOR,
    GAZE_VERTICAL_DOWN_THRESHOLD,
    GAZE_VERTICAL_UP_THRESHOLD,
    HAND_FACE_PROXIMITY_RATIO,
    HAND_FINGER_EXTENSION_THRESHOLD,
    HAND_MODEL_PATH,
    HAND_OBJECT_INTERACTION_PROXIMITY_RATIO,
    HAND_OBJECT_STABLE_FRAMES,
    HAND_POINTING_DOMINANCE_RATIO,
    HEAD_HORIZONTAL_THRESHOLD,
    HEAD_VERTICAL_DOWN_THRESHOLD,
    HEAD_VERTICAL_THRESHOLD,
    HEAD_VERTICAL_UP_THRESHOLD,
    HEADLESS_LOOP_SLEEP,
    INFERENCE_SIZE,
    LEANING_MIN_DURATION,
    LEANING_RECOVERY_SECONDS,
    LOOKING_AWAY_MIN_DURATION,
    LOOKING_AWAY_RECOVERY_SECONDS,
    MAX_EVENT_HISTORY_DISPLAY,
    MAX_HUD_EVENTS_DISPLAY,
    MAX_NUM_HANDS,
    MIN_ARM_LANDMARK_VISIBILITY,
    MIN_ARM_SHOULDER_WIDTH,
    MIN_DX_FOR_TILT,
    MIN_EYE_DISTANCE,
    MIN_FACE_LANDMARK_CONFIDENCE,
    MIN_HAND_DETECTION_CONFIDENCE,
    MIN_HAND_TRACKING_CONFIDENCE,
    MIN_SHOULDER_WIDTH,
    MIN_SHOULDER_WIDTH_FOR_VISIBILITY,
    MIN_WRIST_LANDMARK_VISIBILITY,
    MODEL_PATH,
    MODEL_PATH_CUSTOM,
    MODEL_PATH_FALLBACK,
    MOUTH_HISTORY_LEN,
    MOUTH_TALKING_AVG_THRESHOLD,
    MOUTH_TALKING_VARIATION_THRESHOLD,
    MULTI_PERSON_CONFIDENCE,
    MULTI_PERSON_PERSISTENCE_FRAMES,
    NO_FACE_COOLDOWN_SECONDS,
    NO_FACE_MIN_DURATION,
    NO_FACE_RECOVERY_SECONDS,
    PERMITTED_ENVIRONMENT_OBJECTS,
    PERSON_FALLBACK_TO_LANDMARKS,
    PERSON_IOU_THRESHOLD,
    POSE_MODEL_PATH,
    POSTURE_MINOR_LEANING_THRESHOLD,
    POSTURE_SIGNIFICANT_LEANING_THRESHOLD,
    RESTRICTED_OBJECTS,
    SHOULDER_TILT_THRESHOLD,
    SHOULDER_VISIBILITY_THRESHOLD,
    SIDE_PANEL_WIDTH,
    UI_FONT_SCALE,
    UI_FONT_THICKNESS,
    VAD_CONFIRMATION_FRAMES,
    VAD_ENERGY_THRESHOLD,
    VAD_SPEECH_FREQ_MAX,
    VAD_SPEECH_FREQ_MIN,
    VAD_SPEECH_RATIO_THRESHOLD,
    VIDEO_PATH,
    WEBCAM_INDEX,
    WINDOW_NAME,
    WRIST_MOVEMENT_THRESHOLD,
    WRIST_WATCH_PROXIMITY_THRESHOLD,
    YOUTUBE_DISPLAY_HEIGHT,
    YOUTUBE_DISPLAY_WIDTH,
    YOUTUBE_OUTPUT,
    YOUTUBE_URL,
)
from desktop_monitor import DesktopMonitor
from evidence_logger import global_event_manager, global_telemetry_logger

DEFAULT_YOUTUBE_FALLBACK_URL = (
    "https://youtube.com/shorts/wcQH0vbHbXY?si=yv1pDXI2_xFTCOcE"
)

# ====================================================================
# AUDIO & VAD SUBSYSTEM
# ====================================================================
audio_level = 0.0
voice_detected = False
audio_dynamic_threshold = AUDIO_THRESHOLD
audio_noise_floor = 0.0
audio_calibration_count = 0
_vad_vote_queue = deque(maxlen=VAD_CONFIRMATION_FRAMES)


def audio_callback(indata, frames, time_info, status):
  global audio_level, voice_detected, audio_dynamic_threshold, audio_noise_floor, audio_calibration_count
  samples = indata[:, 0].astype(np.float32)
  current_rms = float(np.sqrt(np.mean(np.square(samples))))
  audio_level = (AUDIO_SMOOTHING * current_rms) + (
      (1.0 - AUDIO_SMOOTHING) * audio_level
  )

  if audio_calibration_count < AUDIO_CALIBRATION_BLOCKS:
    audio_noise_floor = (
        (audio_noise_floor * audio_calibration_count) + audio_level
    ) / (audio_calibration_count + 1)
    audio_calibration_count += 1
    voice_detected = False
    return

  audio_dynamic_threshold = max(
      AUDIO_MIN_THRESHOLD,
      audio_noise_floor * AUDIO_NOISE_MULTIPLIER,
      VAD_ENERGY_THRESHOLD,
  )

  is_speech_frame = False
  if current_rms >= audio_dynamic_threshold:
    windowed = samples * np.hanning(len(samples))
    fft_spectrum = np.abs(np.fft.rfft(windowed))
    freqs = np.fft.rfftfreq(len(samples), d=1.0 / AUDIO_SAMPLE_RATE)
    speech_indices = np.where(
        (freqs >= VAD_SPEECH_FREQ_MIN) & (freqs <= VAD_SPEECH_FREQ_MAX)
    )[0]
    total_energy = np.sum(fft_spectrum) + 1e-9
    speech_energy = np.sum(fft_spectrum[speech_indices])
    if (speech_energy / total_energy) > VAD_SPEECH_RATIO_THRESHOLD:
      is_speech_frame = True

  _vad_vote_queue.append(is_speech_frame)
  voice_detected = sum(_vad_vote_queue) >= (VAD_CONFIRMATION_FRAMES // 2 + 1)


def start_audio_detection():
  if sd is None:
    raise RuntimeError("sounddevice package is not installed; microphone VAD is unavailable.")
  device_info = sd.query_devices(None, "input")
  if device_info["max_input_channels"] < 1:
    raise RuntimeError("No microphone input available.")

  stream = sd.InputStream(
      device=None,
      channels=1,
      samplerate=AUDIO_SAMPLE_RATE,
      blocksize=AUDIO_BLOCK_SIZE,
      dtype="float32",
      callback=audio_callback,
  )
  stream.start()
  return stream


# ====================================================================
# VIDEO INGESTION HELPERS
# ====================================================================
def fit_youtube_frame(frame: np.ndarray) -> np.ndarray:
  target_w, target_h = YOUTUBE_DISPLAY_WIDTH, YOUTUBE_DISPLAY_HEIGHT
  frame_h, frame_w = frame.shape[:2]
  if frame_w <= 0 or frame_h <= 0:
    return frame
  scale = min(target_w / frame_w, target_h / frame_h)
  new_w, new_h = max(1, int(frame_w * scale)), max(1, int(frame_h * scale))
  resized = cv2.resize(frame, (new_w, new_h), interpolation=cv2.INTER_AREA)
  canvas = np.zeros((target_h, target_w, 3), dtype=resized.dtype)
  x_off, y_off = (target_w - new_w) // 2, (target_h - new_h) // 2
  canvas[y_off : y_off + new_h, x_off : x_off + new_w] = resized
  return canvas


def resolve_youtube_source(
    url: str, output_path: str = YOUTUBE_OUTPUT
) -> Optional[str]:
  local_files = list(Path(".").glob("*wcQH0vbHbXY*.mp4")) + [
      p for p in [Path(output_path)] if p.exists()
  ]
  for f in local_files:
    if f.exists() and f.stat().st_size > 1000:
      return str(f.resolve())
  if yt_dlp is None:
    return None
  try:
    with yt_dlp.YoutubeDL(
        {"format": "best[ext=mp4]/best", "outtmpl": output_path, "quiet": True}
    ) as ydl:
      ydl.download([url])
    if Path(output_path).exists():
      return str(Path(output_path).resolve())
  except Exception as e:
    print(f"[YOUTUBE ERROR] {e}")
  return None


# ====================================================================
# 1. ROBUST HAND MODEL INGESTION & MEDIAPIPE TASKS ANALYZER
# ====================================================================
HAND_TASK_DOWNLOAD_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"


def ensure_hand_model_task() -> Optional[bytes]:
  """Locates or downloads hand_landmarker.task and loads bytes into memory buffer."""
  target = BASE_DIR / "hand_landmarker.task"
  if not target.exists():
    target = Path("hand_landmarker.task")

  # Full bundle is ~7.46 MB; anything under 6.0 MB is corrupt or truncated
  if not target.exists() or target.stat().st_size < 6_000_000:
    print(f"[DOWNLOAD] Incomplete hand model found. Downloading official 7.46 MB bundle to {target}...")
    try:
      req = urllib.request.Request(HAND_TASK_DOWNLOAD_URL, headers={"User-Agent": "Mozilla/5.0"})
      with urllib.request.urlopen(req, timeout=30) as resp, open(target, "wb") as f_out:
        f_out.write(resp.read())
      print(f"[DOWNLOAD COMPLETE] hand_landmarker.task saved ({target.stat().st_size / (1024*1024):.2f} MB).")
    except Exception as e:
      print(f"[DOWNLOAD ERROR] Could not download hand_landmarker.task: {e}")

  if target.exists() and target.stat().st_size >= 6_000_000:
    try:
      with open(target, "rb") as f:
        return f.read()
    except Exception as e:
      print(f"[READ ERROR] Could not read hand_landmarker.task: {e}")
  return None


HAND_CONNECTIONS = [
    (0, 1), (1, 2), (2, 3), (3, 4),        # Thumb
    (0, 5), (5, 6), (6, 7), (7, 8),        # Index
    (5, 9), (9, 10), (10, 11), (11, 12),    # Middle
    (9, 13), (13, 14), (14, 15), (15, 16),  # Ring
    (13, 17), (17, 18), (18, 19), (19, 20), # Pinky
    (0, 17),                                # Palm Base
]

FACE_MESH_CONTOURS = [
    (10, 338), (338, 297), (297, 332), (332, 284), (284, 251), (251, 389),
    (389, 356), (356, 454), (454, 323), (323, 361), (361, 288), (288, 397),
    (397, 365), (365, 379), (379, 378), (378, 400), (400, 377), (377, 152),
    (152, 148), (148, 176), (176, 149), (149, 150), (150, 136), (136, 172),
    (172, 58), (58, 132), (132, 93), (93, 234), (234, 127), (127, 162),
    (162, 21), (21, 54), (54, 103), (103, 67), (67, 109), (109, 10),
    (61, 146), (146, 91), (91, 181), (181, 84), (84, 17), (17, 314),
    (314, 405), (405, 321), (321, 375), (375, 291), (61, 185), (185, 40),
    (40, 39), (39, 37), (37, 0), (0, 267), (267, 269), (269, 270),
    (270, 409), (409, 291)
]


class TasksHandAnalyzer:
  """MediaPipe Tasks HandLandmarker operating in IMAGE mode via memory buffer."""

  def __init__(self):
    self.landmarker = None
    model_bytes = ensure_hand_model_task()

    if model_bytes is not None:
      try:
        base_opts = python.BaseOptions(model_asset_buffer=model_bytes)
        options = vision.HandLandmarkerOptions(
            base_options=base_opts,
            running_mode=vision.RunningMode.IMAGE,  # Immune to timestamp jumps
            num_hands=MAX_NUM_HANDS,
            min_hand_detection_confidence=0.18,     # High recall for palm and partial hands
            min_hand_presence_confidence=0.18,
            min_tracking_confidence=0.18,
        )
        self.landmarker = vision.HandLandmarker.create_from_options(options)
        print("[INIT] MediaPipe HandLandmarker Tasks active in memory buffer (IMAGE mode).")
      except Exception as e:
        print(f"[ERROR] Could not initialize HandLandmarker Tasks: {e}")
    else:
      print("[FATAL ERROR] hand_landmarker.task bytes could not be loaded.")

  def detect(self, rgb_contiguous: np.ndarray) -> List[Dict[str, Any]]:
    hands_data = []
    if not self.landmarker:
      return hands_data

    try:
      mp_hand_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_contiguous)
      res = self.landmarker.detect(mp_hand_image)
      if res and res.hand_landmarks:
        for idx, lms in enumerate(res.hand_landmarks):
          handedness = "Right"
          conf = 0.88
          if idx < len(res.handedness) and res.handedness[idx]:
            cat = res.handedness[idx][0]
            handedness = cat.category_name or cat.display_name or "Hand"
            conf = float(cat.score)
          hands_data.append({
              "landmarks": lms,
              "handedness": handedness,
              "confidence": conf,
          })
    except Exception as err:
      print(f"[HAND DETECT ERROR] {err}")

    return hands_data

  def analyze_gestures(self, hand_info: Dict[str, Any]) -> Tuple[str, bool, str, float]:
    lms = hand_info["landmarks"]

    def dist(i, j):
      return math.hypot(lms[i].x - lms[j].x, lms[i].y - lms[j].y)

    palm_scale = max(0.001, dist(0, 9))
    thumb_ext = dist(4, 2) / (palm_scale * 0.75) > 1.0
    index_ext = (dist(8, 0) / dist(6, 0)) > HAND_FINGER_EXTENSION_THRESHOLD
    middle_ext = (dist(12, 0) / dist(10, 0)) > HAND_FINGER_EXTENSION_THRESHOLD
    ring_ext = (dist(16, 0) / dist(14, 0)) > HAND_FINGER_EXTENSION_THRESHOLD
    pinky_ext = (dist(20, 0) / dist(18, 0)) > HAND_FINGER_EXTENSION_THRESHOLD

    # Pinch / Pen Grip (Thumb tip 4 close to index tip 8 or middle tip 12)
    pinch_dist = min(dist(4, 8), dist(4, 12))
    is_pinch = pinch_dist < (palm_scale * 0.40)

    extended_count = sum([index_ext, middle_ext, ring_ext, pinky_ext])
    is_pointing = False
    pointing_direction = "None"
    pointing_score = 0.0

    if index_ext and not middle_ext and not ring_ext and not pinky_ext:
      is_pointing = True
      dx = lms[8].x - lms[5].x
      dy = lms[8].y - lms[5].y
      pointing_score = min(1.0, math.hypot(dx, dy) / palm_scale)
      if dy < -0.06:
        pointing_direction = "Up / Screen"
      elif dy > 0.06:
        pointing_direction = "Down / Desk"
      elif dx > 0.05:
        pointing_direction = "Right"
      elif dx < -0.05:
        pointing_direction = "Left"
      else:
        pointing_direction = "Forward"

    if is_pointing:
      gesture = f"Index Pointing ({pointing_direction})"
    elif is_pinch:
      gesture = "Pen / Pinch Grip"
    elif extended_count >= 4 and thumb_ext:
      gesture = "Open Palm"
    elif extended_count == 0:
      gesture = "Closed Fist"
    elif extended_count >= 2:
      gesture = f"Multi-Finger Extended ({extended_count})"
    else:
      gesture = "Neutral / Resting"

    return gesture, is_pointing, pointing_direction, pointing_score

  def close(self):
    if self.landmarker:
      try:
        self.landmarker.close()
      except Exception:
        pass


# ====================================================================
# 2. ACTIVITY LIFECYCLE, DURATION & COMBINED EVENT TRACKER
# ====================================================================
def format_seconds_hhmmss(seconds: float) -> str:
  secs = max(0, int(seconds))
  hrs = secs // 3600
  mins = (secs % 3600) // 60
  rem_secs = secs % 60
  return f"{hrs:02d}:{mins:02d}:{rem_secs:02d}"


class ActivitySession:

  def __init__(self, event_id: str, name: str, category: str, start_mono: float, start_wall: str):
    self.event_id = event_id
    self.name = name
    self.category = category
    self.start_mono = start_mono
    self.start_wall = start_wall
    self.last_active_mono = start_mono
    self.end_wall = ""
    self.duration_sec = 0.0
    self.status = "Ongoing"

  def elapsed(self, current_mono: float) -> float:
    return current_mono - self.start_mono

  def close(self, current_mono: float, end_wall: str):
    self.duration_sec = round(current_mono - self.start_mono, 2)
    self.end_wall = end_wall
    self.status = "Completed"


class ComprehensiveActivityTracker:
  """Tracks activity sessions with monotonic timers and wall-clock timestamps."""

  def __init__(self, grace_period_sec: float = 0.8):
    self.grace_period_sec = grace_period_sec
    self.active_sessions: Dict[str, ActivitySession] = {}
    self.completed_history: List[Dict[str, Any]] = []
    self.counter = 0

  def _gen_id(self, prefix: str) -> str:
    self.counter += 1
    return f"{prefix}_{self.counter:04d}"

  def update(
      self, current_active_dict: Dict[str, str], current_mono: float
  ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    current_wall = datetime.now().strftime("%H:%M:%S")

    # 1. Update continuing or initialize new activities
    for name, cat in current_active_dict.items():
      if name in self.active_sessions:
        self.active_sessions[name].last_active_mono = current_mono
      else:
        ev_id = self._gen_id(cat[:3].upper())
        self.active_sessions[name] = ActivitySession(
            ev_id, name, cat, current_mono, current_wall
        )

    # 2. Conclude ended activities exceeding grace period
    to_delete = []
    for name, session in self.active_sessions.items():
      if name not in current_active_dict:
        if (current_mono - session.last_active_mono) >= self.grace_period_sec:
          session.close(session.last_active_mono, current_wall)
          if session.duration_sec >= 1.0:
            self.completed_history.append({
                "id": session.event_id,
                "name": session.name,
                "cat": session.category,
                "start": session.start_wall,
                "end": session.end_wall,
                "dur": session.duration_sec,
                "dur_fmt": f"{int(session.duration_sec)} sec",
            })
            if len(self.completed_history) > 25:
              self.completed_history.pop(0)
          to_delete.append(name)

    for k in to_delete:
      del self.active_sessions[k]

    individual_live = []
    combined_live = []

    for name, session in self.active_sessions.items():
      elapsed = session.elapsed(current_mono)
      item = {
          "id": session.event_id,
          "name": session.name,
          "cat": session.category,
          "start": session.start_wall,
          "dur": elapsed,
          "dur_fmt": format_seconds_hhmmss(elapsed),
          "status": "Ongoing",
      }
      if session.category == "Combined":
        combined_live.append(item)
      else:
        individual_live.append(item)

    return individual_live, combined_live, self.completed_history


# ====================================================================
# 3. SPATIAL DESK & STATIONERY / PEN KINEMATIC DETECTOR
# ====================================================================
def detect_pen_and_stationery_candidates(
    frame: np.ndarray,
    hands_data: List[Dict[str, Any]],
    desk_boundary_y: float,
    frame_w: int,
    frame_h: int,
) -> List[Tuple[str, float, List[float]]]:
  """Detects pens, pencils, and desk markers using hand-grip heuristics and contour saliency."""
  detected = []
  gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

  for h_info in hands_data:
    lms = h_info["landmarks"]
    p_thumb = (int(lms[4].x * frame_w), int(lms[4].y * frame_h))
    p_index = (int(lms[8].x * frame_w), int(lms[8].y * frame_h))
    p_middle = (int(lms[12].x * frame_w), int(lms[12].y * frame_h))

    pinch_dist = min(math.hypot(p_thumb[0] - p_index[0], p_thumb[1] - p_index[1]),
                     math.hypot(p_thumb[0] - p_middle[0], p_thumb[1] - p_middle[1]))

    # If fingers are pinched in a writing grasp
    if pinch_dist < (frame_w * 0.05):
      rx1 = max(0, min(p_thumb[0], p_index[0]) - 35)
      ry1 = max(0, min(p_thumb[1], p_index[1]) - 20)
      rx2 = min(frame_w, max(p_thumb[0], p_index[0]) + 45)
      ry2 = min(frame_h, max(p_thumb[1], p_index[1]) + 65)

      if (rx2 - rx1) > 20 and (ry2 - ry1) > 20:
        roi = gray[ry1:ry2, rx1:rx2]
        edges = cv2.Canny(roi, 50, 150)
        contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        for cnt in contours:
          if len(cnt) >= 5:
            (cx, cy), (w_box, h_box), angle = cv2.minAreaRect(cnt)
            length = max(w_box, h_box)
            width = max(1.0, min(w_box, h_box))
            aspect_ratio = length / width

            if aspect_ratio >= 2.6 and 18 <= length <= 180 and width <= 24:
              detected.append(("pen", 0.72, [float(rx1 + cx - length / 2),
                                             float(ry1 + cy - width / 2),
                                             float(rx1 + cx + length / 2),
                                             float(ry1 + cy + width / 2)]))
              break

  return detected


def analyze_desk_environment(
    detected_boxes: List[Tuple[str, float, List[float]]],
    frame_height: int,
    elbow_y_norm: Optional[float],
) -> Tuple[List[Dict[str, Any]], bool, float]:
  desk_boundary_y = (
      (elbow_y_norm * frame_height)
      if elbow_y_norm
      else (frame_height * DESK_ZONE_Y_START_RATIO)
  )
  desk_area_visible = (desk_boundary_y / frame_height) < 0.90

  categorized = []
  for class_name, conf, box in detected_boxes:
    name_lower = class_name.lower().strip()
    x1, y1, x2, y2 = box
    in_desk = y2 >= desk_boundary_y
    categorized.append({
        "class": name_lower,
        "conf": conf,
        "box": box,
        "in_desk_zone": in_desk,
        "is_stationery": name_lower in ENVIRONMENTAL_STATIONERY or "pen" in name_lower,
        "is_restricted": name_lower in RESTRICTED_OBJECTS,
    })
  return categorized, desk_area_visible, desk_boundary_y


def evaluate_hand_object_holding(
    categorized_objects: List[Dict[str, Any]],
    hands_data: List[Dict[str, Any]],
    frame_w: int,
    frame_h: int,
) -> Dict[str, Dict[str, Any]]:
  """Identifies objects held or directly manipulated by candidate hands."""
  holding_dict = {}

  for obj in categorized_objects:
    x1, y1, x2, y2 = obj["box"]
    c_name = obj["class"]
    is_held = False
    holding_hand = "Unknown"

    for h_info in hands_data:
      lms = h_info["landmarks"]
      for pt_idx in [8, 4, 0, 12]:
        px, py = lms[pt_idx].x * frame_w, lms[pt_idx].y * frame_h
        dx = max(0, max(x1 - px, px - x2))
        dy = max(0, max(y1 - py, py - y2))
        if math.hypot(dx, dy) < (frame_w * HAND_OBJECT_INTERACTION_PROXIMITY_RATIO):
          is_held = True
          holding_hand = h_info["handedness"]
          break
      if is_held:
        break

    if is_held:
      label_key = f"{c_name.title()} Holding"
      holding_dict[label_key] = {
          "object": c_name.title(),
          "hand": holding_hand,
          "box": obj["box"],
      }

  return holding_dict


# ====================================================================
# 4. POSE, EYE GAZE & POSTURE CALCULATIONS
# ====================================================================
def analyze_upper_body(landmarks, reference_x: float) -> Tuple[str, float, float]:
  left_sh, right_sh = landmarks[11], landmarks[12]
  if left_sh.visibility < SHOULDER_VISIBILITY_THRESHOLD or right_sh.visibility < SHOULDER_VISIBILITY_THRESHOLD:
    return "Unknown", 0.0, 0.0
  sh_center_x = (left_sh.x + right_sh.x) / 2.0
  sh_width = abs(right_sh.x - left_sh.x)
  if sh_width < MIN_SHOULDER_WIDTH:
    return "Unknown", 0.0, 0.0
  shift = (sh_center_x - reference_x) / max(0.01, sh_width)
  direction = "Left" if shift < -BODY_HORIZONTAL_THRESHOLD else ("Right" if shift > BODY_HORIZONTAL_THRESHOLD else "Center")
  return direction, round(float(shift), 4), round(float(sh_width), 4)


def analyze_posture(landmarks) -> Tuple[str, float, bool]:
  left_sh, right_sh = landmarks[11], landmarks[12]
  if left_sh.visibility < SHOULDER_VISIBILITY_THRESHOLD or right_sh.visibility < SHOULDER_VISIBILITY_THRESHOLD:
    return "Unknown", 0.0, False
  dx, dy = right_sh.x - left_sh.x, right_sh.y - left_sh.y
  if abs(dx) < MIN_DX_FOR_TILT:
    return "Unknown", 0.0, False

  tilt = abs(math.degrees(math.atan2(abs(dy), abs(dx))))
  is_significant = tilt >= POSTURE_SIGNIFICANT_LEANING_THRESHOLD

  if tilt < POSTURE_MINOR_LEANING_THRESHOLD:
    label = "Balanced"
  elif tilt < POSTURE_SIGNIFICANT_LEANING_THRESHOLD:
    label = "Minor Leaning (Left)" if left_sh.y > right_sh.y else "Minor Leaning (Right)"
  else:
    label = "Significant Leaning (Left)" if left_sh.y > right_sh.y else "Significant Leaning (Right)"
  return label, round(float(tilt), 2), is_significant


def analyze_face_and_pose(face_landmarks) -> Tuple[str, str, float, float]:
  nose = face_landmarks[1]
  left_eye, right_eye = face_landmarks[33], face_landmarks[263]
  eye_center_x = (left_eye.x + right_eye.x) / 2.0
  eye_dist = max(MIN_EYE_DISTANCE, abs(right_eye.x - left_eye.x))
  horiz_ratio = (nose.x - eye_center_x) / eye_dist
  mouth_y = (face_landmarks[61].y + face_landmarks[291].y) / 2.0
  eye_y = (left_eye.y + right_eye.y) / 2.0
  vert_ratio = (nose.y - eye_y) / max(0.001, mouth_y - eye_y)

  if horiz_ratio < -HEAD_HORIZONTAL_THRESHOLD:
    head_dir = "Left"
  elif horiz_ratio > HEAD_HORIZONTAL_THRESHOLD:
    head_dir = "Right"
  elif vert_ratio > HEAD_VERTICAL_DOWN_THRESHOLD:
    head_dir = "Down"
  elif vert_ratio < HEAD_VERTICAL_UP_THRESHOLD:
    head_dir = "Up"
  else:
    head_dir = "Forward"

  face_pos = "Left" if nose.x < FACE_POSITION_LEFT_THRESHOLD else ("Right" if nose.x > FACE_POSITION_RIGHT_THRESHOLD else "Center")
  return head_dir, face_pos, round(horiz_ratio, 3), round(vert_ratio, 3)


def analyze_eye_gaze(
    face_landmarks, smoothed_h: float = 0.50, smoothed_v: float = 0.50
) -> Tuple[str, float, float]:
  l_out, l_in = face_landmarks[33], face_landmarks[133]
  r_in, r_out = face_landmarks[362], face_landmarks[263]
  w_l = max(0.001, abs(l_in.x - l_out.x))
  w_r = max(0.001, abs(r_out.x - r_in.x))

  raw_h = (((face_landmarks[468].x - l_out.x) / w_l) + ((face_landmarks[473].x - r_in.x) / w_r)) / 2.0
  l_top, l_bot = face_landmarks[159], face_landmarks[145]
  r_top, r_bot = face_landmarks[386], face_landmarks[374]
  h_l = max(0.001, abs(l_bot.y - l_top.y))
  h_r = max(0.001, abs(r_bot.y - r_top.y))
  raw_v = (((face_landmarks[468].y - l_top.y) / h_l) + ((face_landmarks[473].y - r_top.y) / h_r)) / 2.0

  curr_h = (GAZE_SMOOTHING_FACTOR * raw_h) + ((1.0 - GAZE_SMOOTHING_FACTOR) * smoothed_h)
  curr_v = (GAZE_SMOOTHING_FACTOR * raw_v) + ((1.0 - GAZE_SMOOTHING_FACTOR) * smoothed_v)

  if curr_h < (0.5 - GAZE_HORIZONTAL_THRESHOLD):
    direction = "Left"
  elif curr_h > (0.5 + GAZE_HORIZONTAL_THRESHOLD):
    direction = "Right"
  elif curr_v < GAZE_VERTICAL_UP_THRESHOLD:
    direction = "Up"
  elif curr_v > GAZE_VERTICAL_DOWN_THRESHOLD:
    direction = "Down"
  else:
    direction = "Center"

  return direction, round(float(curr_h), 4), round(float(curr_v), 4)


def analyze_mouth_talking(face_landmarks, history: deque) -> Tuple[str, float]:
  w = max(0.001, math.hypot(face_landmarks[291].x - face_landmarks[61].x, face_landmarks[291].y - face_landmarks[61].y))
  opening = math.hypot(face_landmarks[14].x - face_landmarks[13].x, face_landmarks[14].y - face_landmarks[13].y) / w
  history.append(opening)
  if len(history) < 6:
    return "Checking", round(float(opening), 4)
  status = "Possible Talking" if (max(history) - min(history) > MOUTH_TALKING_VARIATION_THRESHOLD and sum(history) / len(history) > MOUTH_TALKING_AVG_THRESHOLD) else "Not Talking"
  return status, round(float(opening), 4)


# ====================================================================
# 5. FULL FACE MESH & DUAL-HAND SKELETON VISUALIZATION
# ====================================================================
def draw_full_landmarks(
    frame: np.ndarray,
    pose_landmarks,
    face_landmarks,
    hands_data: List[Dict[str, Any]],
):
  h, w = frame.shape[:2]

  # 1. Pose Arm Skeleton
  if pose_landmarks:
    lms = pose_landmarks[0]
    pts = {i: ((int(lms[i].x * w), int(lms[i].y * h)), lms[i].visibility) for i in [11, 12, 13, 14, 15, 16]}
    if pts[11][1] >= 0.4 and pts[13][1] >= 0.4:
      cv2.line(frame, pts[11][0], pts[13][0], COLOR_LEFT_ARM, 2)
    if pts[13][1] >= 0.4 and pts[15][1] >= 0.35:
      cv2.line(frame, pts[13][0], pts[15][0], COLOR_LEFT_ARM, 2)
    if pts[12][1] >= 0.4 and pts[14][1] >= 0.4:
      cv2.line(frame, pts[12][0], pts[14][0], COLOR_RIGHT_ARM, 2)
    if pts[14][1] >= 0.4 and pts[16][1] >= 0.35:
      cv2.line(frame, pts[14][0], pts[16][0], COLOR_RIGHT_ARM, 2)
    for i, (coord, vis) in pts.items():
      if vis >= 0.35:
        cv2.circle(frame, coord, 4, COLOR_LEFT_ARM if i in (11, 13, 15) else COLOR_RIGHT_ARM, -1)

  # 2. Complete Face Landmarks Mesh & Contours
  if face_landmarks:
    flm = face_landmarks[0]
    for p_idx1, p_idx2 in FACE_MESH_CONTOURS:
      p1 = (int(flm[p_idx1].x * w), int(flm[p_idx1].y * h))
      p2 = (int(flm[p_idx2].x * w), int(flm[p_idx2].y * h))
      cv2.line(frame, p1, p2, (180, 80, 140), 1)

    for idx in range(0, min(468, len(flm)), 2):
      pt = (int(flm[idx].x * w), int(flm[idx].y * h))
      cv2.circle(frame, pt, 1, COLOR_FACIAL_PTS, -1)

    for iris_idx in [468, 473]:
      if iris_idx < len(flm):
        ipt = (int(flm[iris_idx].x * w), int(flm[iris_idx].y * h))
        cv2.circle(frame, ipt, 3, COLOR_GAZE_PTS, -1)

  # 3. All 21 Landmarks on Both Hands with Floating Text Labels
  for h_info in hands_data:
    lms = h_info["landmarks"]
    is_left = h_info["handedness"] == "Left"
    h_col = COLOR_LEFT_HAND if is_left else COLOR_RIGHT_HAND

    # Joint connection segments
    for start_i, end_i in HAND_CONNECTIONS:
      p1 = (int(lms[start_i].x * w), int(lms[start_i].y * h))
      p2 = (int(lms[end_i].x * w), int(lms[end_i].y * h))
      cv2.line(frame, p1, p2, h_col, 2)

    # 21 Joint circles
    for i in range(21):
      px, py = int(lms[i].x * w), int(lms[i].y * h)
      if i in [4, 8, 12, 16, 20]:  # Tips
        cv2.circle(frame, (px, py), 5, (0, 0, 255) if i == 8 else (0, 255, 255), -1)
      else:
        cv2.circle(frame, (px, py), 3, h_col, -1)

    # Floating text banner directly over wrist
    wrist_px = int(lms[0].x * w)
    wrist_py = int(lms[0].y * h)
    label_txt = f"{h_info['handedness']} Hand ({h_info['confidence']:.2f})"
    cv2.putText(frame, label_txt, (max(10, wrist_px - 40), max(20, wrist_py - 12)),
                cv2.FONT_HERSHEY_SIMPLEX, 0.42, h_col, 1)


# ====================================================================
# 6. DEDICATED 9-SECTION SIDE MONITORING PANEL
# ====================================================================
def render_enhanced_side_panel(
    panel_height: int,
    session_id: str,
    frame_id: int,
    elapsed_time: float,
    fps: float,
    face_present: bool,
    head_dir: str,
    eye_gaze: str,
    gaze_score_h: float,
    gaze_score_v: float,
    hands_overview: Dict[str, Any],
    posture_str: str,
    shoulder_tilt: float,
    desk_area_visible: bool,
    active_held_objects: Dict[str, Any],
    voice_detected: bool,
    audio_level: float,
    mouth_status: str,
    active_window: str,
    screen_status: Dict[str, Any],
    individual_live: List[Dict[str, Any]],
    combined_live: List[Dict[str, Any]],
    completed_activities: List[Dict[str, Any]],
) -> np.ndarray:
  """Renders the comprehensive 9-section side monitoring panel."""
  panel = np.zeros((panel_height, SIDE_PANEL_WIDTH, 3), dtype=np.uint8)
  panel[:] = (18, 22, 28)

  # Header Bar
  cv2.rectangle(panel, (0, 0), (SIDE_PANEL_WIDTH, 34), (28, 34, 45), -1)
  cv2.putText(panel, "PROCTORED - ASSESSMENT AI MONITOR", (12, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.44, (0, 200, 255), 1)

  y = 48
  spacing = 14

  def put_sec(title: str):
    nonlocal y
    cv2.putText(panel, title.upper(), (10, y), cv2.FONT_HERSHEY_SIMPLEX, 0.34, (120, 215, 255), 1)
    cv2.line(panel, (10, y + 2), (SIDE_PANEL_WIDTH - 12, y + 2), (45, 55, 70), 1)
    y += spacing

  def put_row(label: str, val: str, color=(210, 215, 220)):
    nonlocal y
    cv2.putText(panel, f"{label}:", (14, y), cv2.FONT_HERSHEY_SIMPLEX, UI_FONT_SCALE, (150, 160, 175), UI_FONT_THICKNESS)
    cv2.putText(panel, str(val), (160, y), cv2.FONT_HERSHEY_SIMPLEX, UI_FONT_SCALE, color, UI_FONT_THICKNESS)
    y += spacing

  # SECTION 1: CANDIDATE & SESSION
  put_sec("1. Candidate & Session")
  put_row("Candidate ID", session_id, (255, 255, 255))
  put_row("Frame / Elapsed", f"#{frame_id} | {elapsed_time:.1f}s")
  put_row("Pipeline FPS", f"{fps:.1f} FPS", (0, 255, 0) if fps >= 18 else (0, 165, 255))
  y += 2

  # SECTION 2: FACE ORIENTATION & GAZE
  put_sec("2. Face Orientation & Gaze")
  put_row("Face Visibility", "Detected" if face_present else "Not Detected", (0, 255, 0) if face_present else (0, 0, 255))
  put_row("Head Orientation", head_dir)
  put_row("Eye Gaze Dir", eye_gaze, (0, 255, 0) if eye_gaze == "Center" else (0, 165, 255))
  put_row("Gaze Ratios", f"H:{gaze_score_h:.2f} | V:{gaze_score_v:.2f}")
  y += 2

  # SECTION 3: HAND & GESTURE TRACKING
  put_sec("3. Hand Landmarks & Gestures")
  l_det, r_det = hands_overview["left_detected"], hands_overview["right_detected"]
  put_row("Left Hand (21 pts)", f"{'Detected' if l_det else 'Not Detected'} ({hands_overview['left_conf']:.2f})", (0, 255, 0) if l_det else (150, 150, 150))
  put_row("Right Hand (21 pts)", f"{'Detected' if r_det else 'Not Detected'} ({hands_overview['right_conf']:.2f})", (0, 255, 0) if r_det else (150, 150, 150))
  put_row("Current Gesture", hands_overview["current_gesture"], (0, 255, 255))
  y += 2

  # SECTION 4: BODY POSTURE
  put_sec("4. Body Posture & Leaning")
  p_col = (0, 0, 255) if "Significant" in posture_str else ((0, 255, 255) if "Minor" in posture_str else (0, 255, 0))
  put_row("Current Posture", posture_str, p_col)
  put_row("Shoulder Tilt", f"{shoulder_tilt:.1f} deg", (220, 220, 220))
  y += 2

  # SECTION 5: CURRENTLY HELD OBJECTS
  put_sec("5. Held / Interacted Objects")
  if not active_held_objects:
    put_row("Object Holding", "No objects held", (150, 150, 150))
  else:
    for h_name, h_info in list(active_held_objects.items())[:3]:
      put_row(h_info["object"], f"Held by {h_info['hand']} Hand", (0, 255, 255) if h_info["object"].lower() in ENVIRONMENTAL_STATIONERY or "pen" in h_info["object"].lower() else (0, 0, 255))
  put_row("Desk Area Visibility", "Sufficient" if desk_area_visible else "Limited / Obscured", (0, 255, 0) if desk_area_visible else (0, 165, 255))
  y += 2

  # SECTION 6: AUDIO & SYSTEM
  put_sec("6. Audio & Desktop Monitoring")
  put_row("Microphone", "Voice Detected" if voice_detected else "Silent", (0, 0, 255) if voice_detected else (0, 255, 0))
  put_row("Audio RMS", f"{audio_level:.4f} | Mouth: {mouth_status}")
  put_row("Active Window", active_window[:20])
  put_row("Screen Captures", f"#{screen_status['total_captures']}")
  y += 2

  # SECTION 7: ACTIVE INDIVIDUAL ACTIVITIES & TIMERS
  put_sec("7. Active Activities (Live Timers)")
  if not individual_live:
    put_row("Status", "No active activity anomalies", (0, 255, 0))
  else:
    for act in individual_live[:MAX_HUD_EVENTS_DISPLAY]:
      cat_col = (0, 0, 255) if act["cat"] == "Restricted" else ((0, 200, 255) if act["cat"] == "Object" else (230, 230, 230))
      cv2.putText(panel, f"&bull; {act['name'][:22]}: {act['dur_fmt']}", (14, y), cv2.FONT_HERSHEY_SIMPLEX, 0.33, cat_col, 1)
      y += 13

  # SECTION 8: COMBINED MULTI-SIGNAL EVENTS
  y += 2
  put_sec("8. Combined Event Analysis (Multi-Signal)")
  if not combined_live:
    put_row("Combined Events", "None active", (0, 255, 0))
  else:
    for c_act in combined_live[:3]:
      cv2.putText(panel, f"&diams; {c_act['name'][:24]}: {c_act['dur_fmt']}", (14, y), cv2.FONT_HERSHEY_SIMPLEX, 0.33, (0, 165, 255), 1)
      y += 13

  # SECTION 9: RECENT COMPLETED ACTIVITIES
  if y < panel_height - 35:
    y += 2
    put_sec("9. Recent Completed Activities")
    if not completed_activities:
      put_row("History", "No completed activity records yet", (140, 145, 150))
    else:
      for rec in completed_activities[-MAX_EVENT_HISTORY_DISPLAY:]:
        if y >= panel_height - 10:
          break
        cv2.putText(panel, f"{rec['name'][:18]}: {rec['start']}->{rec['end']} ({rec['dur_fmt']})", (14, y), cv2.FONT_HERSHEY_SIMPLEX, 0.31, (160, 170, 180), 1)
        y += 12

  return panel


# ====================================================================
# MAIN APPLICATION LOOP
# ====================================================================
def main():
  print("==================================================")
  print("Starting PROCTORED Assessment AI Monitoring Pipeline")
  print("==================================================")

  # 1. Dual-Model YOLO Initialization (Custom + Base COCO)
  custom_model_candidates = [
      Path("weights/best.pt"),
      BASE_DIR / "weights" / "best.pt",
      Path("best.pt"),
      Path(MODEL_PATH_CUSTOM),
  ]
  custom_model = None
  for cand in custom_model_candidates:
    if cand.exists():
      print(f"[MODEL 1/2] Loading custom weights: {cand.resolve()}")
      try:
        custom_model = YOLO(str(cand.resolve()))
        break
      except Exception as e:
        print(f"[MODEL NOTE] Could not load custom model: {e}")

  base_model_candidates = [
      Path(MODEL_PATH),
      BASE_DIR / MODEL_PATH,
      Path(MODEL_PATH_FALLBACK),
      BASE_DIR / MODEL_PATH_FALLBACK,
  ]
  base_model = None
  for cand in base_model_candidates:
    if cand.exists():
      print(f"[MODEL 2/2] Loading base COCO model: {cand.resolve()}")
      try:
        base_model = YOLO(str(cand.resolve()))
        break
      except Exception as e:
        print(f"[MODEL NOTE] Could not load base weights: {e}")

  if base_model is None:
    print("[MODEL] Initializing base yolov8n.pt for physical objects...")
    base_model = YOLO("yolov8n.pt")

  # 2. MediaPipe Landmarks (Tasks API)
  pose_landmarker = vision.PoseLandmarker.create_from_options(
      vision.PoseLandmarkerOptions(
          base_options=python.BaseOptions(model_asset_path=POSE_MODEL_PATH),
          running_mode=vision.RunningMode.VIDEO,
          num_poses=1,
      )
  )

  face_landmarker = vision.FaceLandmarker.create_from_options(
      vision.FaceLandmarkerOptions(
          base_options=python.BaseOptions(model_asset_path=FACE_MODEL_PATH),
          running_mode=vision.RunningMode.VIDEO,
          num_faces=1,
      )
  )

  hand_analyzer = TasksHandAnalyzer()

  # 3. Input Stream Selection (Webcam, Pre-recorded, YouTube Shorts)
  print("\nSelect video input:")
  print("1. Pre-recorded video")
  print("2. Webcam")
  print("3. YouTube video / Shorts")
  choice = input("Enter choice (1/2/3): ").strip()

  input_type = "video"
  if choice == "2":
    input_type = "webcam"
    input_source = WEBCAM_INDEX
    video = cv2.VideoCapture(input_source, cv2.CAP_DSHOW)
    if not video.isOpened():
      video = cv2.VideoCapture(input_source)
  elif choice == "3":
    input_type = "youtube"
    yt_input = input(
        f"Enter YouTube URL [Enter for default: {DEFAULT_YOUTUBE_FALLBACK_URL}]: "
    ).strip()
    target_url = yt_input if yt_input else DEFAULT_YOUTUBE_FALLBACK_URL
    resolved = resolve_youtube_source(target_url, YOUTUBE_OUTPUT)
    if not resolved:
      print("[ERROR] Could not resolve YouTube video source.")
      return
    input_source = resolved
    video = cv2.VideoCapture(input_source)
  else:
    input_type = "video"
    input_source = VIDEO_PATH
    video = cv2.VideoCapture(input_source)

  if not video.isOpened():
    print(f"[ERROR] Could not open video source: {input_source}")
    return

  source_fps = video.get(cv2.CAP_PROP_FPS)
  if source_fps <= 0 or math.isnan(source_fps):
    source_fps = DEFAULT_FALLBACK_FPS

  is_live_webcam = input_type == "webcam"

  session_id = (
      input("\nEnter Candidate / Session ID (e.g., candidate_01): ").strip()
      or DEFAULT_STUDENT_ID
  )
  print(f"[SETUP] Logs and evidence configured for session: {session_id}")

  desktop_monitor = DesktopMonitor(session_id=session_id)
  desktop_monitor.start()

  audio_stream = None
  try:
    audio_stream = start_audio_detection()
    print("[AUDIO] Real-time Voice Activity Detection active.")
  except Exception as a_err:
    print(f"[AUDIO WARNING] Microphone stream unavailable: {a_err}")

  # 4. Activity & State Tracking Engines
  mouth_history = deque(maxlen=MOUTH_HISTORY_LEN)
  activity_tracker = ComprehensiveActivityTracker(grace_period_sec=0.8)

  smoothed_gaze_h, smoothed_gaze_v = 0.50, 0.50
  reference_shoulder_x = None

  frame_id = 0
  start_mono = time.monotonic()
  start_wall = time.time()
  prev_video_ts_ms = -1

  has_gui = True
  try:
    cv2.namedWindow(WINDOW_NAME, cv2.WINDOW_NORMAL)
  except cv2.error:
    has_gui = False

  try:
    while True:
      frame_start_t = time.perf_counter()
      success, frame = video.read()
      if not success:
        print("[INFO] Stream playback completed.")
        break

      frame_id += 1
      current_mono = time.monotonic()
      current_wall_time = time.time()

      video_rel_time = (
          (current_wall_time - start_wall)
          if is_live_webcam
          else ((frame_id - 1) / source_fps)
      )
      frame_h, frame_w = frame.shape[:2]

      # ----------------------------------------------------
      # A. Dual-Model Parallel YOLO Inference (Resolution 480 for 20+ FPS)
      # ----------------------------------------------------
      t_yolo = time.perf_counter()
      raw_yolo_boxes = []

      # Run Custom Model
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

      # Run Base Model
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

      yolo_ms = (time.perf_counter() - t_yolo) * 1000.0

      # ----------------------------------------------------
      # B. MediaPipe Ingestion (Pose & Face in VIDEO mode, Hands in IMAGE mode)
      # ----------------------------------------------------
      rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
      rgb_contiguous = np.ascontiguousarray(rgb_frame)

      video_ts_ms = max(int(video_rel_time * 1000), prev_video_ts_ms + 1)
      prev_video_ts_ms = video_ts_ms

      mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_contiguous)
      pose_result = pose_landmarker.detect_for_video(mp_image, video_ts_ms)
      face_result = face_landmarker.detect_for_video(mp_image, video_ts_ms)

      # Hand Detection via Image Mode on Contiguous Buffer (Zero Timestamp Dropout)
      hands_data = hand_analyzer.detect(rgb_contiguous)

      pose_present = bool(pose_result.pose_landmarks)
      face_present = bool(face_result.face_landmarks)

      # Extract Pose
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

      # Extract Face & Gaze
      head_dir, face_pos = "No Face", "No Face"
      eye_gaze = "No Face"
      gaze_score_h, gaze_score_v = 0.50, 0.50
      mouth_status = "No Face"

      if face_present:
        face_lms = face_result.face_landmarks[0]
        head_dir, face_pos, _, _ = analyze_face_and_pose(face_lms)
        eye_gaze, gaze_score_h, gaze_score_v = analyze_eye_gaze(face_lms, smoothed_gaze_h, smoothed_gaze_v)
        smoothed_gaze_h, smoothed_gaze_v = gaze_score_h, gaze_score_v
        mouth_status, _ = analyze_mouth_talking(face_lms, mouth_history)

      # Extract Hand Gestures
      hands_overview = {
          "left_detected": False,
          "right_detected": False,
          "left_conf": 0.0,
          "right_conf": 0.0,
          "current_gesture": "None",
          "is_pointing": False,
          "pointing_direction": "None",
      }

      hands_near_face = False
      for h_info in hands_data:
        is_left = h_info["handedness"] == "Left"
        if is_left:
          hands_overview["left_detected"] = True
          hands_overview["left_conf"] = h_info["confidence"]
        else:
          hands_overview["right_detected"] = True
          hands_overview["right_conf"] = h_info["confidence"]

        gesture_name, is_point, point_dir, point_score = hand_analyzer.analyze_gestures(h_info)
        hands_overview["current_gesture"] = gesture_name
        if is_point:
          hands_overview["is_pointing"] = True
          hands_overview["pointing_direction"] = point_dir

        if face_present:
          nose_lms = face_result.face_landmarks[0][1]
          if math.hypot(h_info["landmarks"][0].x - nose_lms.x, h_info["landmarks"][0].y - nose_lms.y) < HAND_FACE_PROXIMITY_RATIO:
            hands_near_face = True

      # ----------------------------------------------------
      # C. Desk Environment & Stationery/Pen Kinematic Detector
      # ----------------------------------------------------
      pen_candidates = detect_pen_and_stationery_candidates(
          frame, hands_data,
          elbow_y_norm * frame_h if elbow_y_norm else frame_h * 0.55,
          frame_w, frame_h
      )
      all_object_candidates = raw_yolo_boxes + pen_candidates

      categorized_objects, desk_area_visible, desk_boundary_y = analyze_desk_environment(all_object_candidates, frame_h, elbow_y_norm)
      active_held_objects = evaluate_hand_object_holding(categorized_objects, hands_data, frame_w, frame_h)

      # ----------------------------------------------------
      # D. Real-Time Activity Tracking Engine (Individual + Combined)
      # ----------------------------------------------------
      current_activities_dict = {}

      # 1. Object Holding Activities
      for h_label, h_info in active_held_objects.items():
        is_restr = h_info["object"].lower() in RESTRICTED_OBJECTS
        current_activities_dict[f"{h_info['object']} Holding"] = "Restricted" if is_restr else "Object"

      # 2. Gaze / Looking Away Activities
      if face_present:
        if eye_gaze in ["Left", "Right", "Up", "Down"]:
          current_activities_dict[f"Looking {eye_gaze}"] = "Gaze"
        if head_dir in ["Left", "Right", "Down", "Up"]:
          current_activities_dict[f"Head Turned {head_dir}"] = "Gaze"

      # 3. Posture Leaning Activities
      if is_significant_lean:
        current_activities_dict[f"Posture Leaning ({posture})"] = "Posture"

      # 4. Hand Gesture Activities
      if hands_overview["is_pointing"]:
        current_activities_dict[f"Pointing ({hands_overview['pointing_direction']})"] = "Gesture"
      elif hands_overview["current_gesture"] in ["Open Palm", "Closed Fist", "Pen / Pinch Grip"]:
        current_activities_dict[hands_overview["current_gesture"]] = "Gesture"

      if hands_near_face:
        current_activities_dict["Hand Near Face"] = "Gesture"

      # 5. Audio Activity
      if voice_detected:
        current_activities_dict["Voice Activity"] = "Audio"

      # 6. COMBINED MULTI-SIGNAL EVENTS
      # A. Exam Writing / Note-Taking
      if (eye_gaze == "Down" or head_dir == "Down") and (active_held_objects or hands_overview["current_gesture"] == "Pen / Pinch Grip"):
        current_activities_dict["Exam Writing / Note-Taking"] = "Combined"

      # B. Suspicious Oral Communication
      if voice_detected and (head_dir in ["Left", "Right"] or eye_gaze in ["Left", "Right"]):
        current_activities_dict["Suspicious Oral Communication"] = "Combined"

      # C. Active Contraband Handling
      if any(h["object"].lower() in RESTRICTED_OBJECTS for h in active_held_objects.values()):
        current_activities_dict["Active Contraband Handling"] = "Combined"

      # Update All Activities
      individual_live, combined_live, completed_activities = activity_tracker.update(current_activities_dict, current_mono)

      # ----------------------------------------------------
      # E. Synthesize Policy Events for Capture / Logging
      # ----------------------------------------------------
      active_policy_events = []
      for act in individual_live + combined_live:
        if ("Holding" in act["name"] and any(r in act["name"].lower() for r in RESTRICTED_OBJECTS)) or "Contraband" in act["name"]:
          active_policy_events.append("Prohibited Item Detected")
        elif "Holding" in act["name"] or "Writing" in act["name"]:
          active_policy_events.append("Hand-Object Interaction")
        elif "Pointing" in act["name"]:
          active_policy_events.append("Index Finger Pointing")
        elif "Looking" in act["name"]:
          active_policy_events.append("Looking Away")
        elif "Voice" in act["name"]:
          active_policy_events.append("Voice Detected")
        elif "Leaning" in act["name"]:
          active_policy_events.append("Significant Leaning")

      for sys_ev in desktop_monitor.get_events():
        active_policy_events.append(sys_ev)

      # ----------------------------------------------------
      # F. Visual Annotations on Camera Frame (Unobstructed)
      # ----------------------------------------------------
      annotated_cam = frame.copy()

      draw_full_landmarks(
          annotated_cam,
          pose_result.pose_landmarks if pose_present else None,
          face_result.face_landmarks if face_present else None,
          hands_data,
      )

      # Desk boundary line
      cv2.line(annotated_cam, (0, int(desk_boundary_y)), (frame_w, int(desk_boundary_y)), COLOR_DESK_LINE, 1)
      cv2.putText(annotated_cam, "DESK HORIZON", (frame_w - 120, int(desk_boundary_y) - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.36, COLOR_DESK_LINE, 1)

      # Only draw objects when actively detected with live duration tag
      for obj in categorized_objects:
        x1, y1, x2, y2 = map(int, obj["box"])
        c_name = obj["class"].title()
        is_restr = obj.get("is_restricted", False)
        box_col = (0, 0, 255) if is_restr else (0, 255, 255)

        holding_tag = ""
        for act in individual_live:
          if c_name in act["name"]:
            holding_tag = f" [HELD: {act['dur_fmt']}]"
            box_col = (0, 165, 255)
            break

        cv2.rectangle(annotated_cam, (x1, y1), (x2, y2), box_col, 2)
        cv2.putText(annotated_cam, f"{c_name} ({obj['conf']:.2f}){holding_tag}", (x1, max(16, y1 - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.38, box_col, 1)

      # Live System Clock pinned in top-left
      cv2.rectangle(annotated_cam, (10, 10), (220, 36), (15, 18, 24), -1)
      cv2.rectangle(annotated_cam, (10, 10), (220, 36), (60, 70, 85), 1)
      cv2.putText(annotated_cam, datetime.now().strftime("%Y-%m-%d  %H:%M:%S"), (18, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 255, 0), 1)

      # ----------------------------------------------------
      # G. Evidence Logging & Triggering
      # ----------------------------------------------------
      loop_fps = 1000.0 / max(1.0, (time.perf_counter() - frame_start_t) * 1000.0)
      current_window = desktop_monitor.get_current_window()
      screen_status = desktop_monitor.get_capture_status()

      frame_info = {
          "frame_id": frame_id,
          "video_timestamp": f"{video_rel_time:.2f}",
          "fps": f"{loop_fps:.1f}",
          "head_direction": head_dir,
          "eye_gaze": eye_gaze,
          "posture": posture,
          "voice_detected": voice_detected,
          "active_gesture": hands_overview["current_gesture"],
          "active_window": current_window,
      }

      if CAPTURE_ENABLED:
        event_durations = global_event_manager.process_events(
            current_events=active_policy_events,
            current_time=current_wall_time,
            frame_info=frame_info,
            cv_frame=annotated_cam,
            student_id="student",
            session_name=session_id,
        )

      global_telemetry_logger.log_frame({
          "timestamp": datetime.now().isoformat(timespec="milliseconds"),
          "student_id": "student",
          "session_name": session_id,
          "frame_id": frame_id,
          "video_time_sec": round(video_rel_time, 3),
          "performance": {
              "fps": round(loop_fps, 1),
              "yolo_ms": round(yolo_ms, 2),
          },
          "live_individual": [a["name"] for a in individual_live],
          "live_combined": [a["name"] for a in combined_live],
          "active_events": active_policy_events,
      })

      # ----------------------------------------------------
      # H. Side-by-Side Dual-Canvas Assembly
      # ----------------------------------------------------
      side_panel = render_enhanced_side_panel(
          panel_height=frame_h,
          session_id=session_id,
          frame_id=frame_id,
          elapsed_time=video_rel_time,
          fps=loop_fps,
          face_present=face_present,
          head_dir=head_dir,
          eye_gaze=eye_gaze,
          gaze_score_h=gaze_score_h,
          gaze_score_v=gaze_score_v,
          hands_overview=hands_overview,
          posture_str=posture,
          shoulder_tilt=shoulder_tilt_deg,
          desk_area_visible=desk_area_visible,
          active_held_objects=active_held_objects,
          voice_detected=voice_detected,
          audio_level=audio_level,
          mouth_status=mouth_status,
          active_window=current_window,
          screen_status=screen_status,
          individual_live=individual_live,
          combined_live=combined_live,
          completed_activities=completed_activities,
      )

      combined_canvas = np.hstack((annotated_cam, side_panel))

      if has_gui:
        if input_type == "youtube":
          display_frame = fit_youtube_frame(combined_canvas)
        else:
          display_frame = combined_canvas
        cv2.imshow(WINDOW_NAME, display_frame)
        wait_ms = 1 if is_live_webcam else max(1, int(1000 / source_fps) - 8)
        if cv2.waitKey(wait_ms) & 0xFF == ord("q"):
          break
      else:
        time.sleep(HEADLESS_LOOP_SLEEP)

  finally:
    desktop_monitor.stop()
    if audio_stream:
      audio_stream.stop()
      audio_stream.close()
    global_telemetry_logger.close()
    video.release()
    pose_landmarker.close()
    face_landmarker.close()
    hand_analyzer.close()
    if has_gui:
      cv2.destroyAllWindows()
    print("[INFO] Assessment proctoring pipeline closed cleanly.")


if __name__ == "__main__":
  main()