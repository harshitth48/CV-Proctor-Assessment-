# Assessment Computer Vision Integration Guide

This guide explains how to connect the Computer Vision proctoring system to the existing Express backend without rewriting existing routes or adding extra server ports.

---

## 1. What Has Been Added

Three files enable real-time browser proctoring:

1. **`ProctorService.py`**: A long-running background Python worker that keeps YOLO and MediaPipe models warm in memory. It accepts base64 frames from the web portal, evaluates cheating/integrity policies, and saves annotated evidence screenshots to `screen_captures/student/`.
2. **`ProctorRoutes.js`**: An Express router that spawns `ProctorService.py`, pipes frames over `stdin`/`stdout`, queues requests during the initial 3-second model load, and returns verified detection events to the frontend.
3. **`Dashboard.jsx`**: The React intern dashboard. It shows a clean, unannotated candidate PIP preview and streams frames to `/api/v1/proctor/process-frame` only when the candidate actively begins Gate 1 questions.

---

## 2. Changes Required in Your Existing Backend (`server.js` or `app.js`)

Add **two lines** to your existing Express server file:

```javascript
// 1. Import the proctor router
const proctorRoutes = require("./ProctorRoutes");

// 2. Ensure JSON body-parser limit accommodates JPEG frames (~60-150 KB)
app.use(express.json({ limit: "10mb" }));

// 3. Mount the router matching Dashboard.jsx calls
app.use("/api/v1/proctor", proctorRoutes);
```

> **Note:** If `server.js` already has `app.use(express.json())`, make sure the `{ limit: "10mb" }` option is added so base64 video payloads are not rejected with an HTTP 413 error.

---

## 3. Python Prerequisites & Environment

The Python worker runs using the system `python` command. Ensure the following packages are installed in the active environment:

```bash
pip install ultralytics mediapipe opencv-python numpy
```

### Model Files Checklist
Verify that the following model files exist in the project directory:
- `yolov8n.pt` (or `yolo26n.pt` / `weights/best.pt`)
- `face_landmarker.task`
- `pose_landmarker_full.task`
- `hand_landmarker.task`

### Custom Python Binary (Optional)
If your backend runs on a server with a virtual environment, you can set the environment variable without changing code:
```bash
# Windows PowerShell
$env:PROCTOR_PYTHON_BIN = "C:\path\to\venv\Scripts\python.exe"

# Linux / macOS
export PROCTOR_PYTHON_BIN="/path/to/venv/bin/python"
```

---

## 4. Verification & Testing

### Step 1: Health Check
Start your backend server:
```bash
node server.js
```

In your browser or terminal, check the health endpoint:
```bash
curl http://localhost:3000/api/v1/proctor/health
```

Expected response:
```json
{
  "status": "ok",
  "worker_running": true,
  "models_ready": true,
  "pending_requests": 0,
  "queued_frames": 0
}
```

### Step 2: Assessment Flow Test
1. Log into the portal and navigate to **Assessments** $\rightarrow$ **Gate 1**.
2. Complete the 3-step hardware consent check (Browser, Camera, Screen).
3. Notice that the candidate PIP preview appears in the bottom right corner in **"Standby"** mode. No frames are sent yet.
4. Start the quiz. The indicator switches to **"● Proctor Live"**, and frames are transmitted every 1.5 seconds.
5. **Detection checks:**
   - **Phone**: Hold a phone up for 3 seconds $\rightarrow$ `Prohibited Item Detected` is logged.
   - **Looking Away**: Turn head away for 3 seconds $\rightarrow$ `Looking Away` is logged.
   - **Tab Switch**: Alt+Tab to another window $\rightarrow$ `Window Focus Changed` is logged.
6. Verify evidence on disk:
   - Check `screen_captures/student/` for timestamped `.jpg` evidence screenshots with bounding boxes.
   - Check `event_frame_info.csv` for audit trail rows.
7. Click **✕ Close** or submit the quiz $\rightarrow$ webcam LED turns off and screen sharing terminates immediately.