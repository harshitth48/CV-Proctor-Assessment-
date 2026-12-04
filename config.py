

"""Central configuration for Online Assessment Proctoring System (PROCTORED).

Contains all paths, model configurations, detection thresholds, behavioral
heuristics, desktop monitoring, and evidence capture policies.
"""

from pathlib import Path

# ==========================================
# 1. BASE DIRECTORIES & INPUT SETTINGS
# ==========================================
BASE_DIR = Path(__file__).resolve().parent
VIDEO_PATH = "test2.mp4"
WEBCAM_INDEX = 0
WINDOW_NAME = "PROCTORED - Assessment AI Monitor"
YOUTUBE_URL = "https://youtube.com/shorts/wcQH0vbHbXY?si=yv1pDXI2_xFTCOcE"
YOUTUBE_OUTPUT = "youtube_input.mp4"

YOUTUBE_DISPLAY_WIDTH = 1280
YOUTUBE_DISPLAY_HEIGHT = 720
DEFAULT_FALLBACK_FPS = 30.0
DEFAULT_STUDENT_ID = "candidate_01"

# Evidence Directories
EVIDENCE_DIR = BASE_DIR / "screen_captures" / "student"
EVENT_LOG_FILE = BASE_DIR / "event_frame_info.csv"
TELEMETRY_LOG_FILE = BASE_DIR / "telemetry_records.jsonl"
EVIDENCE_TIME_FORMAT = "%Y%m%d_%H%M%S"

# ==========================================
# 2. MODEL PATHS & INFERENCE RESOLUTION
# ==========================================
MODEL_PATH = "yolo26n.pt"
MODEL_PATH_FALLBACK = "yolov8n.pt"
MODEL_PATH_CUSTOM = "weights/best.pt"
POSE_MODEL_PATH = "pose_landmarker_full.task"
FACE_MODEL_PATH = "face_landmarker.task"
HAND_MODEL_PATH = "hand_landmarker.task"

# Inference resolution: balanced for small stationery items vs pipeline FPS
CONFIDENCE_THRESHOLD = 0.25
INFERENCE_SIZE = 512

# Class-Specific Confidence Thresholds
CLASS_CONFIDENCE_THRESHOLDS = {
    "smartwatch": 0.20,
    "mobile_phone": 0.35,
    "cell phone": 0.35,
    "headphone": 0.25,
    "headphones": 0.25,
    "earphone": 0.45,
    "earphones": 0.45,
    "book": 0.20,
    "notebook": 0.20,
    "paper": 0.22,
    "pen": 0.18,
    "pencil": 0.18,
    "laptop": 0.25,
    "paper_passing": 0.40,
    "peeking": 0.45,
    "hand_gestures": 0.35,
    "head_rotation": 0.25,
}

# ==========================================
# 3. HAND LANDMARK & GESTURE PARAMETERS
# ==========================================
MAX_NUM_HANDS = 2
MIN_HAND_DETECTION_CONFIDENCE = 0.45
MIN_HAND_TRACKING_CONFIDENCE = 0.40
HAND_FINGER_EXTENSION_THRESHOLD = 1.30
HAND_POINTING_DOMINANCE_RATIO = 1.45
HAND_OBJECT_INTERACTION_PROXIMITY_RATIO = 0.08  # Normalized distance to object bbox
HAND_OBJECT_STABLE_FRAMES = 3

# ==========================================
# 4. TASK E: DIRECTIONAL & NO-FACE THRESHOLDS
# ==========================================
NO_FACE_MIN_DURATION = 1.5
NO_FACE_RECOVERY_SECONDS = 0.8
NO_FACE_COOLDOWN_SECONDS = 5.0
MIN_FACE_LANDMARK_CONFIDENCE = 0.50

HEAD_HORIZONTAL_THRESHOLD = 0.22  # Yaw threshold (Left / Right)
HEAD_VERTICAL_DOWN_THRESHOLD = 0.58  # Pitch threshold (Down)
HEAD_VERTICAL_UP_THRESHOLD = 0.32  # Pitch threshold (Up)
HEAD_VERTICAL_THRESHOLD = HEAD_VERTICAL_DOWN_THRESHOLD

FACE_POSITION_LEFT_THRESHOLD = 0.40
FACE_POSITION_RIGHT_THRESHOLD = 0.60

GAZE_HORIZONTAL_THRESHOLD = 0.16
GAZE_VERTICAL_UP_THRESHOLD = 0.32
GAZE_VERTICAL_DOWN_THRESHOLD = 0.68
GAZE_SMOOTHING_FACTOR = 0.40
MIN_EYE_DISTANCE = 0.001
LOOKING_AWAY_MIN_DURATION = 1.5
LOOKING_AWAY_RECOVERY_SECONDS = 0.8

# ==========================================
# 5. MULTI-PERSON & PRESENCE
# ==========================================
MULTI_PERSON_CONFIDENCE = 0.50
MULTI_PERSON_PERSISTENCE_FRAMES = 5
PERSON_IOU_THRESHOLD = 0.65
PERSON_FALLBACK_TO_LANDMARKS = True

# ==========================================
# 6. AUDIO & VAD THRESHOLDS
# ==========================================
AUDIO_SAMPLE_RATE = 16000
AUDIO_BLOCK_SIZE = 1024
VAD_ENERGY_THRESHOLD = 0.005
VAD_SPEECH_FREQ_MIN = 250
VAD_SPEECH_FREQ_MAX = 3400
VAD_CONFIRMATION_FRAMES = 3
VAD_SPEECH_RATIO_THRESHOLD = 0.35

MOUTH_HISTORY_LEN = 8
MOUTH_TALKING_VARIATION_THRESHOLD = 0.025
MOUTH_TALKING_AVG_THRESHOLD = 0.025

AUDIO_THRESHOLD = 0.008
AUDIO_SMOOTHING = 0.30
AUDIO_CALIBRATION_BLOCKS = 30
AUDIO_NOISE_MULTIPLIER = 2.5
AUDIO_MIN_THRESHOLD = 0.003

# ==========================================
# 7. POSE, ARM & LEANING THRESHOLDS
# ==========================================
BODY_HORIZONTAL_THRESHOLD = 0.12
MIN_SHOULDER_WIDTH = 0.01
MIN_SHOULDER_WIDTH_FOR_VISIBILITY = 0.05
MIN_DX_FOR_TILT = 0.001

POSTURE_MINOR_LEANING_THRESHOLD = 4.0
POSTURE_SIGNIFICANT_LEANING_THRESHOLD = 9.0
SHOULDER_TILT_THRESHOLD = POSTURE_SIGNIFICANT_LEANING_THRESHOLD
SHOULDER_VISIBILITY_THRESHOLD = 0.45
LEANING_MIN_DURATION = 2.0
LEANING_RECOVERY_SECONDS = 0.8

MIN_ARM_SHOULDER_WIDTH = 0.05
MIN_ARM_LANDMARK_VISIBILITY = 0.40
MIN_WRIST_LANDMARK_VISIBILITY = 0.35
ELBOW_MOVEMENT_THRESHOLD = 0.04
WRIST_MOVEMENT_THRESHOLD = 0.035
HAND_FACE_PROXIMITY_RATIO = 0.16
ARM_TRACKING_HISTORY_LEN = 10
WRIST_WATCH_PROXIMITY_THRESHOLD = 0.20

# ==========================================
# 8. WORKSPACE & OBJECT POLICIES
# ==========================================
RESTRICTED_OBJECTS = {
    "smartwatch",
    "watch",
    "mobile_phone",
    "mobile phone",
    "cell phone",
    "phone",
    "headphone",
    "headphones",
    "headset",
    "earphone",
    "earphones",
    "tablet",
    "ipad",
}

# Environmental Stationery: Informational presence; NOT cheating violations
ENVIRONMENTAL_STATIONERY = {
    "book",
    "notes",
    "paper",
    "notebook",
    "calculator",
    "pen",
    "pencil",
    "papers",
    "documents",
}

CONDITIONAL_DESK_OBJECTS = {
    "book",
    "notes",
    "paper",
    "notebook",
    "calculator",
    "pen",
    "pencil",
    "paper_passing",
}

PERMITTED_ENVIRONMENT_OBJECTS = {
    "person",
    "laptop",
    "keyboard",
    "mouse",
    "chair",
    "tv",
    "monitor",
    "desk",
    "table",
    "normal",
}

DESK_ZONE_Y_START_RATIO = 0.55
DESK_OBJECT_PERSISTENCE_SECONDS = 1.0

# ==========================================
# 9. DESKTOP & TELEMETRY SETTINGS
# ==========================================
CAPTURE_ENABLED = True
MONITOR_NUMBER = 1
TELEMETRY_ENABLED = True
TELEMETRY_FLUSH_INTERVAL = 15

DESKTOP_MONITORING_ENABLED = True
DESKTOP_CHECK_INTERVAL_SECONDS = 0.5
PERIODIC_SCREEN_CAPTURE_ENABLED = True
PERIODIC_SCREEN_CAPTURE_INTERVAL_SECONDS = 30.0

# ==========================================
# 10. UI & DEDICATED SIDE PANEL GEOMETRY
# ==========================================
SIDE_PANEL_WIDTH = 400
UI_FONT_SCALE = 0.38
UI_FONT_THICKNESS = 1
MAX_HUD_EVENTS_DISPLAY = 6
MAX_EVENT_HISTORY_DISPLAY = 5
HEADLESS_LOOP_SLEEP = 0.002

# Skeleton & Landmark Color Codes (BGR)
COLOR_LEFT_ARM = (255, 255, 0)  # Cyan
COLOR_RIGHT_ARM = (0, 255, 0)  # Lime Green
COLOR_LEFT_HAND = (255, 191, 0)  # Deep Sky Blue
COLOR_RIGHT_HAND = (50, 205, 50)  # Lime
COLOR_FACIAL_PTS = (255, 105, 180)  # Neon Pink
COLOR_GAZE_PTS = (0, 165, 255)  # Orange
COLOR_DESK_LINE = (255, 150, 0)  # Sky Blue

# ==========================================
# 11. HIGH-VALUE EVENT POLICIES
# ==========================================
EVENT_POLICIES = {
    "Prohibited Item Detected": {
        "capture_screenshot": True,
        "min_duration": 0.5,
        "cooldown": 5.0,
        "allow_repeat": True,
        "repeat_interval": 8.0,
        "severity": "CRITICAL",
    },
    "Smartwatch Detected": {
        "capture_screenshot": True,
        "min_duration": 0.5,
        "cooldown": 5.0,
        "allow_repeat": True,
        "repeat_interval": 8.0,
        "severity": "CRITICAL",
    },
    "Headphone Detected": {
        "capture_screenshot": True,
        "min_duration": 0.5,
        "cooldown": 6.0,
        "allow_repeat": True,
        "repeat_interval": 10.0,
        "severity": "CRITICAL",
    },
    "Candidate Missing (No Face or Body)": {
        "capture_screenshot": True,
        "min_duration": 1.5,
        "cooldown": 10.0,
        "allow_repeat": True,
        "repeat_interval": 12.0,
        "severity": "CRITICAL",
    },
    "Multiple People Detected": {
        "capture_screenshot": True,
        "min_duration": 0.2,
        "cooldown": 6.0,
        "allow_repeat": True,
        "repeat_interval": 8.0,
        "severity": "CRITICAL",
    },
    "Possible Talking (Voice + Mouth)": {
        "capture_screenshot": True,
        "min_duration": 1.0,
        "cooldown": 6.0,
        "allow_repeat": True,
        "repeat_interval": 8.0,
        "severity": "CRITICAL",
    },
    "Screen Sharing Started": {
        "capture_screenshot": True,
        "min_duration": 0.0,
        "cooldown": 0.0,
        "allow_repeat": False,
        "repeat_interval": 0.0,
        "severity": "INFO",
    },
    "Screen Sharing Stopped": {
        "capture_screenshot": True,
        "min_duration": 0.0,
        "cooldown": 1.0,
        "allow_repeat": True,
        "repeat_interval": 5.0,
        "severity": "CRITICAL",
    },
    "Screen Sharing Disconnected": {
        "capture_screenshot": True,
        "min_duration": 0.0,
        "cooldown": 1.0,
        "allow_repeat": True,
        "repeat_interval": 5.0,
        "severity": "CRITICAL",
    },
    "Camera Disconnected": {
        "capture_screenshot": True,
        "min_duration": 0.0,
        "cooldown": 1.0,
        "allow_repeat": True,
        "repeat_interval": 5.0,
        "severity": "CRITICAL",
    },
    "Window Focus Changed": {
        "capture_screenshot": True,
        "min_duration": 0.0,
        "cooldown": 3.0,
        "allow_repeat": True,
        "repeat_interval": 5.0,
        "severity": "WARNING",
    },
    "Page Visibility Lost": {
        "capture_screenshot": True,
        "min_duration": 0.0,
        "cooldown": 3.0,
        "allow_repeat": True,
        "repeat_interval": 5.0,
        "severity": "WARNING",
    },
    "Face Occluded by Hands / Object": {
        "capture_screenshot": True,
        "min_duration": 1.5,
        "cooldown": 10.0,
        "allow_repeat": False,
        "repeat_interval": 0.0,
        "severity": "WARNING",
    },
    "Significant Leaning": {
        "capture_screenshot": False,
        "min_duration": 2.0,
        "cooldown": 15.0,
        "allow_repeat": False,
        "repeat_interval": 0.0,
        "severity": "INFO",
    },
    "Hand-Object Interaction": {
        "capture_screenshot": False,
        "min_duration": 1.0,
        "cooldown": 6.0,
        "allow_repeat": False,
        "repeat_interval": 0.0,
        "severity": "INFO",
    },
    "Index Finger Pointing": {
        "capture_screenshot": False,
        "min_duration": 1.0,
        "cooldown": 8.0,
        "allow_repeat": False,
        "repeat_interval": 0.0,
        "severity": "INFO",
    },
    "Looking Away": {
        "capture_screenshot": False,
        "min_duration": 2.0,
        "cooldown": 8.0,
        "allow_repeat": False,
        "repeat_interval": 0.0,
        "severity": "INFO",
    },
    "Voice Detected": {
        "capture_screenshot": False,
        "min_duration": 1.0,
        "cooldown": 5.0,
        "allow_repeat": False,
        "repeat_interval": 0.0,
        "severity": "INFO",
    },
    "Stationery Present": {
        "capture_screenshot": False,
        "min_duration": 1.0,
        "cooldown": 10.0,
        "allow_repeat": False,
        "repeat_interval": 0.0,
        "severity": "INFO",
    },
}

DEFAULT_EVENT_POLICY = {
    "capture_screenshot": False,
    "min_duration": 1.0,
    "cooldown": 8.0,
    "allow_repeat": False,
    "repeat_interval": 0.0,
    "severity": "INFO",
}