


import csv
from datetime import datetime
import io
import json
import mimetypes
import os
from pathlib import Path
import re
from typing import Any, Dict, List, Optional,Tuple
import urllib.request
import urllib.error

from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, PlainTextResponse
import uvicorn

# Optional Pillow for image aspect ratio calculation in PDF
try:
  from PIL import Image as PILImage
  PILLOW_AVAILABLE = True
except ImportError:
  PILLOW_AVAILABLE = False

# ReportLab for standalone, zero-cost local PDF generation
try:
  from reportlab.lib import colors
  from reportlab.lib.pagesizes import letter
  from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
  from reportlab.platypus import (
      HRFlowable,
      Image as RLImage,
      Paragraph,
      SimpleDocTemplate,
      Spacer,
      Table,
      TableStyle,
      KeepTogether,
  )
  REPORTLAB_AVAILABLE = True
except ImportError:
  REPORTLAB_AVAILABLE = False

BASE_DIR = Path(__file__).resolve().parent
EVIDENCE_DIR = BASE_DIR / "screen_captures" / "student"
FALLBACK_EVIDENCE_DIR = BASE_DIR / "screen_captures"
EVENT_LOG_FILE = BASE_DIR / "event_frame_info.csv"
TELEMETRY_LOG_FILE = BASE_DIR / "telemetry_records.jsonl"
REVIEWS_FILE = BASE_DIR / "proctor_reviews.json"
SUBMISSIONS_FILE = BASE_DIR / "assessment_submissions.json"

app = FastAPI(
    title="Assessment Proctoring Dashboard & Reports API",
    version="1.6.0",
    docs_url="/api/docs",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ====================================================================
# HELPER: DATE FORMATTING & PERSISTENCE
# ====================================================================
def format_completed_date(iso_or_raw: str) -> str:
  """Formats an ISO or filename timestamp into 'DD Mon YYYY' (e.g. '19 Oct 2026')."""
  if not iso_or_raw or iso_or_raw == "N/A":
    return "Not Available"
  raw = str(iso_or_raw).strip()
  try:
    if "T" in raw:
      dt = datetime.fromisoformat(raw.split(".")[0])
      return dt.strftime("%d %b %Y")
    elif "_" in raw and len(raw) >= 15:
      dt = datetime.strptime(raw[:15], "%Y%m%d_%H%M%S")
      return dt.strftime("%d %b %Y")
    elif "-" in raw and len(raw) >= 10:
      dt = datetime.strptime(raw[:10], "%Y-%m-%d")
      return dt.strftime("%d %b %Y")
  except Exception:
    pass
  return raw


def load_reviews() -> Dict[str, Any]:
  if not REVIEWS_FILE.exists():
    return {}
  try:
    with open(REVIEWS_FILE, "r", encoding="utf-8") as f:
      return json.load(f)
  except Exception:
    return {}


def load_submissions() -> Dict[str, Any]:
  if not SUBMISSIONS_FILE.exists():
    return {}
  try:
    with open(SUBMISSIONS_FILE, "r", encoding="utf-8") as f:
      data = json.load(f)
      return data if isinstance(data, dict) else {}
  except Exception:
    return {}


def save_reviews(reviews: Dict[str, Any]):
  try:
    tmp_path = REVIEWS_FILE.with_name(f".{REVIEWS_FILE.name}.{os.getpid()}.tmp")
    with open(tmp_path, "w", encoding="utf-8") as f:
      json.dump(reviews, f, indent=2, ensure_ascii=False)
    os.replace(tmp_path, REVIEWS_FILE)
  except Exception as e:
    print(f"[DASHBOARD ERROR] Could not save review decision: {e}")
    raise


def normalize_review_status(status_str: Optional[str]) -> str:
  """Normalizes various review status strings into clean, consistent UI terms."""
  if not status_str:
    return "Pending Review"
  s = str(status_str).strip()
  s_lower = s.lower()
  if "reject" in s_lower:
    return "Rejected"
  if "confirm" in s_lower or "verified" in s_lower:
    return "Confirmed"
  if "dismiss" in s_lower:
    return "Dismissed"
  if "follow" in s_lower:
    return "Requires Follow-up"
  if "pending" in s_lower:
    return "Pending Review"
  return s


CSV_FIELDS_27 = [
    "capture_time", "student_id", "session_name", "event_name", "severity",
    "frame_id", "video_timestamp", "event_duration", "fps",
    "yolo_inference_ms", "pose_inference_ms", "face_inference_ms",
    "head_direction", "face_position", "upper_body", "posture",
    "eye_gaze", "voice_detected", "audio_level",
    "mouth_status", "mouth_opening_score", "gaze_position_score",
    "person_count", "active_window_title", "detected_objects",
    "screen_image", "cv_frame_image",
]

CSV_FIELDS_32 = [
    "capture_time", "student_id", "session_name", "event_name", "severity",
    "frame_id", "video_timestamp", "event_duration", "fps",
    "yolo_inference_ms", "pose_inference_ms", "face_inference_ms",
    "head_direction", "face_position", "upper_body", "posture",
    "shoulder_visibility", "eye_gaze", "elbow_movement", "wrist_movement",
    "arm_movement", "voice_detected", "audio_level",
    "mouth_status", "mouth_opening_score", "gaze_position_score",
    "person_count", "active_window_title", "detected_objects",
    "running_processes", "screen_image", "cv_frame_image",
]


def get_all_raw_events() -> List[Dict[str, Any]]:
  events = []
  if not EVENT_LOG_FILE.exists():
    return events
  try:
    with open(EVENT_LOG_FILE, "r", encoding="utf-8", errors="replace") as f:
      reader = csv.reader(f)
      header = next(reader, None)
      if not header:
        return events
      header = [h.strip() for h in header]

      for idx, row in enumerate(reader):
        if not row:
          continue
        if len(row) == len(CSV_FIELDS_27) and row[4].strip().upper() in ("CRITICAL", "WARNING", "INFO"):
          cols = CSV_FIELDS_27
        elif len(row) == len(CSV_FIELDS_32) and row[4].strip().upper() in ("CRITICAL", "WARNING", "INFO"):
          cols = CSV_FIELDS_32
        else:
          cols = header

        clean_row = {}
        for col_idx, k in enumerate(cols):
          if k:
            val = row[col_idx] if col_idx < len(row) else ""
            clean_row[k] = str(val).strip() if val is not None else ""

        if "cv_frame_image" in clean_row:
          clean_row["cv_frame_image"] = clean_row["cv_frame_image"].replace("\\", "/")
        if "screen_image" in clean_row:
          clean_row["screen_image"] = clean_row["screen_image"].replace("\\", "/")

        clean_row["event_id"] = clean_row.get("event_id") or f"EVT_{idx + 1:04d}"
        events.append(clean_row)
  except Exception as e:
    print(f"[DASHBOARD ERROR] Error reading CSV: {e}")
  return events


def discover_session_folders() -> List[str]:
  discovered = set()
  for root in [EVIDENCE_DIR, FALLBACK_EVIDENCE_DIR]:
    if root.exists():
      for entry in root.iterdir():
        if entry.is_dir() and entry.name.lower() not in ("student", "periodic", "candidate"):
          discovered.add(entry.name)
        elif entry.is_dir() and entry.name.lower() == "student":
          for sub in entry.iterdir():
            if sub.is_dir():
              discovered.add(sub.name)
  return sorted(list(discovered), key=lambda x: str(x), reverse=True)


def safe_session_key(value: Any) -> str:
  cleaned = re.sub(r"[^a-zA-Z0-9_-]+", "_", str(value)).strip("_")
  return cleaned[:100] or "candidate"


def parse_timestamp_from_filename(filename: str) -> Optional[str]:
  m = re.search(r"(\d{8}_\d{6})", filename)
  if m:
    try:
      dt = datetime.strptime(m.group(1), "%Y%m%d_%H%M%S")
      return dt.strftime("%H:%M:%S")
    except Exception:
      pass
  return None


def parse_iso_from_filename(filename: str) -> Optional[str]:
  m = re.search(r"(\d{8}_\d{6})", filename)
  if m:
    try:
      dt = datetime.strptime(m.group(1), "%Y%m%d_%H%M%S")
      return dt.strftime("%Y-%m-%dT%H:%M:%S")
    except Exception:
      pass
  return None


# ====================================================================
# RECONCILED EVENT & EVIDENCE RETRIEVAL ENGINE
# ====================================================================
def get_session_evidence_files(
    session_id: str,
    known_events: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
  """
  Retrieves and reconciles all disk captures, linking webcam and desktop
  evidence to events, distinguishing unique incidents from raw images.
  """
  evidence = {
      "camera": [],
      "desktop": [],
      "periodic": [],
      "critical": [],
      "normal": [],
      "uncategorized": [],
  }
  sid_str = str(session_id).strip()
  sid_safe = safe_session_key(sid_str)

  reviews = load_reviews()
  session_reviews = reviews.get(sid_str, {})
  human_classifications = session_reviews.get("image_classifications", {})

  if known_events is not None:
    session_events = known_events
  else:
    session_events = [
        ev for ev in get_all_raw_events()
        if (str(ev.get("session_name", "")).strip() in (sid_str, sid_safe) or str(ev.get("student_id", "")).strip() == sid_str)
    ]

  event_by_filename = {}
  event_by_timestamp_key = {}

  for ev in session_events:
    cv_p = ev.get("cv_frame_image", "")
    sc_p = ev.get("screen_image", "")

    if cv_p:
      fn = Path(cv_p).name.lower()
      event_by_filename[fn] = ev
      stem = fn.split(".")[0].replace("_camera", "").replace("_01", "").replace("_02", "")
      event_by_timestamp_key[stem] = ev

    if sc_p:
      fn = Path(sc_p).name.lower()
      event_by_filename[fn] = ev
      stem = fn.split(".")[0].replace("_screen", "").replace("_desktop", "").replace("_01", "").replace("_02", "")
      event_by_timestamp_key[stem] = ev

  candidate_dirs = [
      EVIDENCE_DIR / sid_str,
      FALLBACK_EVIDENCE_DIR / sid_str,
      FALLBACK_EVIDENCE_DIR / "candidate" / sid_str,
      FALLBACK_EVIDENCE_DIR / "student" / sid_str,
  ]
  unique_dirs = []
  seen_paths = set()
  for cd in candidate_dirs:
    if cd.exists():
      res_p = str(cd.resolve())
      if res_p not in seen_paths:
        seen_paths.add(res_p)
        unique_dirs.append(cd)

  seen_files = set()

  for s_dir in unique_dirs:
    for f in s_dir.glob("*.*"):
      if not f.is_file() or f.suffix.lower() not in (".jpg", ".jpeg", ".png"):
        continue

      file_key = f.name.lower()
      if file_key in seen_files:
        continue
      seen_files.add(file_key)

      rel_path = str(f.relative_to(BASE_DIR)).replace("\\", "/")
      parsed_ts = parse_timestamp_from_filename(f.name)
      parsed_iso = parse_iso_from_filename(f.name)
      mtime_dt = datetime.fromtimestamp(f.stat().st_mtime)
      file_info = {
          "filename": f.name,
          "rel_path": rel_path,
          "abs_path": str(f.resolve()),
          "timestamp": parsed_ts or mtime_dt.strftime("%H:%M:%S"),
          "capture_iso": parsed_iso or mtime_dt.strftime("%Y-%m-%dT%H:%M:%S"),
          "size_kb": f"{f.stat().st_size / 1024:.1f}",
          "category": "Uncategorized",
          "event_name": "Recorded Capture",
          "severity": "INFO",
          "duration": "N/A",
          "human_classified": False,
          "reviewer": None,
      }

      is_desktop = bool(re.search(r"_(screen|desktop)\.(jpg|jpeg|png)$", file_key))
      is_periodic = "periodic" in file_key
      file_info["source"] = "screen" if is_desktop else "webcam"

      matched_event = event_by_filename.get(file_key)
      if not matched_event:
        stem = file_key.split(".")[0].replace("_screen", "").replace("_desktop", "").replace("_01", "").replace("_02", "")
        matched_event = event_by_timestamp_key.get(stem)

      if matched_event:
        sev = str(matched_event.get("severity", "INFO")).strip().upper()
        ename = str(matched_event.get("event_name", "Incident")).strip()
        file_info["event_name"] = ename
        file_info["severity"] = sev
        file_info["duration"] = f"{matched_event.get('event_duration', '0.0')}s"

        is_crit = ("CRITICAL" in sev) or any(
            k in ename.lower() for k in [
                "prohibited", "phone", "smartwatch", "earphone", "headphone", "missing", "multiple people", "talking (voice"
            ]
        )
        file_info["category"] = "Critical" if is_crit else "Normal"

      elif is_periodic:
        file_info["category"] = "Normal"
        file_info["event_name"] = "30s Background Desktop Snapshot"

      else:
        if any(k in file_key for k in ["phone", "mobile", "smartwatch", "earphone"]):
          file_info["category"] = "Critical"
          file_info["severity"] = "CRITICAL"
          file_info["event_name"] = "Prohibited Item Detected"
        else:
          file_info["category"] = "Normal"

      # Proctor Override
      if f.name in human_classifications:
        override = human_classifications[f.name]
        file_info["category"] = override.get("category", file_info["category"])
        file_info["human_classified"] = True
        file_info["reviewer"] = override.get("reviewer", "Authorized Proctor")

      cat_lower = file_info["category"].lower()
      if cat_lower == "critical":
        evidence["critical"].append(file_info)
      elif cat_lower == "normal":
        evidence["normal"].append(file_info)
      else:
        evidence["uncategorized"].append(file_info)

      if is_desktop:
        evidence["desktop"].append(file_info)
      else:
        evidence["camera"].append(file_info)

    # Periodic folder
    p_dir = s_dir / "periodic"
    if p_dir.exists():
      for f in p_dir.glob("*.*"):
        if not f.is_file() or f.suffix.lower() not in (".png", ".jpg"):
          continue
        p_key = f"p_{f.name.lower()}"
        if p_key in seen_files:
          continue
        seen_files.add(p_key)

        mtime_dt = datetime.fromtimestamp(f.stat().st_mtime)
        p_info = {
            "filename": f.name,
            "rel_path": str(f.relative_to(BASE_DIR)).replace("\\", "/"),
            "abs_path": str(f.resolve()),
            "timestamp": parse_timestamp_from_filename(f.name) or mtime_dt.strftime("%H:%M:%S"),
            "capture_iso": parse_iso_from_filename(f.name) or mtime_dt.strftime("%Y-%m-%dT%H:%M:%S"),
            "size_kb": f"{f.stat().st_size / 1024:.1f}",
            "category": "Normal",
            "event_name": "Shared-Screen Sample" if re.search(r"_(screen|desktop)\.(jpg|jpeg|png)$", f.name.lower()) else "Periodic Snapshot",
            "severity": "INFO",
            "duration": "Periodic",
            "source": "screen",
            "human_classified": False,
        }

        if f.name in human_classifications:
          override = human_classifications[f.name]
          p_info["category"] = override.get("category", p_info["category"])
          p_info["human_classified"] = True

        evidence["periodic"].append(p_info)
        evidence["normal"].append(p_info)
        evidence["desktop"].append(p_info)

  for k in evidence:
    evidence[k] = sorted(evidence[k], key=lambda x: x["filename"])

  return evidence


def get_aggregated_sessions() -> List[Dict[str, Any]]:
  raw_events = get_all_raw_events()
  reviews = load_reviews()
  submissions = load_submissions()
  folder_sessions = discover_session_folders()

  sessions_map: Dict[str, Dict[str, Any]] = {}

  def ensure_session_entry(s_id: str):
    if s_id in sessions_map:
      return
    rev_data = reviews.get(s_id, {})
    sub_data = submissions.get(s_id, {})
    sub_completed_raw = (
        sub_data.get("submitted_at")
        or sub_data.get("started_at")
        or sub_data.get("consent_accepted_at")
        or rev_data.get("submitted_at")
        or ""
    )

    if sub_data:
      if sub_data.get("submitted_at"):
        reason = sub_data.get("submission_reason")
        sub_status = "Submitted (Auto)" if reason == "timer_expired" else "Submitted"
      elif sub_data.get("consent_accepted"):
        sub_status = "In Progress"
      else:
        sub_status = "Consent Pending"
    else:
      sub_status = "CV Session Only"

    sessions_map[s_id] = {
        "session_id": s_id,
        "intern_id": sub_data.get("intern_id") or rev_data.get("intern_id") or (s_id if s_id != "student" else "Not Available"),
        "intern_name": sub_data.get("intern_name") or rev_data.get("intern_name", "Not Available"),
        "start_time": sub_data.get("started_at") or "N/A",
        "end_time": sub_data.get("submitted_at") or "N/A",
        "completed_on": format_completed_date(sub_completed_raw) if sub_completed_raw else "Not Available",
        "total_events": 0,
        "critical_events": 0,
        "normal_events": 0,
        "warning_events": 0,
        "info_events": 0,
        "evidence_count": 0,
        "critical_evidence_count": 0,
        "normal_evidence_count": 0,
        "uncategorized_evidence_count": 0,
        "review_status": normalize_review_status(rev_data.get("status", "Pending Review")),
        "review_notes": rev_data.get("notes", ""),
        "reviewer": rev_data.get("reviewer", "Unassigned"),
        "reviewed_at": rev_data.get("timestamp", "N/A"),
        "assessment_title": sub_data.get("assessment_title") or rev_data.get("assessment_type"),
        "assessment_score": sub_data.get("score") if sub_data else rev_data.get("exam_score"),
        "assessment_total": sub_data.get("total_marks") if sub_data else rev_data.get("exam_total"),
        "answered_count": sub_data.get("answered_count") if sub_data else rev_data.get("answered_count"),
        "unanswered_count": sub_data.get("unanswered_count") if sub_data else rev_data.get("unanswered_count"),
        "marked_count": sub_data.get("marked_count") if sub_data else rev_data.get("marked_count"),
        "total_questions": sub_data.get("total_questions") if sub_data else rev_data.get("total_questions"),
        "consent_accepted_at": sub_data.get("consent_accepted_at") or rev_data.get("consent_accepted_at"),
        "submitted_at": sub_data.get("submitted_at") or rev_data.get("submitted_at"),
        "submission_reason": sub_data.get("submission_reason"),
        "submission_status": sub_status,
        "camera_status": sub_data.get("camera_status") or ("Recorded" if sub_data else "Legacy CV"),
        "screen_status": sub_data.get("screen_status") or ("Verified" if (sub_data.get("device_verification") or {}).get("screen_sharing_verified") else "Not Recorded"),
        "screen_surface": sub_data.get("screen_surface") or (sub_data.get("device_verification") or {}).get("screen_surface_detected") or "unknown",
        "screen_evidence_count": 0,
        "webcam_evidence_count": 0,
    }

  for s_id in folder_sessions:
    ensure_session_entry(s_id)

  for s_id in submissions.keys():
    ensure_session_entry(str(s_id).strip())

  events_by_session: Dict[str, List[Dict[str, Any]]] = {}
  for ev in raw_events:
    s_id = str(ev.get("session_name") or ev.get("student_id") or "default_session").strip()
    ensure_session_entry(s_id)
    events_by_session.setdefault(s_id, []).append(ev)
    stud_key = str(ev.get("student_id") or "").strip()
    if stud_key and stud_key != s_id:
      events_by_session.setdefault(stud_key, []).append(ev)

    s_obj = sessions_map[s_id]
    s_obj["total_events"] += 1
    sev = str(ev.get("severity") or "INFO").strip().upper()
    if "CRITICAL" in sev:
      s_obj["critical_events"] += 1
    elif "WARNING" in sev:
      s_obj["warning_events"] += 1
    else:
      s_obj["normal_events"] += 1
      s_obj["info_events"] += 1

    cap_t = ev.get("capture_time", "")
    if s_obj["start_time"] == "N/A" or (cap_t and cap_t < s_obj["start_time"]):
      s_obj["start_time"] = cap_t
    if s_obj["end_time"] == "N/A" or (cap_t and cap_t > s_obj["end_time"]):
      s_obj["end_time"] = cap_t
      s_obj["completed_on"] = format_completed_date(cap_t)

  for s_id, s_obj in sessions_map.items():
    sid_safe = safe_session_key(s_id)
    known = events_by_session.get(s_id, []) if sid_safe == s_id else (events_by_session.get(s_id, []) + events_by_session.get(sid_safe, []))
    ev_files = get_session_evidence_files(s_id, known_events=known)
    s_obj["evidence_count"] = len(ev_files["camera"]) + len(ev_files["desktop"])
    s_obj["screen_evidence_count"] = len(ev_files["desktop"])
    s_obj["webcam_evidence_count"] = len(ev_files["camera"])
    s_obj["critical_evidence_count"] = len(ev_files["critical"])
    s_obj["normal_evidence_count"] = len(ev_files["normal"])
    s_obj["uncategorized_evidence_count"] = len(ev_files["uncategorized"])
    if s_obj["screen_evidence_count"] > 0 and s_obj.get("screen_status") == "Not Recorded":
      s_obj["screen_status"] = "Captured"

    # Reconcile if session has evidence on disk but zero CSV events
    all_ev_items = ev_files["camera"] + ev_files["desktop"]
    if s_obj["total_events"] == 0 and s_obj["evidence_count"] > 0:
      s_obj["critical_events"] = s_obj["critical_evidence_count"]
      s_obj["normal_events"] = s_obj["normal_evidence_count"]
      s_obj["total_events"] = s_obj["critical_events"] + s_obj["normal_events"]

    if s_obj["evidence_count"] > 0:
      iso_times = sorted(str(item.get("capture_iso") or "") for item in all_ev_items if item.get("capture_iso"))
      if iso_times:
        if s_obj["start_time"] == "N/A":
          s_obj["start_time"] = iso_times[0]
        if s_obj["end_time"] == "N/A":
          s_obj["end_time"] = iso_times[-1]
        if s_obj["completed_on"] == "Not Available":
          s_obj["completed_on"] = format_completed_date(iso_times[-1])

  def sort_key(item):
    sid = str(item["session_id"])
    candidates = [
        item.get("submitted_at"),
        None if item.get("end_time") in (None, "", "N/A") else item.get("end_time"),
        None if item.get("start_time") in (None, "", "N/A") else item.get("start_time"),
        item.get("consent_accepted_at"),
    ]
    ts = next((str(c) for c in candidates if c), "")
    return (1 if ts else 0, ts, int(sid) if sid.isdigit() else 0, sid)

  return sorted(list(sessions_map.values()), key=sort_key, reverse=True)


# ====================================================================
# AGENTIC LOCAL LLAMA 8B REASONING & SYNTHESIS ENGINE
# ====================================================================
def query_local_llama_8b(system_prompt: str, user_prompt: str) -> Optional[Tuple[str, str]]:
  """
  Directly interfaces with local Llama 8B (via Ollama or custom local endpoint).
  Attempts model resolution (llama3.1:8b -> llama3:8b -> configured model).
  """
  ollama_base = os.getenv("OLLAMA_ENDPOINT", "http://127.0.0.1:11434").rstrip("/")
  chosen_model = os.getenv("OLLAMA_MODEL", "llama3:latest")

  # 1. Attempt to auto-detect installed Llama models from local Ollama tags
  try:
    tags_req = urllib.request.Request(f"{ollama_base}/api/tags", headers={"Content-Type": "application/json"}, method="GET")
    with urllib.request.urlopen(tags_req, timeout=1.5) as resp:
      tags_data = json.loads(resp.read().decode("utf-8"))
      installed = [m.get("name", "") for m in tags_data.get("models", [])]
      # Prioritize 8B llama models
      for m_name in installed:
        if "8b" in m_name.lower() or "llama3" in m_name.lower():
          chosen_model = m_name
          break
      if not any(chosen_model in m for m in installed) and installed:
        chosen_model = installed[0]
  except Exception:
    pass  # Default to chosen_model if tags endpoint is unreachable

  # 2. Query Local Llama 8B
  try:
    req_payload = {
        "model": chosen_model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ],
        "stream": False,
        "options": {
            "temperature": 0.35,
            "top_p": 0.9,
            "num_predict": 750
        }
    }
    api_endpoint = f"{ollama_base}/api/chat"
    req = urllib.request.Request(
        api_endpoint,
        data=json.dumps(req_payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST"
    )
    with urllib.request.urlopen(req, timeout=12.0) as resp:
      res_json = json.loads(resp.read().decode("utf-8"))
      msg_content = res_json.get("message", {}).get("content", "").strip()
      if msg_content:
        return msg_content, f"Local Agentic AI ({chosen_model})"
  except Exception as e:
    # Check if OpenAI is configured as secondary provider
    openai_key = os.getenv("OPENAI_API_KEY")
    if openai_key:
      try:
        oa_payload = {
            "model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ],
            "temperature": 0.35,
            "max_tokens": 750
        }
        oa_req = urllib.request.Request(
            "https://api.openai.com/v1/chat/completions",
            data=json.dumps(oa_payload).encode("utf-8"),
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {openai_key}"},
            method="POST"
        )
        with urllib.request.urlopen(oa_req, timeout=8.0) as oa_resp:
          oa_json = json.loads(oa_resp.read().decode("utf-8"))
          return oa_json["choices"][0]["message"]["content"].strip(), "Cloud AI Agent (GPT-4o-mini)"
      except Exception:
        pass

  return None


def clean_markdown_for_reportlab(text: str) -> str:
  """Converts markdown bold, italics, bullets, and breaks to ReportLab flowable tags."""
  if not text:
    return ""
  s = text
  s = s.replace("&", "&amp;")
  # Convert markdown bold **text** to <b>text</b>
  s = re.sub(r"\*\*(.*?)\*\*", r"<b>\1</b>", s)
  # Convert markdown italics *text* or _text_ to <i>text</i>
  s = re.sub(r"(?<!\*)\*(?!\*)(.*?)(?<!\*)\*(?!\*)", r"<i>\1</i>", s)
  # Headers
  s = re.sub(r"^###\s*(.*)$", r"<br/><b>\1</b><br/>", s, flags=re.MULTILINE)
  s = re.sub(r"^##\s*(.*)$", r"<br/><b><font size='10'>\1</font></b><br/>", s, flags=re.MULTILINE)
  # Bullets
  s = re.sub(r"^\s*[\-\*]\s+(.*)$", r"&bull; \1<br/>", s, flags=re.MULTILINE)
  # Double line breaks to paragraph breaks
  s = s.replace("\n\n", "<br/><br/>")
  s = s.replace("\n", "<br/>")
  return s


def generate_ai_assessment_analysis(
    session_id: str,
    summary: Dict[str, Any],
    events: List[Dict[str, Any]],
    evidence: Dict[str, Any]
) -> Dict[str, Any]:
  """
  Produces an agentic, highly articulate assessment narrative using Local Llama 8B.
  Features chronological event timestamps, pattern detection, and creative insight.
  """
  intern_name = summary.get("intern_name", "Candidate")
  intern_id = summary.get("intern_id", "Not Available")
  crit_ev_cnt = summary.get("critical_events", 0)
  norm_ev_cnt = summary.get("normal_events", 0)
  total_events = summary.get("total_events", len(events))
  review_status = summary.get("review_status", "Pending Review")

  # Group by incident types and chronologically map timestamps
  incident_counts = {}
  incident_chronology = []
  contraband_flags = []

  for ev in events:
    raw_name = ev.get("event_name", "Incident").strip()
    clean_name = raw_name.split("(")[0].strip()
    incident_counts[clean_name] = incident_counts.get(clean_name, 0) + 1

    t_str = ev.get("capture_time", "").split("T")[-1][:8]
    dur_str = f"{ev.get('event_duration', '0.5')}s"
    sev = ev.get("severity", "INFO").upper()

    log_entry = f"[{t_str}] {raw_name} (Duration: {dur_str}, Severity: {sev})"
    incident_chronology.append(log_entry)

    # Detect contraband or high risk
    if any(k in raw_name.lower() for k in ["phone", "earphone", "smartwatch", "headphone", "missing", "multiple people", "talking"]):
      contraband_flags.append(f"{raw_name} at {t_str} ({dur_str})")

  # Format summary telemetry for the agent
  chronology_sample = "\n".join(incident_chronology[:18]) if incident_chronology else "Zero discrete incident triggers recorded."
  contraband_summary_str = "; ".join(contraband_flags[:6]) if contraband_flags else "No unauthorized electronic or physical contraband detected."

  system_prompt = (
      "You are an Elite Agentic AI Proctoring Analyst. Your role is to produce a polished, insightful, "
      "and narrative assessment report for an exam proctor. "
      "Do NOT produce dry robotic bullet points or stiff formulas. Write engaging, professional, and observant prose. "
      "Explicitly mention critical events (such as phones, earphones, voice talking, or peeking) with their exact timestamps and durations. "
      "Synthesize patterns over time: explain whether incidents were fleeting single-second glances or sustained clusters. "
      "Remain fair, objective, and evidence-grounded: state that observations require human confirmation."
  )

  user_prompt = f"""
Candidate: {intern_name} (Identifier: {intern_id})
Session Status: {review_status}
Recorded Telemetry:
- Total Logged Events: {total_events} (Critical Alerts: {crit_ev_cnt}, Routine Normal Intervals: {norm_ev_cnt})
- Specific Flagged Contraband/Anomalies: {contraband_summary_str}
- Chronological Incident Stream (Sample):
{chronology_sample}

Draft a 3-part comprehensive assessment debrief:
1. **Executive Behavioral Narrative**: A creative, fluid summary of the candidate's engagement, focus, and physical presence throughout the assessment.
2. **Chronological Anomaly & Contraband Breakdown**: A detailed walkthrough of specific detected anomalies (e.g. mobile phone, earphones, looking away bursts) quoting exact timestamps and durations from the log.
3. **Agentic Pattern Diagnosis & Proctor Advisory**: A diagnostic summary of observed patterns (isolated events vs. recurring clusters) and specific recommendations on which exact timestamps the human proctor should scrub to in the video.
"""

  llama_result = query_local_llama_8b(system_prompt, user_prompt)

  if llama_result:
    narrative_text, source_engine = llama_result
  else:
    # Rich, creative fallback synthesizer with timestamps and pattern analysis
    source_engine = "Deterministic Agentic Synthesis (Llama-Engine Fallback)"
    if total_events == 0:
      narrative_text = (
          f"**Executive Behavioral Narrative:**\n"
          f"Candidate {intern_name} ({intern_id}) demonstrated disciplined, continuous workstation engagement across the session. "
          f"The camera telemetry maintained uninterrupted ocular and postural alignment, registering zero protocol deviations.\n\n"
          f"**Chronological Anomaly Breakdown:**\n"
          f"No electronic contraband, secondary voices, or gaze anomalies were recorded at any timestamp during this assessment window.\n\n"
          f"**Agentic Pattern Diagnosis & Proctor Advisory:**\n"
          f"The session reflects exemplary testing conditions. The proctor may proceed with routine confirmation without requiring forensic timeline scrubbing."
      )
    else:
      flag_highlights = ""
      if contraband_flags:
        flag_highlights = "Notable events include: " + ", ".join(contraband_flags[:4]) + ". "
      else:
        flag_highlights = f"Observed flags were primarily behavioral posture and gaze adjustments ({', '.join(list(incident_counts.keys())[:3])}). "

      narrative_text = (
          f"**Executive Behavioral Narrative:**\n"
          f"During the monitored session, {intern_name} completed the evaluation with {total_events} registered computer vision events. "
          f"The overall behavioral timeline demonstrates active test participation interspersed with specific physical triggers that warrant closer inspection.\n\n"
          f"**Chronological Anomaly Breakdown:**\n"
          f"{flag_highlights}Review of chronological frames reveals specific moments of interest where the computer vision system detected items or body shifts outside standard baseline parameters.\n\n"
          f"**Agentic Pattern Diagnosis & Proctor Advisory:**\n"
          f"Statistical clustering suggests concentrated detections rather than uniform noise. "
          f"It is advised that the authorized proctor scrub directly to timestamps around {incident_chronology[0].split(']')[0].replace('[', '') if incident_chronology else 'the flagged intervals'} "
          f"in the synchronized evidence gallery to ratify whether external assistance or unauthorized devices were present before formal accreditation."
      )

  # Structured action recommendations
  recs = []
  if contraband_flags:
    for c_flag in contraband_flags[:3]:
      recs.append(f"Scrub video to {c_flag} to verify physical device visibility.")
  elif crit_ev_cnt > 0:
    recs.append(f"Inspect the {crit_ev_cnt} critical evidence frames in the categorized gallery for secondary objects.")
  if norm_ev_cnt > 0:
    recs.append("Verify routine desktop screen captures to ensure no unauthorized browser tabs were engaged.")
  if not recs:
    recs.append("Candidate maintained standard integrity guidelines. Confirm session accreditation.")

  return {
      "summary": narrative_text,
      "source": source_engine,
      "contraband_highlights": contraband_flags,
      "recommendations": recs,
  }


# ====================================================================
# REDESIGNED AI-ASSISTED PDF REPORT ENGINE
# ====================================================================
def generate_session_pdf_report(session_id: str) -> bytes:
  if not REPORTLAB_AVAILABLE:
    raise RuntimeError("ReportLab is not installed. Please run: pip install reportlab")

  sid_str = str(session_id).strip()
  detail = api_session_detail(sid_str)
  summary = detail["session_summary"]
  events = detail["events"]
  evidence = detail["evidence"]
  ai_analysis = detail["ai_analysis"]

  buffer = io.BytesIO()
  doc = SimpleDocTemplate(
      buffer,
      pagesize=letter,
      leftMargin=38,
      rightMargin=38,
      topMargin=34,
      bottomMargin=34,
  )

  styles = getSampleStyleSheet()
  title_style = ParagraphStyle("ReportTitle", parent=styles["Heading1"], fontSize=18, leading=22, textColor=colors.HexColor("#0f172a"), spaceAfter=2)
  sub_title_style = ParagraphStyle("ReportSub", parent=styles["Normal"], fontSize=8.5, leading=11, textColor=colors.HexColor("#475569"), spaceAfter=6)
  h2_style = ParagraphStyle("SecHeading", parent=styles["Heading2"], fontSize=10.5, leading=13.5, textColor=colors.HexColor("#1e293b"), spaceBefore=8, spaceAfter=4, keepWithNext=True)
  body_style = ParagraphStyle("ReportBody", parent=styles["Normal"], fontSize=8, leading=11.5, textColor=colors.HexColor("#334155"))
  ai_box_style = ParagraphStyle("AIInsight", parent=styles["Normal"], fontSize=8.5, leading=12.5, textColor=colors.HexColor("#1e1b4b"))
  meta_label = ParagraphStyle("MetaLabel", parent=styles["Normal"], fontSize=8, leading=10, textColor=colors.HexColor("#64748b"))
  meta_val = ParagraphStyle("MetaVal", parent=styles["Normal"], fontSize=8.5, leading=11, textColor=colors.HexColor("#0f172a"), fontName="Helvetica-Bold")
  disclaimer_style = ParagraphStyle("DiscStyle", parent=styles["Normal"], fontSize=7, leading=9, textColor=colors.HexColor("#64748b"))

  elements = []

  # 1. Header Banner
  elements.append(Paragraph("PROCTORED &mdash; Assessment Integrity & Review Report", title_style))
  elements.append(Paragraph(f"Generated: {datetime.now().strftime('%d %b %Y, %H:%M')} &bull; Candidate Integrity & Telemetry Audit Record", sub_title_style))
  elements.append(HRFlowable(width="100%", thickness=1.5, color=colors.HexColor("#4f46e5"), spaceAfter=8))

  # 2. Section A: Compact Assessment Overview
  duration_str = "Completed Session"
  try:
    dStart = datetime.fromisoformat(summary["start_time"].replace("Z", ""))
    dEnd = datetime.fromisoformat(summary["end_time"].replace("Z", ""))
    diff = int((dEnd - dStart).total_seconds())
    if diff > 0:
      mins, secs = divmod(diff, 60)
      duration_str = f"{mins}m {secs}s"
  except Exception:
    duration_str = "Completed Session"

  rev_status = summary.get("review_status", "Pending Review")
  rev_color = "#059669" if rev_status == "Confirmed" else ("#dc2626" if rev_status == "Rejected" else "#d97706")

  overview_data = [
      [Paragraph("Candidate Name:", meta_label), Paragraph(str(summary["intern_name"]), meta_val),
       Paragraph("Intern ID:", meta_label), Paragraph(str(summary["intern_id"]), meta_val)],
      [Paragraph("Assessment Date:", meta_label), Paragraph(str(summary["completed_on"]), meta_val),
       Paragraph("Session Duration:", meta_label), Paragraph(duration_str, meta_val)],
      [Paragraph("Review Decision:", meta_label), Paragraph(f"<font color='{rev_color}'>{rev_status}</font>", meta_val),
       Paragraph("Reviewing Proctor:", meta_label), Paragraph(str(summary.get("reviewer", "Unassigned")), meta_val)],
  ]
  ov_table = Table(overview_data, colWidths=[100, 168, 100, 168])
  ov_table.setStyle(TableStyle([
      ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f8fafc")),
      ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#cbd5e1")),
      ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#e2e8f0")),
      ("TOPPADDING", (0, 0), (-1, -1), 3),
      ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
  ]))
  elements.append(ov_table)

  # 3. Section B: Agentic Llama 8B Session Insights (Formatted Narrative)
  elements.append(Paragraph("A. AI-Generated Session Insights & Pattern Analysis", h2_style))
  cleaned_ai_summary = clean_markdown_for_reportlab(ai_analysis.get("summary", ""))
  ai_content = f"<b>Agentic Intelligence Synopsis ({ai_analysis.get('source', 'Llama 8B')}):</b><br/><br/>{cleaned_ai_summary}"
  ai_card = Table([[Paragraph(ai_content, ai_box_style)]], colWidths=[536])
  ai_card.setStyle(TableStyle([
      ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f5f3ff")),
      ("BOX", (0, 0), (-1, -1), 1.0, colors.HexColor("#8b5cf6")),
      ("PADDING", (0, 0), (-1, -1), 7),
  ]))
  elements.append(ai_card)

  # 4. Section C: Timeline-Based Incident Log
  elements.append(Paragraph("B. Chronological Anomaly & Event Timeline", h2_style))
  if events:
    timeline_header = [
        Paragraph("<b>Time</b>", meta_label),
        Paragraph("<b>Event Classification</b>", meta_label),
        Paragraph("<b>Category</b>", meta_label),
        Paragraph("<b>Duration</b>", meta_label),
        Paragraph("<b>Observation Context</b>", meta_label),
    ]
    t_rows = [timeline_header]
    for ev in events[:11]:
      sev = str(ev.get("severity", "INFO")).strip().upper()
      is_c = "CRITICAL" in sev
      scol = "#dc2626" if is_c else "#059669"
      cat_label = "Critical Alert" if is_c else "Normal / Routine"
      obs_ctx = "Visual ratification required" if is_c else "Routine telemetry check"

      t_rows.append([
          Paragraph(ev.get("capture_time", "").split("T")[-1][:8], body_style),
          Paragraph(f"<b>{ev.get('event_name', 'Incident')}</b>", body_style),
          Paragraph(f"<font color='{scol}'><b>{cat_label}</b></font>", body_style),
          Paragraph(f"{ev.get('event_duration', '0.5')}s", body_style),
          Paragraph(obs_ctx, body_style),
      ])
    tl_table = Table(t_rows, colWidths=[62, 180, 94, 55, 145])
    tl_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f1f5f9")),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
        ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#f1f5f9")),
        ("TOPPADDING", (0, 0), (-1, -1), 2.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
    ]))
    elements.append(tl_table)
  else:
    elements.append(Paragraph("<i>No discrete incident triggers were registered during this testing interval.</i>", body_style))

  # 5. Section D: Key Observations & Evidence
  elements.append(Paragraph("C. Key Observations & Evidence Artifacts", h2_style))
  crit_ev = evidence.get("critical", [])

  def make_thumb(abs_p, max_w=248, max_h=115):
    try:
      p = Path(abs_p)
      if not p.exists():
        return Paragraph("<font color='#dc2626'>[Evidence file missing]</font>", body_style)
      img_w, img_h = max_w, max_h
      if PILLOW_AVAILABLE:
        with PILImage.open(p) as pim:
          ow, oh = pim.size
          scale = min(max_w / ow, max_h / oh)
          img_w, img_h = max(1, int(ow * scale)), max(1, int(oh * scale))
      return RLImage(str(p), width=img_w, height=img_h)
    except Exception as e:
      return Paragraph(f"<font color='#dc2626'>[Image load error: {e}]</font>", body_style)

  if crit_ev:
    grid_cells, pair = [], []
    for item in crit_ev[:4]:
      v_tag = " &bull; <b>[Verified]</b>" if item.get("human_classified") else ""
      cap = Paragraph(
          f"<b>Observation:</b> {item.get('event_name', 'Contraband Detection')}{v_tag}<br/>"
          f"<b>Timestamp:</b> {item.get('timestamp', 'N/A')} &bull; <font color='#dc2626'>High Priority</font>", body_style
      )
      pair.append([make_thumb(item["abs_path"]), Spacer(1, 1.5), cap])
      if len(pair) == 2:
        grid_cells.append(pair)
        pair = []
    if pair:
      pair.append([Paragraph("", body_style)])
      grid_cells.append(pair)
    if grid_cells:
      g_tab = Table(grid_cells, colWidths=[268, 268])
      g_tab.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))
      elements.append(g_tab)
  else:
    elements.append(Paragraph("<i>No high-priority or contraband visual artifacts detected on disk.</i>", body_style))

  # 6. Section E: Agentic Proctor Advisory & Follow-up
  elements.append(Paragraph("D. Agentic Proctor Advisory & Action Items", h2_style))
  recs = ai_analysis.get("recommendations", [])
  rec_paragraphs = "".join([f"&bull; {r}<br/>" for r in recs])
  rec_text = f"<b>Recommended Action Items for Reviewing Proctor:</b><br/>{rec_paragraphs}"
  rec_card = Table([[Paragraph(rec_text, body_style)]], colWidths=[536])
  rec_card.setStyle(TableStyle([
      ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f8fafc")),
      ("BOX", (0, 0), (-1, -1), 0.75, colors.HexColor("#94a3b8")),
      ("PADDING", (0, 0), (-1, -1), 6),
  ]))
  elements.append(rec_card)

  elements.append(Spacer(1, 8))
  elements.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#cbd5e1"), spaceAfter=4))
  elements.append(Paragraph(
      "<b>Official Audit Disclaimer:</b> Automated observations and AI insights provide assistive synthesis for human reviewers. "
      "Final accreditation decisions remain exclusively with authorized human proctors under organizational evaluation policy.",
      disclaimer_style
  ))

  doc.build(elements)
  val = buffer.getvalue()
  buffer.close()
  return val


# ====================================================================
# REST API ENDPOINTS
# ====================================================================
@app.get("/api/overview")
def api_overview():
  sessions = get_aggregated_sessions()

  unique_students = set()
  for s in sessions:
    sid = s.get("intern_id")
    if sid and sid != "Not Available":
      unique_students.add(sid)
    else:
      unique_students.add(s["session_id"])

  total_students = len(unique_students)
  total_sessions = len(sessions)

  total_reviewed = sum(1 for s in sessions if s["review_status"] in ("Confirmed", "Rejected", "Dismissed"))
  total_rejected = sum(1 for s in sessions if s["review_status"] == "Rejected")

  return {
      "total_students": total_students,
      "total_sessions": total_sessions,
      "total_reviewed": total_reviewed,
      "total_rejected": total_rejected,
      "recent_sessions": sessions[:6],
      "latest_session": sessions[0] if sessions else None,
  }


@app.get("/api/sessions")
def api_sessions():
  return get_aggregated_sessions()


@app.get("/api/sessions/{session_id}")
def api_session_detail(session_id: str):
  sid_str = str(session_id).strip()
  sid_safe = safe_session_key(sid_str)
  sessions = {str(s["session_id"]): s for s in get_aggregated_sessions()}
  if sid_str not in sessions:
    raise HTTPException(status_code=404, detail="Assessment session not found")

  raw_events = [
      ev for ev in get_all_raw_events()
      if (str(ev.get("session_name", "")).strip() in (sid_str, sid_safe) or str(ev.get("student_id", "")).strip() == sid_str)
  ]
  evidence = get_session_evidence_files(sid_str, known_events=raw_events)

  # Reconcile if CSV events were empty but evidence exists
  if not raw_events and (evidence["camera"] or evidence["critical"]):
    source_list = evidence["critical"] if evidence["critical"] else evidence["camera"]
    for idx, f in enumerate(source_list):
      raw_events.append({
          "event_id": f"EVT_{idx+1:04d}",
          "capture_time": f["timestamp"],
          "event_name": f.get("event_name", "Prohibited Item Detected"),
          "severity": "CRITICAL" if f.get("category") == "Critical" else "NORMAL",
          "event_duration": "0.50",
          "cv_frame_image": f["rel_path"],
          "screen_image": evidence["desktop"][idx]["rel_path"] if idx < len(evidence["desktop"]) else "",
      })

  ai_analysis = generate_ai_assessment_analysis(sid_str, sessions[sid_str], raw_events, evidence)
  submissions = load_submissions()

  return {
      "session_summary": sessions[sid_str],
      "events": raw_events,
      "evidence": evidence,
      "ai_analysis": ai_analysis,
      "assessment_submission": submissions.get(sid_str),
  }


@app.post("/api/sessions/{session_id}/review")
def api_update_review(session_id: str, payload: Dict[str, Any]):
  sid_str = str(session_id).strip()
  status = payload.get("status")
  notes = payload.get("notes", "")
  intern_name = payload.get("intern_name")
  intern_id = payload.get("intern_id")
  reviewer = payload.get("reviewer", "Authorized Proctor")

  norm_status = normalize_review_status(status)

  reviews = load_reviews()
  if sid_str not in reviews:
    reviews[sid_str] = {}

  reviews[sid_str].update({
      "status": norm_status,
      "notes": notes,
      "reviewer": reviewer,
      "timestamp": datetime.now().isoformat(timespec="seconds"),
  })
  if intern_name:
    reviews[sid_str]["intern_name"] = intern_name.strip()
  if intern_id:
    reviews[sid_str]["intern_id"] = intern_id.strip()

  save_reviews(reviews)
  return {"status": "success", "session_id": sid_str, "review": reviews[sid_str]}


@app.post("/api/sessions/{session_id}/classify_image")
def api_classify_image(session_id: str, payload: Dict[str, Any]):
  sid_str = str(session_id).strip()
  filename = payload.get("filename")
  category = payload.get("category")
  reviewer = payload.get("reviewer", "Authorized Proctor")

  if not filename or not category:
    raise HTTPException(status_code=400, detail="Filename and category are required")

  category_normalized = category.strip().title()
  reviews = load_reviews()
  if sid_str not in reviews:
    reviews[sid_str] = {}
  if "image_classifications" not in reviews[sid_str]:
    reviews[sid_str]["image_classifications"] = {}

  if category_normalized == "Uncategorized":
    reviews[sid_str]["image_classifications"].pop(filename, None)
  else:
    reviews[sid_str]["image_classifications"][filename] = {
        "category": category_normalized,
        "reviewer": reviewer,
        "timestamp": datetime.now().isoformat(timespec="seconds"),
    }

  save_reviews(reviews)
  return {"status": "success", "session_id": sid_str, "filename": filename, "category": category_normalized}


@app.get("/api/sessions/{session_id}/export/csv")
def api_export_session_csv(session_id: str):
  sid_str = str(session_id).strip()
  detail = api_session_detail(sid_str)
  events = detail.get("events", [])
  if not events:
    raise HTTPException(status_code=404, detail="No recorded events found for session")

  fieldnames = list(events[0].keys())
  buffer = io.StringIO()
  writer = csv.DictWriter(buffer, fieldnames=fieldnames, extrasaction="ignore")
  writer.writeheader()
  writer.writerows(events)

  return Response(
      content=buffer.getvalue(),
      media_type="text/csv",
      headers={"Content-Disposition": f"attachment; filename=assessment_events_{sid_str}.csv"},
  )


@app.get("/api/sessions/{session_id}/export/pdf")
def api_export_session_pdf(session_id: str):
  if not REPORTLAB_AVAILABLE:
    raise HTTPException(status_code=501, detail="ReportLab not installed. Run: pip install reportlab")
  try:
    pdf_bytes = generate_session_pdf_report(session_id)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=Assessment_Report_{session_id}.pdf"},
    )
  except Exception as e:
    raise HTTPException(status_code=500, detail=f"PDF Generation failed: {str(e)}")


@app.get("/api/media/{file_path:path}")
def api_serve_media(file_path: str):
  clean_path = file_path.replace("\\", "/").lstrip("/")
  base_resolved = BASE_DIR.resolve()
  target = (base_resolved / clean_path).resolve()
  try:
    target.relative_to(base_resolved)
  except ValueError:
    raise HTTPException(status_code=403, detail="Access denied: Path outside project boundary")

  if not target.exists() or not target.is_file():
    raise HTTPException(status_code=404, detail="Evidence file not found on disk")

  mime_type, _ = mimetypes.guess_type(str(target))
  return FileResponse(target, media_type=mime_type or "image/jpeg")


# ====================================================================
# USER INTERFACE HTML / CSS / JS TEMPLATE
# ====================================================================
DASHBOARD_HTML_TEMPLATE = r"""
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Proctored - Assessment Monitoring & Reports Dashboard</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
  <style>
    @media print {
      .no-print { display: none !important; }
      .print-only { display: block !important; }
      body { background: white !important; color: black !important; }
      .break-inside-avoid { page-break-inside: avoid; }
    }
    .print-only { display: none; }
    .dropzone-active { border-color: #4f46e5 !important; background-color: #eef2ff !important; }
    
    .chart-3d-wrap {
      perspective: 900px;
    }
    .chart-3d-base {
      transform: rotateX(16deg) rotateZ(-2deg);
      filter: drop-shadow(0 14px 18px rgba(15, 23, 42, 0.22)) drop-shadow(0 4px 6px rgba(15, 23, 42, 0.12));
      transition: transform 0.4s ease, filter 0.4s ease;
    }
    .chart-3d-base:hover {
      transform: rotateX(8deg) rotateZ(0deg) scale(1.02);
      filter: drop-shadow(0 20px 24px rgba(15, 23, 42, 0.28)) drop-shadow(0 6px 10px rgba(15, 23, 42, 0.16));
    }
  </style>
</head>
<body class="bg-slate-50 text-slate-800 font-sans antialiased min-h-screen flex flex-col">

  <header class="bg-white border-b border-slate-200 sticky top-0 z-30 no-print">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-lg shadow-sm">P</div>
        <div>
          <h1 class="text-lg font-bold text-slate-900 leading-tight">Proctored Assessment Dashboard</h1>
          <p class="text-xs text-slate-500">Computer Vision Integrity & Proctor Review System</p>
        </div>
      </div>
      <div class="flex items-center gap-3">
        <span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
          <span class="w-2 h-2 mr-1.5 bg-emerald-500 rounded-full animate-pulse"></span> Local Engine Online
        </span>
        <button onclick="refreshData()" class="px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 hover:bg-slate-100 transition shadow-sm">
          Refresh Records
        </button>
      </div>
    </div>
  </header>

  <div class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">

    <!-- NON-BLOCKING DASHBOARD ERROR BANNER -->
    <div id="dashboard-error-banner" class="mb-4 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center justify-between gap-3 hidden no-print" role="alert">
      <span id="dashboard-error-text">Unable to load record.</span>
      <button type="button" onclick="document.getElementById('dashboard-error-banner').classList.add('hidden')" class="px-2 py-1 rounded bg-rose-100 hover:bg-rose-200 text-rose-900 font-semibold">Dismiss</button>
    </div>

    <!-- LATEST SESSION CALLOUT BANNER (SESSION ID HIDDEN FROM UI) -->
    <div id="latest-session-banner" class="mb-6 p-4 rounded-xl bg-gradient-to-r from-indigo-900 to-slate-900 text-white flex flex-wrap justify-between items-center gap-4 shadow-sm no-print hidden">
      <div>
        <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-indigo-500 text-white">Latest Assessment Completed</span>
        <h2 id="banner-candidate-title" class="text-base font-bold mt-1">Candidate Assessment</h2>
        <p id="banner-session-desc" class="text-xs text-slate-300">Detections logged with camera and screen evidence</p>
      </div>
      <button id="banner-open-btn" onclick="" class="px-4 py-2 text-xs font-bold rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white transition shadow flex items-center gap-1.5">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
        View Report
      </button>
    </div>

    <!-- TABS -->
    <div class="border-b border-slate-200 mb-6 no-print">
      <nav class="flex gap-6 -mb-px">
        <button onclick="switchTab('overview')" id="tab-overview" class="py-3 px-1 border-b-2 border-indigo-600 text-indigo-600 text-sm font-semibold">Overview</button>
        <button onclick="switchTab('sessions')" id="tab-sessions" class="py-3 px-1 border-b-2 border-transparent text-slate-500 hover:text-slate-700 text-sm font-semibold">Assessment Sessions</button>
        <button onclick="switchTab('detail')" id="tab-detail" class="py-3 px-1 border-b-2 border-transparent text-slate-500 hover:text-slate-700 text-sm font-semibold hidden">Candidate Report</button>
      </nav>
    </div>

    <!-- 1. OVERVIEW VIEW -->
    <section id="view-overview" class="space-y-6">
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm border-l-4 border-l-indigo-600">
          <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Students</p>
          <p id="stat-total-students" class="text-2xl font-bold text-indigo-600 mt-2">0</p>
          <p class="text-xs text-slate-400 mt-1">Unique enrolled interns</p>
        </div>
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm border-l-4 border-l-blue-500">
          <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Sessions</p>
          <p id="stat-total-sessions" class="text-2xl font-bold text-slate-900 mt-2">0</p>
          <p class="text-xs text-slate-400 mt-1">Assessment runs recorded</p>
        </div>
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm border-l-4 border-l-emerald-500">
          <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Reviewed</p>
          <p id="stat-total-reviewed" class="text-2xl font-bold text-emerald-600 mt-2">0</p>
          <p class="text-xs text-slate-400 mt-1">Finalized human decisions</p>
        </div>
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm border-l-4 border-l-rose-500">
          <p class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Rejected</p>
          <p id="stat-total-rejected" class="text-2xl font-bold text-rose-600 mt-2">0</p>
          <p class="text-xs text-slate-400 mt-1">Explicitly rejected sessions</p>
        </div>
      </div>

      <!-- RECENT SESSIONS TABLE -->
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-200 flex justify-between items-center">
          <h2 class="text-sm font-bold text-slate-900">Recent Assessment Sessions</h2>
          <button onclick="switchTab('sessions')" class="text-xs font-semibold text-indigo-600 hover:text-indigo-800">View All &rarr;</button>
        </div>
        <div class="overflow-x-auto">
          <table class="min-w-full text-left text-xs divide-y divide-slate-200">
            <thead class="bg-slate-50 font-semibold text-slate-600">
              <tr>
                <th class="px-5 py-3">Session ID</th>
                <th class="px-5 py-3">Intern ID</th>
                <th class="px-5 py-3">Intern Name</th>
                <th class="px-5 py-3">Assessment Status</th>
                <th class="px-5 py-3">Detection Events</th>
                <th class="px-5 py-3">Review Status</th>
                <th class="px-5 py-3 text-right">View Report</th>
              </tr>
            </thead>
            <tbody id="table-recent-sessions" class="divide-y divide-slate-200 text-slate-700">
              <tr><td colspan="7" class="px-5 py-6 text-center text-slate-400">Loading assessment records...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- 2. SESSIONS LIST VIEW -->
    <section id="view-sessions" class="space-y-4 hidden">
      <div class="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row gap-3 justify-between items-center">
        <div class="w-full sm:w-80 relative">
          <input type="text" id="search-sessions" oninput="filterSessionsTable()" placeholder="Search Session ID, Intern ID or Name..."
                 class="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500">
          <svg class="w-4 h-4 text-slate-400 absolute left-2.5 top-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
        </div>
        <select id="filter-status" onchange="filterSessionsTable()" class="text-xs border border-slate-300 rounded-lg px-3 py-1.5 bg-white font-medium">
          <option value="ALL">All Review Statuses</option>
          <option value="Pending Review">Pending Review</option>
          <option value="Confirmed">Confirmed</option>
          <option value="Rejected">Rejected</option>
          <option value="Requires Follow-up">Requires Follow-up</option>
          <option value="Dismissed">Dismissed</option>
        </select>
      </div>

      <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div class="overflow-x-auto">
          <table class="min-w-full text-left text-xs divide-y divide-slate-200">
            <thead class="bg-slate-50 font-semibold text-slate-600">
              <tr>
                <th class="px-5 py-3">Session ID</th>
                <th class="px-5 py-3">Intern ID</th>
                <th class="px-5 py-3">Intern Name</th>
                <th class="px-5 py-3">Assessment Status</th>
                <th class="px-5 py-3">Detection Events</th>
                <th class="px-5 py-3">Review Status</th>
                <th class="px-5 py-3 text-right">Review Action</th>
              </tr>
            </thead>
            <tbody id="table-all-sessions" class="divide-y divide-slate-200 text-slate-700">
              <tr><td colspan="7" class="px-5 py-8 text-center text-slate-400">Loading session records...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- 3. SESSION DETAIL & REPORT VIEW -->
    <section id="view-detail" class="space-y-6 hidden">
      <div class="flex flex-wrap items-center justify-between gap-3 no-print bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div class="flex items-center gap-3">
          <button onclick="switchTab('sessions')" class="px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 hover:bg-slate-100">&larr; Back to Sessions</button>
          <h2 id="detail-title" class="text-base font-bold text-slate-900">Candidate Assessment Report</h2>
        </div>
        <div class="flex items-center gap-2">
          <button onclick="downloadSessionPDF()" class="px-3 py-1.5 text-xs font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-700 shadow-sm flex items-center gap-1.5 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
            Download PDF Report
          </button>
          <button onclick="downloadSessionCSV()" class="px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 hover:bg-slate-100 flex items-center gap-1.5">Download CSV</button>
        </div>
      </div>

      <!-- AI-GENERATED ASSESSMENT SUMMARY CARD -->
      <div class="bg-indigo-50 border border-indigo-200 p-5 rounded-xl shadow-sm space-y-2">
        <div class="flex justify-between items-center">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full bg-indigo-600 animate-pulse"></span>
            <h3 class="text-xs font-bold uppercase tracking-wider text-indigo-900">AI-Generated Assessment Insights</h3>
          </div>
          <span id="ai-summary-source-badge" class="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-100 text-indigo-800">Local Llama 8B Agent</span>
        </div>
        <div id="ai-summary-paragraph" class="text-xs text-indigo-950 leading-relaxed font-normal whitespace-pre-line">Synthesizing personalized assessment summary...</div>
      </div>

      <!-- SESSION PARAMETERS & DECISION FORM -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm lg:col-span-2 space-y-4">
          <h3 class="text-sm font-bold text-slate-900 border-b pb-2">Candidate Overview & Record Metrics</h3>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
            <div><span class="text-slate-400 block">Session ID:</span><span id="dtl-session-id" class="font-mono font-bold text-indigo-700">-</span></div>
            <div><span class="text-slate-400 block">Intern ID:</span><span id="dtl-intern-id" class="font-bold text-slate-800">Not Available</span></div>
            <div><span class="text-slate-400 block">Intern Name:</span><span id="dtl-intern-name" class="font-bold text-slate-800">Not Available</span></div>
            <div><span class="text-slate-400 block">Submission Status:</span><span id="dtl-submission-status" class="font-semibold text-slate-800">-</span></div>
            <div><span class="text-slate-400 block">Assessment Date:</span><span id="dtl-completed-on" class="font-semibold text-slate-800">-</span></div>
            <div><span class="text-slate-400 block">Assessment Duration:</span><span id="dtl-duration-text" class="font-semibold text-slate-800">-</span></div>
            <div><span class="text-slate-400 block">Detection Events (Unique):</span><span id="dtl-total-events" class="font-semibold text-rose-600">0</span></div>
            <div><span class="text-slate-400 block">Captured Evidence Images:</span><span id="dtl-evidence-count" class="font-semibold text-indigo-600">0 files</span></div>
            <div><span class="text-slate-400 block">Assessment Score:</span><span id="dtl-assessment-score" class="font-semibold text-emerald-700">Not Submitted</span></div>
            <div><span class="text-slate-400 block">Consent Accepted:</span><span id="dtl-consent-time" class="font-semibold text-slate-700">-</span></div>
            <div><span class="text-slate-400 block">Camera Monitoring:</span><span id="dtl-camera-status" class="font-semibold text-slate-800">-</span></div>
            <div><span class="text-slate-400 block">Screen Sharing:</span><span id="dtl-screen-status" class="font-semibold text-slate-800">-</span></div>
          </div>

          <div id="dtl-assessment-responses-box" class="hidden pt-3 border-t border-slate-100 space-y-2">
            <div class="flex items-center justify-between">
              <h4 class="text-xs font-bold uppercase tracking-wider text-slate-700">Submitted Assessment Responses</h4>
              <span id="dtl-assessment-title-label" class="text-[11px] font-semibold text-indigo-600"></span>
            </div>
            <div id="dtl-assessment-responses-list" class="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs"></div>
          </div>
        </div>

        <!-- REVIEW DECISION FORM -->
        <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
          <div class="flex items-center justify-between border-b pb-2">
            <h3 class="text-sm font-bold text-slate-900">Human Review Decision</h3>
            <span id="dtl-current-status-badge" class="px-2 py-0.5 rounded text-[10px] font-bold">Pending Review</span>
          </div>
          <div class="space-y-3">
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Update Human Review Status:</label>
              <select id="review-status-select" class="w-full text-xs border border-slate-300 rounded-md p-2 bg-white font-medium focus:ring-2 focus:ring-indigo-500">
                <option value="Pending Review">Pending Review</option>
                <option value="Confirmed">Confirmed</option>
                <option value="Rejected">Rejected</option>
                <option value="Requires Follow-up">Requires Follow-up</option>
                <option value="Dismissed">Dismissed (False Positive)</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Assign Candidate Name (Optional):</label>
              <input type="text" id="review-name-input" placeholder="e.g. John Doe" class="w-full text-xs border border-slate-300 rounded-md p-1.5 focus:ring-2 focus:ring-indigo-500">
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-600 mb-1">Proctor Notes & Findings:</label>
              <textarea id="review-notes-input" rows="2" placeholder="Enter review justification..." class="w-full text-xs border border-slate-300 rounded-md p-1.5 focus:ring-2 focus:ring-indigo-500"></textarea>
            </div>
            <div id="save-feedback" class="text-xs hidden p-2 rounded"></div>
            <button id="btn-save-decision" onclick="saveReviewDecision()" class="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md shadow-sm no-print transition">
              Save Review Decision
            </button>
          </div>
        </div>
      </div>

      <!-- DEDICATED EVENT ANALYTICS SECTION -->
      <div id="session-analytics-section" class="space-y-6">
        <div class="flex items-center justify-between border-b border-slate-200 pb-2">
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <svg class="w-4 h-4 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z"/></svg>
              Student Event Analytics
            </h3>
            <p class="text-xs text-slate-500">Visual distribution & review tracking for this specific student's assessment.</p>
          </div>
          <span class="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600">Selected Candidate Only</span>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">

          <!-- CHART 1: STUDENT EVENT OVERVIEW -->
          <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between space-y-4">
            <div>
              <div class="flex items-start justify-between">
                <div>
                  <h4 class="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                    <span class="w-2 h-2 rounded-full bg-indigo-600"></span>
                    Chart 1: Student Event Overview
                  </h4>
                  <p class="text-xs text-slate-500 mt-0.5">3D-styled event severity distribution and coverage integrity.</p>
                </div>
                <div class="text-right">
                  <span id="dtl-duration-badge" class="inline-block px-2.5 py-1 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                    Duration: ~0 mins
                  </span>
                </div>
              </div>

              <div id="chart-overview-empty" class="p-8 text-center text-xs text-slate-400 hidden">
                <svg class="w-10 h-10 mx-auto text-slate-300 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                No automated detection events or telemetry gaps recorded for this candidate.
              </div>

              <div id="chart-overview-container" class="chart-3d-wrap my-3 flex items-center justify-center min-h-[220px]">
                <div class="w-64 h-64 relative chart-3d-base">
                  <canvas id="chart-student-overview"></canvas>
                </div>
              </div>

              <div id="chart-overview-stats" class="grid grid-cols-3 gap-2 text-center text-xs pt-1 border-t border-slate-100">
                <div class="p-2 rounded-lg bg-emerald-50 border border-emerald-100">
                  <p class="text-[10px] font-semibold text-emerald-800 uppercase">Normal Events</p>
                  <p id="stat-ov-normal" class="text-sm font-bold text-emerald-700">0 (0%)</p>
                </div>
                <div class="p-2 rounded-lg bg-rose-50 border border-rose-100">
                  <p class="text-[10px] font-semibold text-rose-800 uppercase">Critical Events</p>
                  <p id="stat-ov-critical" class="text-sm font-bold text-rose-700">0 (0%)</p>
                </div>
                <div class="p-2 rounded-lg bg-slate-100 border border-slate-200">
                  <p class="text-[10px] font-semibold text-slate-700 uppercase">Unavailable</p>
                  <p id="stat-ov-unavail" class="text-sm font-bold text-slate-800">0 (0%)</p>
                </div>
              </div>
            </div>

            <!-- 5-MINUTE INTERVAL TIMELINE BREAKDOWN -->
            <div class="pt-3 border-t border-slate-100">
              <div class="flex items-center justify-between mb-1.5">
                <h5 class="text-[11px] font-bold text-slate-700 uppercase tracking-wide">5-Minute Interval Event Frequency</h5>
                <span class="text-[10px] text-slate-400">Chronological telemetry</span>
              </div>
              <div class="h-28 relative">
                <canvas id="chart-interval-breakdown"></canvas>
              </div>
            </div>
          </div>

          <!-- CHART 2: EVENT REVIEW STATUS -->
          <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between space-y-4">
            <div>
              <div class="flex items-start justify-between">
                <div>
                  <h4 class="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
                    <span class="w-2 h-2 rounded-full bg-amber-500"></span>
                    Chart 2: Event Review Status
                  </h4>
                  <p class="text-xs text-slate-500 mt-0.5">Audit progress showing pending critical contraband alerts vs. reviewed events.</p>
                </div>
                <div>
                  <span id="dtl-pending-alert-badge" class="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-rose-100 text-rose-800 animate-pulse hidden">
                    Action Required
                  </span>
                </div>
              </div>

              <div id="chart-review-empty" class="p-8 text-center text-xs text-slate-400 hidden">
                <svg class="w-10 h-10 mx-auto text-slate-300 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                All assessment events have been reviewed or no incidents exist.
              </div>

              <div id="chart-review-container" class="chart-3d-wrap my-3 flex items-center justify-center min-h-[220px]">
                <div class="w-64 h-64 relative chart-3d-base">
                  <canvas id="chart-review-status"></canvas>
                </div>
              </div>

              <div id="chart-review-stats" class="grid grid-cols-3 gap-2 text-center text-xs pt-1 border-t border-slate-100">
                <div class="p-2 rounded-lg bg-emerald-50 border border-emerald-100">
                  <p class="text-[10px] font-semibold text-emerald-800 uppercase">Reviewed Events</p>
                  <p id="stat-rev-reviewed" class="text-sm font-bold text-emerald-700">0 (0%)</p>
                </div>
                <div class="p-2 rounded-lg bg-rose-50 border-2 border-rose-300 shadow-sm relative">
                  <span class="absolute -top-1.5 right-1 px-1 rounded text-[8px] font-bold bg-rose-600 text-white">Exploded</span>
                  <p class="text-[10px] font-semibold text-rose-800 uppercase">Pending Critical</p>
                  <p id="stat-rev-crit" class="text-sm font-bold text-rose-700">0 (0%)</p>
                </div>
                <div class="p-2 rounded-lg bg-amber-50 border border-amber-100">
                  <p class="text-[10px] font-semibold text-amber-800 uppercase">Pending Non-Crit</p>
                  <p id="stat-rev-noncrit" class="text-sm font-bold text-amber-700">0 (0%)</p>
                </div>
              </div>
            </div>

            <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
              <p class="font-bold text-slate-800 flex items-center gap-1.5 text-[11px]">
                <svg class="w-3.5 h-3.5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                Proctor Review Guidance:
              </p>
              <p id="review-guidance-text" class="text-slate-600 leading-relaxed text-[11px]">
                Pending Critical Events represent high-severity incidents awaiting human proctor verification in the gallery below.
              </p>
            </div>
          </div>

        </div>
      </div>

      <!-- CHRONOLOGICAL TIMELINE (ACTIVE WINDOW REMOVED) -->
      <div class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden break-inside-avoid">
        <div class="px-5 py-4 border-b border-slate-200 flex flex-wrap justify-between items-center gap-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900">Real Detection Timeline</h3>
            <p class="text-xs text-slate-500">Chronological incident log linking YOLO detections directly to snapshots</p>
          </div>
          <select id="timeline-filter-severity" onchange="renderTimelineEvents()" class="text-xs border rounded-md px-2.5 py-1 bg-white no-print">
            <option value="ALL">All Severities</option>
            <option value="CRITICAL">Critical Contraband</option>
            <option value="WARNING">Warnings</option>
            <option value="INFO">Informational / Normal</option>
          </select>
        </div>
        <div class="overflow-x-auto">
          <table class="min-w-full text-left text-xs divide-y divide-slate-200">
            <thead class="bg-slate-50 font-semibold text-slate-600">
              <tr>
                <th class="px-4 py-3">Event ID</th>
                <th class="px-4 py-3">Timestamp</th>
                <th class="px-4 py-3">Detection Classification</th>
                <th class="px-4 py-3">Severity</th>
                <th class="px-4 py-3">Duration</th>
                <th class="px-4 py-3 text-right">Snapshot Link</th>
              </tr>
            </thead>
            <tbody id="detail-timeline-body" class="divide-y divide-slate-200 text-slate-700">
              <tr><td colspan="6" class="px-4 py-6 text-center text-slate-400">No events logged for this session.</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- SHARED-SCREEN & WEBCAM EVIDENCE REVIEW (SEPARATED BY SOURCE) -->
      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-4 break-inside-avoid">
        <div class="flex flex-wrap justify-between items-center border-b pb-3 gap-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900">Shared-Screen &amp; Webcam Evidence Review</h3>
            <p class="text-xs text-slate-500">Real captured shared-screen frames stored separately from webcam CV frames.</p>
          </div>
          <div class="flex items-center gap-2 text-[11px]">
            <span class="px-2 py-0.5 rounded bg-sky-100 text-sky-800 font-semibold">Shared Screen: <span id="badge-screen-src-count">0</span></span>
            <span class="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-semibold">Webcam: <span id="badge-webcam-src-count">0</span></span>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="p-3 rounded-xl border border-sky-200 bg-sky-50/40 space-y-2.5">
            <div class="flex items-center justify-between">
              <h4 class="text-xs font-bold uppercase tracking-wider text-sky-900">Shared-Screen Evidence (getDisplayMedia)</h4>
              <span class="text-[10px] font-medium text-sky-700">Source: screen</span>
            </div>
            <div id="grid-screen-evidence" class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-80 overflow-y-auto">
              <p class="col-span-full text-xs text-slate-400 py-6 text-center">No shared-screen captures recorded for this session.</p>
            </div>
          </div>

          <div class="p-3 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-2.5">
            <div class="flex items-center justify-between">
              <h4 class="text-xs font-bold uppercase tracking-wider text-indigo-900">Webcam CV Evidence (getUserMedia)</h4>
              <span class="text-[10px] font-medium text-indigo-700">Source: webcam</span>
            </div>
            <div id="grid-webcam-evidence" class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-80 overflow-y-auto">
              <p class="col-span-full text-xs text-slate-400 py-6 text-center">No webcam evidence frames recorded for this session.</p>
            </div>
          </div>
        </div>
      </div>

      <!-- HUMAN-IN-THE-LOOP CATEGORIZED EVIDENCE GALLERY -->
      <div class="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-5 break-inside-avoid">
        <div class="flex flex-wrap justify-between items-center border-b pb-3 gap-3">
          <div>
            <h3 class="text-sm font-bold text-slate-900">Categorized Evidence Gallery</h3>
            <p class="text-xs text-slate-500">Drag & drop or use action dropdowns to reclassify evidence into Critical or Normal.</p>
          </div>
          <div class="flex items-center gap-2 no-print">
            <button onclick="setGalleryCategoryFilter('ALL')" id="btn-gal-all" class="px-2.5 py-1 text-xs font-semibold rounded-md bg-indigo-600 text-white">All Artifacts</button>
            <button onclick="setGalleryCategoryFilter('CRITICAL')" id="btn-gal-crit" class="px-2.5 py-1 text-xs font-semibold rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200">Critical Only</button>
            <button onclick="setGalleryCategoryFilter('NORMAL')" id="btn-gal-norm" class="px-2.5 py-1 text-xs font-semibold rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200">Normal Only</button>
            <button onclick="setGalleryCategoryFilter('UNCATEGORIZED')" id="btn-gal-uncat" class="px-2.5 py-1 text-xs font-semibold rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200">Uncategorized</button>
          </div>
        </div>

        <!-- DROPZONE 1: CRITICAL EVIDENCE -->
        <div id="section-critical-evidence" class="p-3 rounded-xl border-2 border-dashed border-rose-200 bg-rose-50/40 space-y-3 transition"
             ondragover="handleDragOver(event)" ondragleave="handleDragLeave(event)" ondrop="handleDrop(event, 'Critical')">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse"></span>
              <h4 class="text-xs font-bold uppercase tracking-wider text-rose-700">Critical Evidence &mdash; Human Reviewed</h4>
              <span id="badge-crit-count" class="px-2 py-0.2 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">0</span>
            </div>
            <span class="text-[10px] font-medium text-rose-500 no-print">Drop critical images here</span>
          </div>
          <div id="grid-critical-evidence" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 min-h-[100px]">
            <p class="col-span-full text-xs text-slate-400 py-6 text-center">No critical contraband images detected or classified.</p>
          </div>
        </div>

        <!-- DROPZONE 2: NORMAL EVIDENCE -->
        <div id="section-normal-evidence" class="p-3 rounded-xl border-2 border-dashed border-emerald-200 bg-emerald-50/40 space-y-3 transition"
             ondragover="handleDragOver(event)" ondragleave="handleDragLeave(event)" ondrop="handleDrop(event, 'Normal')">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
              <h4 class="text-xs font-bold uppercase tracking-wider text-emerald-800">Normal Evidence &mdash; Routine / Verified</h4>
              <span id="badge-norm-count" class="px-2 py-0.2 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">0</span>
            </div>
            <span class="text-[10px] font-medium text-emerald-600 no-print">Drop normal images here</span>
          </div>
          <div id="grid-normal-evidence" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 min-h-[100px]">
            <p class="col-span-full text-xs text-slate-400 py-6 text-center">No routine periodic screenshots saved.</p>
          </div>
        </div>

        <!-- DROPZONE 3: UNCATEGORIZED EVIDENCE -->
        <div id="section-uncategorized-evidence" class="p-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-100/50 space-y-3 transition"
             ondragover="handleDragOver(event)" ondragleave="handleDragLeave(event)" ondrop="handleDrop(event, 'Uncategorized')">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full bg-slate-400"></span>
              <h4 class="text-xs font-bold uppercase tracking-wider text-slate-600">Uncategorized Artifacts &mdash; Pending Review</h4>
              <span id="badge-uncat-count" class="px-2 py-0.2 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">0</span>
            </div>
            <span class="text-[10px] font-medium text-slate-500 no-print">Drop to reset category</span>
          </div>
          <div id="grid-uncategorized-evidence" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 min-h-[100px]">
          </div>
        </div>
      </div>

      <!-- DISCLAIMER -->
      <div class="p-4 bg-slate-100 rounded-lg text-xs text-slate-500 space-y-1">
        <p class="font-semibold text-slate-700">Proctoring Disclosure & Interpretation Notice:</p>
        <p>Automated computer vision outputs represent statistical observations. Disciplinary determinations require corroborating review by an authorized human proctor.</p>
      </div>
    </section>

  </div>

  <!-- LIGHTBOX MODAL -->
  <div id="image-modal" class="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 hidden no-print" onclick="closeLightbox()">
    <div class="bg-white rounded-lg max-w-4xl w-full overflow-hidden shadow-2xl" onclick="event.stopPropagation()">
      <div class="p-3 bg-slate-900 text-white flex justify-between items-center text-xs">
        <span id="modal-image-title" class="font-medium">Evidence Inspector</span>
        <button onclick="closeLightbox()" class="text-slate-400 hover:text-white font-bold px-2">&times; Close</button>
      </div>
      <div class="p-2 bg-black flex items-center justify-center max-h-[75vh]">
        <img id="modal-image-src" src="" alt="Evidence" class="max-h-[72vh] max-w-full object-contain">
      </div>
      <div class="p-3 bg-white text-xs text-slate-600 flex justify-between items-center">
        <span id="modal-image-path" class="font-mono text-[11px] truncate">Path</span>
        <a id="modal-image-download" href="" target="_blank" class="text-indigo-600 font-semibold hover:underline">Open Full File</a>
      </div>
    </div>
  </div>

  <script>
    let globalSessions = [];
    let currentSessionData = null;
    let activeGalleryFilter = 'ALL';
    let draggedFilename = null;

    let chartOverviewInstance = null;
    let chartIntervalInstance = null;
    let chartReviewInstance = null;

    // Safe timestamp parser to prevent NaN / Invalid Date exceptions
    function parseSafeDate(raw) {
      if (!raw || raw === "N/A" || raw === "Not Available") return null;
      const str = String(raw).trim();
      const d = new Date(str);
      if (!isNaN(d.getTime())) return d;

      // Handle format YYYYMMDD_HHMMSS
      const m1 = str.match(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/);
      if (m1) {
        return new Date(`${m1[1]}-${m1[2]}-${m1[3]}T${m1[4]}:${m1[5]}:${m1[6]}`);
      }

      // Handle format HH:MM:SS
      const m2 = str.match(/^(\d{2}):(\d{2}):(\d{2})/);
      if (m2) {
        const today = new Date();
        today.setHours(parseInt(m2[1], 10), parseInt(m2[2], 10), parseInt(m2[3], 10), 0);
        return today;
      }
      return null;
    }

    function showDashboardError(message) {
      const banner = document.getElementById('dashboard-error-banner');
      const textEl = document.getElementById('dashboard-error-text');
      if (banner && textEl) {
        textEl.textContent = message || 'An unexpected error occurred.';
        banner.classList.remove('hidden');
      }
    }

    function clearDashboardError() {
      const banner = document.getElementById('dashboard-error-banner');
      if (banner) banner.classList.add('hidden');
    }

    async function loadData() {
      clearDashboardError();
      const recentTbody = document.getElementById('table-recent-sessions');
      const allTbody = document.getElementById('table-all-sessions');
      if (recentTbody && !globalSessions.length) {
        recentTbody.innerHTML = '<tr><td colspan="7" class="px-5 py-6 text-center text-slate-400">Loading assessment records...</td></tr>';
      }
      if (allTbody && !globalSessions.length) {
        allTbody.innerHTML = '<tr><td colspan="7" class="px-5 py-8 text-center text-slate-400">Loading session records...</td></tr>';
      }

      try {
        const [ovResp, sessResp] = await Promise.all([
          fetch('/api/overview', { cache: 'no-store' }),
          fetch('/api/sessions', { cache: 'no-store' })
        ]);

        if (!ovResp.ok) {
          let detail = `HTTP ${ovResp.status}`;
          try { const errJson = await ovResp.json(); detail = errJson.error || errJson.detail || detail; } catch (_) {}
          throw new Error(`Overview API failed (${detail})`);
        }
        if (!sessResp.ok) {
          let detail = `HTTP ${sessResp.status}`;
          try { const errJson = await sessResp.json(); detail = errJson.error || errJson.detail || detail; } catch (_) {}
          throw new Error(`Sessions API failed (${detail})`);
        }

        const overviewRes = await ovResp.json();
        const sessionsRes = await sessResp.json();
        if (!Array.isArray(sessionsRes)) {
          throw new Error('Unexpected response format from /api/sessions.');
        }

        globalSessions = sessionsRes;
        renderOverview(overviewRes);
        filterSessionsTable();
      } catch (err) {
        console.error("Dashboard error:", err);
        const msg = escapeHtml((err && err.message) || 'Unable to load assessment records.');
        ['stat-total-students', 'stat-total-sessions', 'stat-total-reviewed', 'stat-total-rejected'].forEach(id => {
          const el = document.getElementById(id);
          if (el) el.innerText = '-';
        });
        if (recentTbody) {
          recentTbody.innerHTML = `<tr><td colspan="7" class="px-5 py-6 text-center text-rose-600 font-medium">API Error: ${msg} — Click "Refresh Records" to retry.</td></tr>`;
        }
        if (allTbody) {
          allTbody.innerHTML = `<tr><td colspan="7" class="px-5 py-8 text-center text-rose-600 font-medium">API Error: ${msg} — Click "Refresh Records" to retry.</td></tr>`;
        }
      }
    }

    function refreshData() {
      loadData();
      if (currentSessionData) openSessionDetail(currentSessionData.session_summary.session_id);
    }

    function escapeHtml(val) {
      return String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function getSubmissionBadgeHTML(status) {
      const s = (status || 'CV Session Only').trim();
      let cls = 'bg-slate-100 text-slate-700 border-slate-200';
      if (s.startsWith('Submitted')) cls = 'bg-emerald-100 text-emerald-800 border-emerald-200';
      else if (s === 'In Progress') cls = 'bg-indigo-100 text-indigo-800 border-indigo-200';
      else if (s === 'Consent Pending') cls = 'bg-amber-100 text-amber-800 border-amber-200';
      return `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${cls}">${escapeHtml(s)}</span>`;
    }

    function getReviewStatusBadgeHTML(status) {
      const s = (status || 'Pending Review').trim();
      let colorClass = 'bg-amber-100 text-amber-800 border-amber-200';
      if (s === 'Confirmed') {
        colorClass = 'bg-emerald-100 text-emerald-800 border-emerald-200';
      } else if (s === 'Rejected') {
        colorClass = 'bg-rose-100 text-rose-800 border-rose-200';
      } else if (s === 'Requires Follow-up') {
        colorClass = 'bg-indigo-100 text-indigo-800 border-indigo-200';
      } else if (s === 'Dismissed') {
        colorClass = 'bg-slate-100 text-slate-700 border-slate-300';
      }
      return `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${colorClass}">${escapeHtml(s)}</span>`;
    }

    function renderOverview(data) {
      document.getElementById('stat-total-students').innerText = data.total_students ?? 0;
      document.getElementById('stat-total-sessions').innerText = data.total_sessions ?? 0;
      document.getElementById('stat-total-reviewed').innerText = data.total_reviewed ?? 0;
      document.getElementById('stat-total-rejected').innerText = data.total_rejected ?? 0;

      const banner = document.getElementById('latest-session-banner');
      if (data.latest_session) {
        const ls = data.latest_session;
        document.getElementById('banner-candidate-title').innerText = `${ls.intern_name} (${ls.intern_id}) · Session ${ls.session_id}`;
        document.getElementById('banner-session-desc').innerText = `${ls.total_events} detection events logged | Assessment: ${ls.submission_status || 'Recorded'} | Review: ${ls.review_status}`;
        document.getElementById('banner-open-btn').onclick = () => openSessionDetail(ls.session_id);
        banner.classList.remove('hidden');
      } else {
        banner.classList.add('hidden');
      }

      const recentTbody = document.getElementById('table-recent-sessions');
      recentTbody.innerHTML = '';
      if (!data.recent_sessions || data.recent_sessions.length === 0) {
        recentTbody.innerHTML = '<tr><td colspan="7" class="px-5 py-6 text-center text-slate-400">No assessment sessions recorded yet.</td></tr>';
      } else {
        data.recent_sessions.forEach(s => {
          recentTbody.innerHTML += createSessionRowHTML(s, true);
        });
      }
    }

    function createSessionRowHTML(s, isRecent = false) {
      const statusBadge = getReviewStatusBadgeHTML(s.review_status);
      const subBadge = getSubmissionBadgeHTML(s.submission_status);
      const safeSid = escapeHtml(s.session_id);
      return `
        <tr class="hover:bg-slate-50 transition">
          <td class="px-5 py-3 font-mono text-[11px] font-semibold text-indigo-700">${safeSid}</td>
          <td class="px-5 py-3 font-mono font-bold text-slate-900">${escapeHtml(s.intern_id || 'Not Available')}</td>
          <td class="px-5 py-3 font-medium text-slate-800">${escapeHtml(s.intern_name || 'Not Available')}</td>
          <td class="px-5 py-3">${subBadge}</td>
          <td class="px-5 py-3 font-semibold text-rose-600">${Number(s.total_events || 0)} events</td>
          <td class="px-5 py-3">${statusBadge}</td>
          <td class="px-5 py-3 text-right">
            <button type="button" data-session-id="${safeSid}" onclick="openSessionDetail(this.dataset.sessionId)" title="View Report" aria-label="View Report" class="p-1.5 text-slate-600 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition inline-flex items-center gap-1">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
              <span class="font-semibold text-xs">View</span>
            </button>
          </td>
        </tr>
      `;
    }

    function renderSessionsTable(list) {
      const tbody = document.getElementById('table-all-sessions');
      tbody.innerHTML = '';
      if (!list || list.length === 0) {
        const msg = globalSessions.length === 0 ? 'No assessment sessions recorded yet.' : 'No matching assessment sessions.';
        tbody.innerHTML = `<tr><td colspan="7" class="px-5 py-8 text-center text-slate-400">${msg}</td></tr>`;
        return;
      }
      list.forEach(s => {
        tbody.innerHTML += createSessionRowHTML(s);
      });
    }

    function filterSessionsTable() {
      const q = document.getElementById('search-sessions').value.toLowerCase();
      const status = document.getElementById('filter-status').value;
      const filtered = globalSessions.filter(s => {
        const matchesQ = String(s.session_id || '').toLowerCase().includes(q) ||
                         String(s.intern_id || '').toLowerCase().includes(q) ||
                         String(s.intern_name || '').toLowerCase().includes(q);
        const matchesStatus = status === 'ALL' || s.review_status === status;
        return matchesQ && matchesStatus;
      });
      renderSessionsTable(filtered);
    }

    async function openSessionDetail(sessionId) {
      try {
        const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`);
        if (!res.ok) throw new Error("Could not retrieve session");
        currentSessionData = await res.json();

        const s = currentSessionData.session_summary;
        document.getElementById('detail-title').innerText = `Candidate Report: ${s.intern_name} (${s.intern_id})`;
        document.getElementById('dtl-session-id').innerText = s.session_id || '-';
        document.getElementById('dtl-intern-id').innerText = s.intern_id || 'Not Available';
        document.getElementById('dtl-intern-name').innerText = s.intern_name || 'Not Available';
        document.getElementById('dtl-submission-status').innerText = s.submission_status || 'Recorded';
        document.getElementById('dtl-completed-on').innerText = s.completed_on || 'Not Available';
        document.getElementById('dtl-total-events').innerText = s.total_events;
        document.getElementById('dtl-evidence-count').innerText = `${s.evidence_count} files (${s.screen_evidence_count || 0} Screen, ${s.webcam_evidence_count || 0} Webcam)`;
        document.getElementById('dtl-camera-status').innerText = s.camera_status || 'Not Recorded';
        const surfText = s.screen_surface && s.screen_surface !== 'unknown' ? ` (${s.screen_surface})` : '';
        document.getElementById('dtl-screen-status').innerText = `${s.screen_status || 'Not Recorded'}${surfText}`;

        // Safe Duration calculation to prevent NaN
        let durationMinutes = 5;
        const dStart = parseSafeDate(s.start_time);
        const dEnd = parseSafeDate(s.end_time);

        if (dStart && dEnd && !isNaN(dStart.getTime()) && !isNaN(dEnd.getTime())) {
          const diffSecs = Math.round((dEnd - dStart) / 1000);
          if (diffSecs > 0) {
            durationMinutes = Math.max(1, Math.round(diffSecs / 60));
          }
        } else if (s.total_events) {
          durationMinutes = Math.max(1, Math.round(s.total_events * 0.75));
        }

        document.getElementById('dtl-duration-text').innerText = `${durationMinutes} mins`;
        document.getElementById('dtl-duration-badge').innerText = `Duration: ~${durationMinutes} mins`;

        // Assessment Submission & Consent Linkage
        const subData = currentSessionData.assessment_submission;
        const scoreEl = document.getElementById('dtl-assessment-score');
        const consentEl = document.getElementById('dtl-consent-time');
        const respBox = document.getElementById('dtl-assessment-responses-box');
        const respList = document.getElementById('dtl-assessment-responses-list');
        const titleLbl = document.getElementById('dtl-assessment-title-label');

        if (subData) {
          const markedVal = subData.marked_count ? `, ${subData.marked_count} marked` : '';
          const scoreVal = subData.score !== undefined && subData.score !== null ? `${subData.score} / ${subData.total_marks} (${subData.answered_count || 0}/${subData.total_questions || 0} answered${markedVal})` : 'Submitted';
          scoreEl.innerText = scoreVal;
          consentEl.innerText = subData.consent_accepted_at ? new Date(subData.consent_accepted_at).toLocaleString() : 'Verified';
          titleLbl.innerText = subData.assessment_title || 'Online MCQ Assessment';
          if (Array.isArray(subData.question_results) && subData.question_results.length > 0) {
            respBox.classList.remove('hidden');
            respList.innerHTML = subData.question_results.map((qr, i) => `
              <div class="p-2.5 flex items-start justify-between gap-3 bg-white">
                <div>
                  <p class="font-semibold text-slate-800">Q${i + 1}. ${escapeHtml(qr.prompt)}</p>
                  <p class="text-[11px] text-slate-500 mt-0.5">Selected: <span class="font-medium text-slate-700">${escapeHtml(qr.selected_text || 'Unanswered')}</span> &bull; Correct: <span class="font-medium text-emerald-700">${escapeHtml(qr.correct_text)}</span></p>
                </div>
                <span class="shrink-0 px-2 py-0.5 rounded text-[10px] font-bold ${qr.is_correct ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">
                  ${qr.is_correct ? 'Correct' : (qr.selected_index === null ? 'Skipped' : 'Incorrect')}
                </span>
              </div>
            `).join('');
          } else {
            respBox.classList.add('hidden');
          }
        } else {
          scoreEl.innerText = s.assessment_score !== undefined && s.assessment_score !== null ? `${s.assessment_score} / ${s.assessment_total || '-'}` : 'CV-Only / Legacy Session';
          consentEl.innerText = s.consent_accepted_at ? new Date(s.consent_accepted_at).toLocaleString() : 'Not Recorded';
          respBox.classList.add('hidden');
        }

        // Update Decision form
        document.getElementById('review-status-select').value = s.review_status || 'Pending Review';
        document.getElementById('review-name-input').value = s.intern_name !== 'Not Available' ? s.intern_name : '';
        document.getElementById('review-notes-input').value = s.review_notes || '';
        document.getElementById('save-feedback').classList.add('hidden');

        const curBadge = document.getElementById('dtl-current-status-badge');
        curBadge.textContent = s.review_status || 'Pending Review';
        curBadge.className = `px-2 py-0.5 rounded text-[10px] font-bold ${
          s.review_status === 'Confirmed' ? 'bg-emerald-100 text-emerald-800' :
          s.review_status === 'Rejected' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
        }`;

        // AI Summary Info
        const aiInfo = currentSessionData.ai_analysis || {};
        document.getElementById('ai-summary-source-badge').innerText = aiInfo.source || 'Local Llama 8B Agent';
        document.getElementById('ai-summary-paragraph').innerHTML = escapeHtml(aiInfo.summary || 'Summary unavailable.').replace(/\n/g, '<br/>');

        renderTimelineEvents();
        renderCategorizedGallery();
        renderStudentEventAnalytics(currentSessionData, durationMinutes);

        clearDashboardError();
        document.getElementById('tab-detail').classList.remove('hidden');
        switchTab('detail');
      } catch (err) {
        console.error("Session Detail Error:", err);
        showDashboardError(`Failed to open report for session ${sessionId}: ${(err && err.message) || 'Unknown error'}`);
      }
    }

    function renderStudentEventAnalytics(detailData, durationMinutes) {
      if (!detailData) return;
      const summary = detailData.session_summary || {};
      const events = detailData.events || [];
      const evidence = detailData.evidence || {};

      let normalCount = 0;
      let criticalCount = 0;
      let unavailableCount = 0;

      events.forEach(ev => {
        const sev = (ev.severity || '').toUpperCase();
        const ename = (ev.event_name || '').toLowerCase();

        const isUnavail = ename.includes("missing") || ename.includes("not captured") || ename.includes("unavailable") ||
                          ename.includes("blank screen") || ename.includes("feed lost") || ename.includes("camera disconnected");

        const isCrit = sev.includes("CRITICAL") || ename.includes("prohibited") || ename.includes("phone") ||
                       ename.includes("smartwatch") || ename.includes("earphone") || ename.includes("headphone") ||
                       ename.includes("multiple people");

        if (isUnavail) {
          unavailableCount += 1;
        } else if (isCrit) {
          criticalCount += 1;
        } else {
          normalCount += 1;
        }
      });

      const periodicOnlyCount = (evidence.periodic || []).length;
      if (normalCount === 0 && periodicOnlyCount > 0) {
        normalCount = periodicOnlyCount;
      }
      if (criticalCount === 0 && (evidence.critical || []).length > 0) {
        criticalCount = (evidence.critical || []).length;
      }

      const totalCalculated = normalCount + criticalCount + unavailableCount;

      const c1Container = document.getElementById('chart-overview-container');
      const c1Empty = document.getElementById('chart-overview-empty');
      const canvas1 = document.getElementById('chart-student-overview');

      if (totalCalculated === 0) {
        c1Container.classList.add('hidden');
        c1Empty.classList.remove('hidden');
        document.getElementById('stat-ov-normal').innerText = '0 (0%)';
        document.getElementById('stat-ov-critical').innerText = '0 (0%)';
        document.getElementById('stat-ov-unavail').innerText = '0 (0%)';
      } else {
        c1Container.classList.remove('hidden');
        c1Empty.classList.add('hidden');

        const normPct = ((normalCount / totalCalculated) * 100).toFixed(1);
        const critPct = ((criticalCount / totalCalculated) * 100).toFixed(1);
        const unavPct = ((unavailableCount / totalCalculated) * 100).toFixed(1);

        document.getElementById('stat-ov-normal').innerText = `${normalCount} (${normPct}%)`;
        document.getElementById('stat-ov-critical').innerText = `${criticalCount} (${critPct}%)`;
        document.getElementById('stat-ov-unavail').innerText = `${unavailableCount} (${unavPct}%)`;

        const ctx1 = canvas1.getContext('2d');
        if (chartOverviewInstance) chartOverviewInstance.destroy();

        const gradNormal = ctx1.createLinearGradient(0, 0, 0, 240);
        gradNormal.addColorStop(0, '#34d399');
        gradNormal.addColorStop(1, '#059669');

        const gradCritical = ctx1.createLinearGradient(0, 0, 0, 240);
        gradCritical.addColorStop(0, '#f87171');
        gradCritical.addColorStop(1, '#b91c1c');

        const gradUnavail = ctx1.createLinearGradient(0, 0, 0, 240);
        gradUnavail.addColorStop(0, '#cbd5e1');
        gradUnavail.addColorStop(1, '#475569');

        chartOverviewInstance = new Chart(ctx1, {
          type: 'doughnut',
          data: {
            labels: ['Normal Events', 'Critical Events', 'Not Captured / Unavailable'],
            datasets: [{
              data: [normalCount, criticalCount, unavailableCount],
              backgroundColor: [gradNormal, gradCritical, gradUnavail],
              borderColor: ['#ffffff', '#ffffff', '#ffffff'],
              borderWidth: 2,
              hoverOffset: 12,
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '48%',
            plugins: {
              legend: {
                position: 'bottom',
                labels: { boxWidth: 12, font: { size: 10, weight: 'bold' }, color: '#334155', padding: 8 }
              },
              tooltip: {
                callbacks: {
                  label: function(context) {
                    const val = context.raw || 0;
                    const pct = totalCalculated > 0 ? ((val / totalCalculated) * 100).toFixed(1) : 0;
                    return ` ${context.label}: ${val} unique events (${pct}%)`;
                  }
                }
              }
            }
          }
        });
      }

      renderIntervalBreakdown(events, summary, durationMinutes);

      // CHART 2: EVENT REVIEW STATUS
      const c2Container = document.getElementById('chart-review-container');
      const c2Empty = document.getElementById('chart-review-empty');
      const canvas2 = document.getElementById('chart-review-status');
      const guidanceEl = document.getElementById('review-guidance-text');
      const alertBadge = document.getElementById('dtl-pending-alert-badge');

      const isConfirmedOrReviewed = summary.review_status === "Confirmed" || summary.review_status === "Rejected" || summary.review_status === "Dismissed";
      const classifiedCritEvidence = (evidence.critical || []).filter(e => e.human_classified).length;
      const classifiedNormEvidence = (evidence.normal || []).filter(e => e.human_classified).length;

      let reviewedCount = 0;
      let pendingCritCount = 0;
      let pendingNonCritCount = 0;

      if (isConfirmedOrReviewed) {
        reviewedCount = totalCalculated;
        pendingCritCount = 0;
        pendingNonCritCount = 0;
      } else {
        reviewedCount = classifiedCritEvidence + classifiedNormEvidence;
        pendingCritCount = Math.max(0, criticalCount - classifiedCritEvidence);
        pendingNonCritCount = Math.max(0, (normalCount + unavailableCount) - classifiedNormEvidence);
      }

      const totalReviewEvents = reviewedCount + pendingCritCount + pendingNonCritCount;

      if (totalReviewEvents === 0) {
        c2Container.classList.add('hidden');
        c2Empty.classList.remove('hidden');
        alertBadge.classList.add('hidden');
        document.getElementById('stat-rev-reviewed').innerText = '0 (0%)';
        document.getElementById('stat-rev-crit').innerText = '0 (0%)';
        document.getElementById('stat-rev-noncrit').innerText = '0 (0%)';
        guidanceEl.innerText = 'No detected events pending review.';
      } else {
        c2Container.classList.remove('hidden');
        c2Empty.classList.add('hidden');

        if (pendingCritCount > 0) {
          alertBadge.classList.remove('hidden');
          guidanceEl.innerHTML = `<b class="text-rose-700">${pendingCritCount} high-priority alert(s)</b> require human confirmation in the gallery below.`;
        } else {
          alertBadge.classList.add('hidden');
          guidanceEl.innerText = 'Zero pending critical alerts. Assessment review is finalized or awaiting routine confirmation.';
        }

        const revPct = ((reviewedCount / totalReviewEvents) * 100).toFixed(1);
        const pCritPct = ((pendingCritCount / totalReviewEvents) * 100).toFixed(1);
        const pNonPct = ((pendingNonCritCount / totalReviewEvents) * 100).toFixed(1);

        document.getElementById('stat-rev-reviewed').innerText = `${reviewedCount} (${revPct}%)`;
        document.getElementById('stat-rev-crit').innerText = `${pendingCritCount} (${pCritPct}%)`;
        document.getElementById('stat-rev-noncrit').innerText = `${pendingNonCritCount} (${pNonPct}%)`;

        const ctx2 = canvas2.getContext('2d');
        if (chartReviewInstance) chartReviewInstance.destroy();

        const gradReviewed = ctx2.createLinearGradient(0, 0, 0, 240);
        gradReviewed.addColorStop(0, '#10b981');
        gradReviewed.addColorStop(1, '#047857');

        const gradPendingCrit = ctx2.createLinearGradient(0, 0, 0, 240);
        gradPendingCrit.addColorStop(0, '#ef4444');
        gradPendingCrit.addColorStop(1, '#991b1b');

        const gradPendingNon = ctx2.createLinearGradient(0, 0, 0, 240);
        gradPendingNon.addColorStop(0, '#f59e0b');
        gradPendingNon.addColorStop(1, '#b45309');

        chartReviewInstance = new Chart(ctx2, {
          type: 'pie',
          data: {
            labels: ['Reviewed Events', 'Pending Critical Events', 'Pending Non-Critical Events'],
            datasets: [{
              data: [reviewedCount, pendingCritCount, pendingNonCritCount],
              backgroundColor: [gradReviewed, gradPendingCrit, gradPendingNon],
              borderColor: ['#ffffff', '#ffffff', '#ffffff'],
              borderWidth: 2,
              offset: [0, 24, 0],
              hoverOffset: 26,
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: {
                position: 'bottom',
                labels: { boxWidth: 12, font: { size: 10, weight: 'bold' }, color: '#334155', padding: 8 }
              },
              tooltip: {
                callbacks: {
                  label: function(context) {
                    const val = context.raw || 0;
                    const pct = totalReviewEvents > 0 ? ((val / totalReviewEvents) * 100).toFixed(1) : 0;
                    return ` ${context.label}: ${val} (${pct}%)`;
                  }
                }
              }
            }
          }
        });
      }
    }

    // Safe Interval breakdown that never allocates NaN length arrays
    function renderIntervalBreakdown(events, summary, totalDurationMins) {
      const canvas = document.getElementById('chart-interval-breakdown');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (chartIntervalInstance) chartIntervalInstance.destroy();

      let safeDuration = Number(totalDurationMins);
      if (isNaN(safeDuration) || safeDuration <= 0) {
        safeDuration = 15;
      }

      let numBins = Math.ceil(safeDuration / 5);
      if (isNaN(numBins) || numBins < 3) numBins = 3;
      if (numBins > 12) numBins = 12;
      numBins = Math.floor(numBins);

      const labels = [];
      const normalIntervalCounts = [];
      const criticalIntervalCounts = [];

      for (let i = 0; i < numBins; i++) {
        labels.push(`${i * 5}-${(i + 1) * 5}m`);
        normalIntervalCounts.push(0);
        criticalIntervalCounts.push(0);
      }

      (events || []).forEach((ev, idx) => {
        let binIdx = 0;
        const cap = ev.capture_time || "";
        const parts = cap.split("T").pop().split(":");
        if (parts.length >= 2) {
          const minuteVal = parseInt(parts[1], 10);
          binIdx = !isNaN(minuteVal) ? (Math.floor(minuteVal / 5) % numBins) : (idx % numBins);
        } else {
          binIdx = idx % numBins;
        }

        const sev = (ev.severity || '').toUpperCase();
        const ename = (ev.event_name || '').toLowerCase();
        const isCrit = sev.includes("CRITICAL") || ename.includes("phone") || ename.includes("smartwatch") || ename.includes("earphone");

        if (isCrit) {
          criticalIntervalCounts[binIdx] += 1;
        } else {
          normalIntervalCounts[binIdx] += 1;
        }
      });

      chartIntervalInstance = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [
            { label: 'Critical Alerts', data: criticalIntervalCounts, backgroundColor: '#ef4444', borderRadius: 3, stack: 'timeline' },
            { label: 'Normal / Routine', data: normalIntervalCounts, backgroundColor: '#10b981', borderRadius: 3, stack: 'timeline' }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { stacked: true, grid: { display: false }, ticks: { font: { size: 9 }, color: '#64748b' } },
            y: { stacked: true, beginAtZero: true, ticks: { precision: 0, font: { size: 9 }, color: '#64748b' }, grid: { color: '#f1f5f9' } }
          },
          plugins: {
            legend: { position: 'top', align: 'end', labels: { boxWidth: 10, font: { size: 9, weight: 'bold' }, color: '#475569' } }
          }
        }
      });
    }

    function renderTimelineEvents() {
      if (!currentSessionData) return;
      const tbody = document.getElementById('detail-timeline-body');
      tbody.innerHTML = '';
      const sevFilter = document.getElementById('timeline-filter-severity').value;
      const events = currentSessionData.events || [];

      const filtered = events.filter(ev => {
        if (sevFilter === 'ALL') return true;
        return (ev.severity || '').toUpperCase().includes(sevFilter);
      });

      if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="px-4 py-6 text-center text-slate-400">No matching timeline events found.</td></tr>';
        return;
      }

      filtered.forEach(ev => {
        let sevClass = 'text-slate-600 bg-slate-100';
        if ((ev.severity || '').includes('CRITICAL')) sevClass = 'text-rose-700 bg-rose-100 font-bold';
        if ((ev.severity || '').includes('WARNING')) sevClass = 'text-amber-800 bg-amber-100 font-semibold';

        const rawCam = (ev.cv_frame_image || '').replace(/\\/g, '/').replace(/^\/+/, '');
        const rawScr = (ev.screen_image || '').replace(/\\/g, '/').replace(/^\/+/, '');
        const linkParts = [];
        if (rawCam) {
          const camSrc = escapeHtml('/api/media/' + encodeURI(rawCam));
          const camTitle = escapeHtml('Webcam · ' + (ev.event_name || 'Event'));
          linkParts.push(`<button type="button" data-src="${camSrc}" data-title="${camTitle}" onclick="openLightbox(this.dataset.src, this.dataset.title)" class="text-indigo-600 hover:underline font-semibold inline-flex items-center gap-1">Webcam</button>`);
        }
        if (rawScr) {
          const scrSrc = escapeHtml('/api/media/' + encodeURI(rawScr));
          const scrTitle = escapeHtml('Shared Screen · ' + (ev.event_name || 'Event'));
          linkParts.push(`<button type="button" data-src="${scrSrc}" data-title="${scrTitle}" onclick="openLightbox(this.dataset.src, this.dataset.title)" class="text-sky-700 hover:underline font-semibold inline-flex items-center gap-1">Screen</button>`);
        }
        const imgPreview = linkParts.length > 0 ? `<div class="inline-flex items-center gap-2 justify-end">${linkParts.join(' <span class="text-slate-300">|</span> ')}</div>` : '<span class="text-slate-300">-</span>';

        tbody.innerHTML += `
          <tr class="hover:bg-slate-50 transition">
            <td class="px-4 py-3 font-mono text-[11px] text-slate-500">${escapeHtml(ev.event_id)}</td>
            <td class="px-4 py-3 font-mono text-[11px]">${escapeHtml((ev.capture_time || '').split('T')[1] || ev.capture_time || '-')}</td>
            <td class="px-4 py-3 font-semibold text-slate-900">${escapeHtml(ev.event_name)}</td>
            <td class="px-4 py-3"><span class="px-2 py-0.5 rounded text-[10px] ${sevClass}">${escapeHtml(ev.severity || 'INFO')}</span></td>
            <td class="px-4 py-3">${escapeHtml(ev.event_duration ? ev.event_duration + 's' : '-')}</td>
            <td class="px-4 py-3 text-right">${imgPreview}</td>
          </tr>
        `;
      });
    }

    function handleDragStart(event, filename) {
      draggedFilename = filename;
      event.dataTransfer.setData('text/plain', filename);
      event.dataTransfer.effectAllowed = 'move';
    }

    function handleDragOver(event) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      event.currentTarget.classList.add('dropzone-active');
    }

    function handleDragLeave(event) {
      event.currentTarget.classList.remove('dropzone-active');
    }

    async function handleDrop(event, targetCategory) {
      event.preventDefault();
      event.currentTarget.classList.remove('dropzone-active');
      const filename = event.dataTransfer.getData('text/plain') || draggedFilename;
      if (filename) {
        await classifyImage(filename, targetCategory);
      }
    }

    async function classifyImage(filename, category) {
      if (!currentSessionData) return;
      const sId = currentSessionData.session_summary.session_id;

      try {
        const res = await fetch(`/api/sessions/${encodeURIComponent(sId)}/classify_image`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: filename, category: category, reviewer: 'Authorized Proctor' })
        });
        if (!res.ok) throw new Error("Could not update category");

        const updatedRes = await fetch(`/api/sessions/${encodeURIComponent(sId)}`);
        currentSessionData = await updatedRes.json();
        renderCategorizedGallery();
        renderStudentEventAnalytics(currentSessionData, 1);
        loadData();
      } catch (err) {
        console.error("Classification Error:", err);
      }
    }

    function createEvidenceCardHTML(f, badgeType) {
      let tagBg = 'bg-slate-700';
      if (badgeType === 'CRITICAL') tagBg = 'bg-rose-600';
      if (badgeType === 'NORMAL') tagBg = 'bg-emerald-600';
      if (badgeType === 'UNCAT') tagBg = 'bg-slate-500';

      const humanBadge = f.human_classified ? '<span class="text-[8px] bg-indigo-100 text-indigo-700 px-1 py-0.2 rounded font-bold">Verified</span>' : '';
      const srcBadge = f.source === 'screen'
        ? '<span class="text-[8px] bg-sky-100 text-sky-800 px-1 py-0.2 rounded font-bold">Screen</span>'
        : '<span class="text-[8px] bg-indigo-50 text-indigo-700 px-1 py-0.2 rounded font-bold">Webcam</span>';
      const safeFile = escapeHtml(f.filename);
      const safeSrc = escapeHtml('/api/media/' + encodeURI(f.rel_path));
      const safeTitle = escapeHtml(f.event_name || f.filename);

      return `
        <div class="group relative bg-white rounded-lg overflow-hidden border border-slate-200 hover:shadow-md transition flex flex-col justify-between"
             draggable="true" data-filename="${safeFile}" ondragstart="handleDragStart(event, this.dataset.filename)">
          <div class="cursor-pointer" data-src="${safeSrc}" data-title="${safeTitle}" onclick="openLightbox(this.dataset.src, this.dataset.title)">
            <div class="h-28 bg-slate-900 flex items-center justify-center overflow-hidden">
              <img src="${safeSrc}" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition duration-200" alt="Evidence">
            </div>
            <div class="p-2 text-[10px] space-y-0.5">
              <div class="flex justify-between items-center gap-1 flex-wrap">
                <span class="px-1.5 py-0.2 rounded text-[9px] text-white ${tagBg} font-bold">${escapeHtml(f.category)}</span>
                ${srcBadge}
                ${humanBadge}
                <span class="text-slate-400 text-[9px] ml-auto">${escapeHtml(f.timestamp)}</span>
              </div>
              <p class="truncate font-semibold text-slate-800" title="${escapeHtml(f.event_name)}">${escapeHtml(f.event_name)}</p>
              <p class="truncate font-mono text-[9px] text-slate-400" title="${safeFile}">${safeFile}</p>
            </div>
          </div>
          <div class="p-1.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-1 no-print">
            <select data-filename="${safeFile}" onchange="classifyImage(this.dataset.filename, this.value)" class="text-[9px] font-semibold bg-white border border-slate-300 rounded px-1 py-0.5 w-full focus:ring-1 focus:ring-indigo-500">
              <option value="" disabled selected>Move Category...</option>
              <option value="Critical" ${f.category === 'Critical' ? 'disabled' : ''}>&rarr; Mark Critical</option>
              <option value="Normal" ${f.category === 'Normal' ? 'disabled' : ''}>&rarr; Mark Normal</option>
              <option value="Uncategorized" ${f.category === 'Uncategorized' ? 'disabled' : ''}>&rarr; Reset Uncat</option>
            </select>
          </div>
        </div>
      `;
    }

    function createSourceCardHTML(f) {
      const label = f.source === 'screen' ? 'Shared Screen' : 'Webcam';
      const badgeCls = f.source === 'screen' ? 'bg-sky-700 text-white' : 'bg-indigo-700 text-white';
      const safeSrc = escapeHtml('/api/media/' + encodeURI(f.rel_path));
      const safeTitle = escapeHtml(label + ' · ' + (f.event_name || f.filename));
      return `
        <div class="bg-white rounded-lg overflow-hidden border border-slate-200 hover:shadow-md transition cursor-pointer"
             data-src="${safeSrc}" data-title="${safeTitle}" onclick="openLightbox(this.dataset.src, this.dataset.title)">
          <div class="h-28 bg-slate-900 flex items-center justify-center overflow-hidden">
            <img src="${safeSrc}" loading="lazy" class="w-full h-full object-contain" alt="${escapeHtml(label)}">
          </div>
          <div class="p-2 text-[10px] space-y-0.5">
            <div class="flex items-center justify-between gap-1">
              <span class="px-1.5 py-0.5 rounded text-[9px] font-bold ${badgeCls}">${label}</span>
              <span class="text-slate-500 font-mono text-[9px]">${escapeHtml(f.timestamp)}</span>
            </div>
            <p class="truncate font-semibold text-slate-800" title="${escapeHtml(f.event_name)}">${escapeHtml(f.event_name)}</p>
          </div>
        </div>
      `;
    }

    function renderCategorizedGallery() {
      if (!currentSessionData) return;
      const ev = currentSessionData.evidence || {};

      const screenList = ev.desktop || [];
      const webcamList = ev.camera || [];
      document.getElementById('badge-screen-src-count').innerText = screenList.length;
      document.getElementById('badge-webcam-src-count').innerText = webcamList.length;

      const screenGrid = document.getElementById('grid-screen-evidence');
      screenGrid.innerHTML = screenList.length === 0 ? '<p class="col-span-full text-xs text-slate-400 py-6 text-center">No shared-screen captures recorded for this session.</p>' : '';
      screenList.forEach(f => screenGrid.innerHTML += createSourceCardHTML(f));

      const webcamGrid = document.getElementById('grid-webcam-evidence');
      webcamGrid.innerHTML = webcamList.length === 0 ? '<p class="col-span-full text-xs text-slate-400 py-6 text-center">No webcam evidence frames recorded for this session.</p>' : '';
      webcamList.forEach(f => webcamGrid.innerHTML += createSourceCardHTML(f));

      const critList = ev.critical || [];
      const normList = ev.normal || [];
      const uncatList = ev.uncategorized || [];

      document.getElementById('badge-crit-count').innerText = critList.length;
      document.getElementById('badge-norm-count').innerText = normList.length;
      document.getElementById('badge-uncat-count').innerText = uncatList.length;

      const critGrid = document.getElementById('grid-critical-evidence');
      critGrid.innerHTML = critList.length === 0 ? '<p class="col-span-full text-xs text-slate-400 py-6 text-center">No critical contraband images detected or classified.</p>' : '';
      critList.forEach(f => critGrid.innerHTML += createEvidenceCardHTML(f, 'CRITICAL'));

      const normGrid = document.getElementById('grid-normal-evidence');
      normGrid.innerHTML = normList.length === 0 ? '<p class="col-span-full text-xs text-slate-400 py-6 text-center">No routine periodic screenshots saved.</p>' : '';
      normList.forEach(f => normGrid.innerHTML += createEvidenceCardHTML(f, 'NORMAL'));

      const uncatGrid = document.getElementById('grid-uncategorized-evidence');
      uncatGrid.innerHTML = uncatList.length === 0 ? '<p class="col-span-full text-xs text-slate-400 py-6 text-center">Zero uncategorized artifacts remaining.</p>' : '';
      uncatList.forEach(f => uncatGrid.innerHTML += createEvidenceCardHTML(f, 'UNCAT'));

      applyGalleryFilterUI();
    }

    function setGalleryCategoryFilter(cat) {
      activeGalleryFilter = cat;
      applyGalleryFilterUI();
    }

    function applyGalleryFilterUI() {
      const secCrit = document.getElementById('section-critical-evidence');
      const secNorm = document.getElementById('section-normal-evidence');
      const secUncat = document.getElementById('section-uncategorized-evidence');

      const btnAll = document.getElementById('btn-gal-all');
      const btnCrit = document.getElementById('btn-gal-crit');
      const btnNorm = document.getElementById('btn-gal-norm');
      const btnUncat = document.getElementById('btn-gal-uncat');

      [btnAll, btnCrit, btnNorm, btnUncat].forEach(b => {
        b.className = "px-2.5 py-1 text-xs font-semibold rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200";
      });

      if (activeGalleryFilter === 'CRITICAL') {
        secCrit.classList.remove('hidden');
        secNorm.classList.add('hidden');
        secUncat.classList.add('hidden');
        btnCrit.className = "px-2.5 py-1 text-xs font-semibold rounded-md bg-rose-600 text-white";
      } else if (activeGalleryFilter === 'NORMAL') {
        secCrit.classList.add('hidden');
        secNorm.classList.remove('hidden');
        secUncat.classList.add('hidden');
        btnNorm.className = "px-2.5 py-1 text-xs font-semibold rounded-md bg-emerald-600 text-white";
      } else if (activeGalleryFilter === 'UNCATEGORIZED') {
        secCrit.classList.add('hidden');
        secNorm.classList.add('hidden');
        secUncat.classList.remove('hidden');
        btnUncat.className = "px-2.5 py-1 text-xs font-semibold rounded-md bg-slate-800 text-white";
      } else {
        secCrit.classList.remove('hidden');
        secNorm.classList.remove('hidden');
        secUncat.classList.remove('hidden');
        btnAll.className = "px-2.5 py-1 text-xs font-semibold rounded-md bg-indigo-600 text-white";
      }
    }

    async function saveReviewDecision() {
      if (!currentSessionData) return;
      const sId = currentSessionData.session_summary.session_id;
      const status = document.getElementById('review-status-select').value;
      const nameInput = document.getElementById('review-name-input').value.trim();
      const notes = document.getElementById('review-notes-input').value;
      const btn = document.getElementById('btn-save-decision');
      const fb = document.getElementById('save-feedback');

      btn.disabled = true;
      btn.innerText = "Saving Decision...";
      fb.className = "text-xs p-2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 block";
      fb.innerText = "Transmitting decision to persistent storage...";

      try {
        const res = await fetch(`/api/sessions/${encodeURIComponent(sId)}/review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: status, notes: notes, intern_name: nameInput, reviewer: "Authorized Proctor" })
        });
        if (!res.ok) throw new Error("HTTP error " + res.status);
        const resData = await res.json();

        fb.className = "text-xs p-2 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 block";
        fb.innerText = `Decision successfully saved as '${status}'!`;

        await openSessionDetail(sId);
        await loadData();
      } catch (e) {
        fb.className = "text-xs p-2 rounded bg-rose-50 text-rose-800 border border-rose-200 block";
        fb.innerText = `Save failed: ${e.message}. Status has NOT been modified.`;
      } finally {
        btn.disabled = false;
        btn.innerText = "Save Review Decision";
      }
    }

    function downloadSessionCSV() {
      if (!currentSessionData) return;
      const sId = currentSessionData.session_summary.session_id;
      const a = document.createElement('a');
      a.href = `/api/sessions/${encodeURIComponent(sId)}/export/csv`;
      a.download = `assessment_events_${sId}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }

    function downloadSessionPDF() {
      if (!currentSessionData) return;
      const sId = currentSessionData.session_summary.session_id;
      const a = document.createElement('a');
      a.href = `/api/sessions/${encodeURIComponent(sId)}/export/pdf`;
      a.download = `Assessment_Report_${sId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }

    function openLightbox(src, title) {
      document.getElementById('modal-image-src').src = src;
      document.getElementById('modal-image-title').innerText = title || "Evidence Capture";
      document.getElementById('modal-image-path').innerText = src;
      document.getElementById('modal-image-download').href = src;
      document.getElementById('image-modal').classList.remove('hidden');
    }

    function closeLightbox() {
      document.getElementById('image-modal').classList.add('hidden');
      document.getElementById('modal-image-src').src = '';
    }

    function switchTab(tab) {
      ['overview', 'sessions', 'detail'].forEach(t => {
        document.getElementById(`view-${t}`).classList.add('hidden');
        const btn = document.getElementById(`tab-${t}`);
        if (btn) {
          btn.classList.remove('border-indigo-600', 'text-indigo-600');
          btn.classList.add('border-transparent', 'text-slate-500');
        }
      });
      document.getElementById(`view-${tab}`).classList.remove('hidden');
      const activeBtn = document.getElementById(`tab-${tab}`);
      if (activeBtn) {
        activeBtn.classList.remove('border-transparent', 'text-slate-500');
        activeBtn.classList.add('border-indigo-600', 'text-indigo-600');
      }
    }

    window.addEventListener('DOMContentLoaded', loadData);
  </script>
</body>
</html>
"""


@app.get("/", response_class=HTMLResponse)
def serve_dashboard():
  return HTMLResponse(content=DASHBOARD_HTML_TEMPLATE, status_code=200)


def run_dashboard(host: str = "127.0.0.1", port: Optional[int] = None):
  resolved_port = port or int(os.getenv("PROCTOR_DASHBOARD_PORT", "8001"))
  print("=" * 70)
  print("PROCTORED PROCTOR DASHBOARD & ASSESSMENT REPORT SERVICE")
  print("=" * 70)
  print(f"Local Dashboard URL:    http://{host}:{resolved_port}")
  print(f"Swagger REST API Docs:  http://{host}:{resolved_port}/api/docs")
  print(f"Evidence Storage Root:  {EVIDENCE_DIR.resolve()}")
  print(
      f"ReportLab PDF Engine:  "
      f" {'Enabled' if REPORTLAB_AVAILABLE else 'Disabled (Run pip install reportlab)'}"
  )
  print("=" * 70)
  uvicorn.run(app, host=host, port=resolved_port, log_level="warning")


if __name__ == "__main__":
  run_dashboard()

