


/**
 * ProctorRoutes.js — Express Router & Python Child Process Bridge
 *
 * Responsibility:
 *   - Spawns and supervises the background Python computer vision worker (ProctorService.py).
 *   - Receives video frames and session metadata from Dashboard.jsx.
 *   - Passes payloads to ProctorService.py via line-delimited JSON over stdin/stdout.
 *   - Returns verified detection events and evidence flags to the frontend.
 *   - Manages inference timeouts, process auto-restart, and session lifecycle.
 *
 * Usage in existing Express backend (e.g., server.js or app.js):
 *   const proctorRoutes = require('./ProctorRoutes');
 *   app.use('/api/v1/proctor', proctorRoutes);
 */

const express = require("express");
const { spawn } = require("child_process");
const path = require("path");

const router = express.Router();

// ============================================================================
// CONFIGURATION (Adaptable via Environment Variables)
// ============================================================================
const PYTHON_BIN = process.env.PROCTOR_PYTHON_BIN || process.env.PYTHON_PATH || "python";
const SCRIPT_PATH = process.env.PROCTOR_SCRIPT_PATH || path.resolve(__dirname, "ProctorService.py");
const INFERENCE_TIMEOUT_MS = parseInt(process.env.PROCTOR_TIMEOUT_MS, 10) || 5000;
const MAX_STARTUP_QUEUE = 5; // Retain most recent frames if requests arrive while models load

// ============================================================================
// SUBPROCESS STATE & IPC BUFFERS
// ============================================================================
let pythonProcess = null;
let isPythonReady = false;
let requestIdCounter = 0;
let stdoutBuffer = "";
const pendingRequests = new Map();
const queuedFramesBeforeReady = [];

/**
 * Spawns and supervises the persistent Python ProctorService.py process.
 */
function startPythonWorker() {
  if (pythonProcess && !pythonProcess.killed) return;

  console.log(`[ProctorRoutes] Spawning Python CV worker: ${PYTHON_BIN} "${SCRIPT_PATH}"`);

  pythonProcess = spawn(PYTHON_BIN, ["-u", SCRIPT_PATH], {
    cwd: path.dirname(SCRIPT_PATH),
    env: { ...process.env, PYTHONUNBUFFERED: "1" },
    stdio: ["pipe", "pipe", "pipe"],
  });

  isPythonReady = false;
  stdoutBuffer = "";

  // --------------------------------------------------------------------------
  // 1. STDOUT: Line-delimited JSON Parser
  // --------------------------------------------------------------------------
  pythonProcess.stdout.on("data", (chunk) => {
    stdoutBuffer += chunk.toString("utf8");
    const lines = stdoutBuffer.split("\n");
    // The last element is either empty (if ended with \n) or an incomplete fragment
    stdoutBuffer = lines.pop();

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed || !trimmed.startsWith("{")) continue;

      try {
        const msg = JSON.parse(trimmed);

        // Startup Handshake: Models are loaded into memory and warm
        if (msg.status === "ready") {
          console.log("[ProctorRoutes] Python CV models loaded and ready.");
          isPythonReady = true;
          flushStartupQueue();
          continue;
        }

        if (msg.status === "error") {
          console.error(`[ProctorRoutes CRITICAL] Python worker startup failed: ${msg.error}`);
          continue;
        }

        // Request-Response matching via req_id
        const reqId = msg.req_id;
        if (reqId !== undefined && pendingRequests.has(reqId)) {
          const { resolve, timer } = pendingRequests.get(reqId);
          clearTimeout(timer);
          pendingRequests.delete(reqId);

          if (msg.success) {
            resolve({ success: true, events: msg.events || [] });
          } else {
            resolve({ success: false, error: msg.error || "Inference error", events: [] });
          }
        }
      } catch (err) {
        console.warn("[ProctorRoutes WARN] Malformed JSON chunk received from Python:", trimmed);
      }
    }
  });

  // --------------------------------------------------------------------------
  // 2. STDERR: Forward operational logs to Node console
  // --------------------------------------------------------------------------
  pythonProcess.stderr.on("data", (chunk) => {
    const text = chunk.toString("utf8").trim();
    if (text) {
      console.error(`[ProctorService-PY] ${text}`);
    }
  });

  // --------------------------------------------------------------------------
  // 3. Process Exit & Auto-Recovery
  // --------------------------------------------------------------------------
  pythonProcess.on("exit", (code, signal) => {
    console.warn(`[ProctorRoutes] Python worker exited (code: ${code}, signal: ${signal})`);
    pythonProcess = null;
    isPythonReady = false;

    // Fail all in-flight requests cleanly
    for (const [id, { reject, timer }] of pendingRequests.entries()) {
      clearTimeout(timer);
      reject(new Error("Computer vision engine was stopped or restarted."));
    }
    pendingRequests.clear();

    // Auto-restart if process crashed or exited abnormally
    if (signal !== "SIGTERM" && signal !== "SIGINT") {
      console.log("[ProctorRoutes] Scheduling worker restart in 2 seconds...");
      setTimeout(startPythonWorker, 2000);
    }
  });

  pythonProcess.on("error", (err) => {
    console.error("[ProctorRoutes CRITICAL] Failed to spawn Python worker:", err.message);
  });
}

/**
 * Drains queued requests once the Python handshake (status: "ready") completes.
 */
function flushStartupQueue() {
  if (!isPythonReady || queuedFramesBeforeReady.length === 0) return;
  console.log(`[ProctorRoutes] Draining ${queuedFramesBeforeReady.length} queued frame(s) to worker.`);
  while (queuedFramesBeforeReady.length > 0) {
    const item = queuedFramesBeforeReady.shift();
    dispatchToPython(item.payload, item.resolve, item.reject);
  }
}

/**
 * Formats a command as a single JSON line and writes it to Python stdin.
 */
function dispatchToPython(payload, resolve, reject) {
  if (!pythonProcess || pythonProcess.killed) {
    return reject(new Error("Python proctoring worker is not running."));
  }

  const reqId = ++requestIdCounter;
  payload.req_id = reqId;

  const timer = setTimeout(() => {
    if (pendingRequests.has(reqId)) {
      pendingRequests.delete(reqId);
      console.warn(`[ProctorRoutes] Request ${reqId} timed out after ${INFERENCE_TIMEOUT_MS}ms`);
      resolve({ success: false, error: "Model inference timed out", events: [] });
    }
  }, INFERENCE_TIMEOUT_MS);

  pendingRequests.set(reqId, { resolve, reject, timer });

  try {
    pythonProcess.stdin.write(JSON.stringify(payload) + "\n");
  } catch (err) {
    clearTimeout(timer);
    pendingRequests.delete(reqId);
    reject(new Error(`Failed to write to Python stdin: ${err.message}`));
  }
}

// Start worker immediately upon module import
startPythonWorker();

// Graceful child process termination on server shutdown
process.on("exit", () => {
  if (pythonProcess && !pythonProcess.killed) {
    pythonProcess.kill("SIGTERM");
  }
});
process.on("SIGINT", () => process.exit());
process.on("SIGTERM", () => process.exit());

// ============================================================================
// HTTP ROUTES (Wired directly to Dashboard.jsx)
// ============================================================================

/**
 * POST /api/v1/proctor/process-frame
 * Receives base64 video frame and session metadata from Dashboard.jsx.
 */
router.post("/process-frame", async (req, res) => {
  const { student_id, session_id, frame_id, timestamp, frame_bgr_base64, window_focused } = req.body;

  if (!frame_bgr_base64) {
    return res.status(400).json({
      success: false,
      error: "Missing frame_bgr_base64 payload.",
      events: []
    });
  }

  const payload = {
    cmd: "process_frame",
    student_id: student_id || "candidate_01",
    session_id: session_id || "default_session",
    frame_id: frame_id || 1,
    timestamp: timestamp || new Date().toISOString(),
    frame_bgr_base64,
    window_focused: window_focused !== false,
  };

  try {
    // If models are still loading, queue gracefully up to MAX_STARTUP_QUEUE
    if (!isPythonReady) {
      if (queuedFramesBeforeReady.length >= MAX_STARTUP_QUEUE) {
        queuedFramesBeforeReady.shift(); // Drop stale frame to keep real-time latency low
      }
      return new Promise((resolve, reject) => {
        queuedFramesBeforeReady.push({ payload, resolve, reject });
      })
        .then((result) => res.json(result))
        .catch((err) => res.status(500).json({ success: false, error: err.message, events: [] }));
    }

    const result = await new Promise((resolve, reject) => {
      dispatchToPython(payload, resolve, reject);
    });

    return res.json(result);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message, events: [] });
  }
});

/**
 * POST /api/v1/proctor/session-stop
 * Tells Python to delete per-session tracking state when Gate 1 ends or exits.
 */
router.post("/session-stop", async (req, res) => {
  const { session_id, student_id } = req.body;

  if (!isPythonReady || !pythonProcess || pythonProcess.killed) {
    return res.json({ success: true, message: "Worker not running; state cleared." });
  }

  const payload = {
    cmd: "session_stop",
    session_id: session_id || "",
    student_id: student_id || "",
  };

  try {
    const result = await new Promise((resolve, reject) => {
      dispatchToPython(payload, resolve, reject);
    });
    return res.json(result);
  } catch (err) {
    return res.json({ success: true, message: "Session stopped with fallback." });
  }
});

/**
 * GET /api/v1/proctor/health
 * Verification and monitoring endpoint.
 */
router.get("/health", (req, res) => {
  res.json({
    status: "ok",
    worker_running: !!(pythonProcess && !pythonProcess.killed),
    models_ready: isPythonReady,
    pending_requests: pendingRequests.size,
    queued_frames: queuedFramesBeforeReady.length,
  });
});

module.exports = router;

