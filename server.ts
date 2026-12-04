import express, { Request, Response } from 'express';
import { spawn, spawnSync, ChildProcessWithoutNullStreams } from 'child_process';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  ASSESSMENT_DURATION_SECONDS,
  ASSESSMENT_TITLE,
  QUESTION_BANK,
} from './src/data/questionBank.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = parseInt(process.env.PORT || '3000', 10);
const PROCTOR_DASHBOARD_PORT = parseInt(process.env.PROCTOR_DASHBOARD_PORT || '8001', 10);
const SCRIPT_PATH = process.env.PROCTOR_SCRIPT_PATH || path.resolve(__dirname, 'ProctorService.py');
const DASHBOARD_SCRIPT_PATH = path.resolve(__dirname, 'proctor-dashboard.py');
const INFERENCE_TIMEOUT_MS = parseInt(process.env.PROCTOR_TIMEOUT_MS || '15000', 10);
const MAX_STARTUP_QUEUE = 5;

const SUBMISSIONS_FILE = path.resolve(__dirname, 'assessment_submissions.json');
const REVIEWS_FILE = path.resolve(__dirname, 'proctor_reviews.json');
const CONSENT_HTML_PATH = path.resolve(__dirname, 'pre-assessment consent.html');

// ============================================================================
// PYTHON BINARY DETECTION (Prefer project .venv interpreter)
// ============================================================================
function resolvePythonBinary(): string {
  if (process.env.PROCTOR_PYTHON_BIN) return process.env.PROCTOR_PYTHON_BIN;
  if (process.env.PYTHON_PATH) return process.env.PYTHON_PATH;

  const venvCandidates = [
    path.resolve(__dirname, '.venv', 'bin', 'python'),
    path.resolve(__dirname, '.venv', 'bin', 'python3'),
    path.resolve(__dirname, '.venv', 'Scripts', 'python.exe'),
    path.resolve(__dirname, 'venv', 'bin', 'python'),
    path.resolve(__dirname, 'venv', 'Scripts', 'python.exe'),
  ];

  for (const venvBin of venvCandidates) {
    if (fs.existsSync(venvBin)) {
      return venvBin;
    }
  }

  for (const candidate of ['python3', 'python']) {
    try {
      const check = spawnSync(candidate, ['--version'], { stdio: 'ignore' });
      if (check.status === 0) return candidate;
    } catch {
      // continue
    }
  }
  return 'python3';
}

const PYTHON_BIN = resolvePythonBinary();

// ============================================================================
// JSON PERSISTENCE HELPERS (Synced with proctor-dashboard.py)
// ============================================================================
interface QuestionResultRecord {
  question_id: number;
  topic: string;
  prompt: string;
  selected_index: number | null;
  selected_text: string | null;
  correct_index: number;
  correct_text: string;
  is_correct: boolean;
  marks_awarded: number;
  marks_total: number;
}

interface StoredSubmission {
  session_id: string;
  intern_name: string;
  intern_id: string;
  assessment_type: string;
  assessment_title: string;
  consent_accepted: boolean;
  consent_accepted_at: string | null;
  consent_version: string | null;
  device_verification: Record<string, unknown> | null;
  started_at: string | null;
  submitted_at: string | null;
  submission_reason: 'manual' | 'timer_expired' | null;
  answers: Record<string, number | null>;
  score: number | null;
  total_marks: number;
  answered_count: number;
  unanswered_count?: number;
  marked_count?: number;
  marked_question_ids?: number[];
  total_questions: number;
  question_results: QuestionResultRecord[];
  camera_status?: string | null;
  screen_status?: string | null;
  screen_surface?: string | null;
  screen_frames_captured?: number;
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf-8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonFile(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath);
  const tmpPath = path.join(dir, `.${base}.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function loadSubmissions(): Record<string, StoredSubmission> {
  return readJsonFile<Record<string, StoredSubmission>>(SUBMISSIONS_FILE, {});
}

function saveSubmission(sessionId: string, record: StoredSubmission): void {
  const all = loadSubmissions();
  all[sessionId] = record;
  writeJsonFile(SUBMISSIONS_FILE, all);
}

function updateSubmission(
  sessionId: string,
  updater: (current: StoredSubmission) => StoredSubmission
): StoredSubmission | null {
  const all = loadSubmissions();
  const current = all[sessionId];
  if (!current) return null;
  const next = updater(current);
  all[sessionId] = next;
  writeJsonFile(SUBMISSIONS_FILE, all);
  return next;
}

function syncReviewRecord(
  sessionId: string,
  patch: Record<string, unknown>
): void {
  const reviews = readJsonFile<Record<string, Record<string, unknown>>>(REVIEWS_FILE, {});
  const existing = reviews[sessionId] || {};
  reviews[sessionId] = {
    status: existing.status || 'Pending Review',
    notes: existing.notes || '',
    reviewer: existing.reviewer || 'Unassigned',
    ...existing,
    ...patch,
  };
  writeJsonFile(REVIEWS_FILE, reviews);
}

// ============================================================================
// PERSISTENT PYTHON CV WORKER (ProctorService.py IPC Bridge)
// ============================================================================
interface PythonWorkerResponse {
  success: boolean;
  events: unknown[];
  error?: string;
  saved_rel_path?: string;
  width?: number;
  height?: number;
}

interface PendingReq {
  resolve: (val: PythonWorkerResponse) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

let pythonProcess: ChildProcessWithoutNullStreams | null = null;
let isPythonReady = false;
let workerFatalStartupError: string | null = null;
let lastStderrLine: string | null = null;
let requestIdCounter = 0;
let stdoutBuffer = '';
const pendingRequests = new Map<number, PendingReq>();
const queuedFramesBeforeReady: Array<{
  payload: Record<string, unknown>;
  resolve: PendingReq['resolve'];
  reject: PendingReq['reject'];
}> = [];

function dispatchToPython(
  payload: Record<string, unknown>,
  resolve: PendingReq['resolve'],
  reject: PendingReq['reject']
): void {
  if (!pythonProcess || pythonProcess.killed) {
    reject(new Error(workerFatalStartupError || 'Python proctoring worker is not running.'));
    return;
  }

  const reqId = ++requestIdCounter;
  payload.req_id = reqId;

  const timer = setTimeout(() => {
    if (pendingRequests.has(reqId)) {
      pendingRequests.delete(reqId);
      resolve({ success: false, error: 'CV model inference timed out', events: [] });
    }
  }, INFERENCE_TIMEOUT_MS);

  pendingRequests.set(reqId, { resolve, reject, timer });

  try {
    pythonProcess.stdin.write(JSON.stringify(payload) + '\n');
  } catch (err) {
    clearTimeout(timer);
    pendingRequests.delete(reqId);
    reject(new Error(`Failed to write to Python stdin: ${(err as Error).message}`));
  }
}

function flushStartupQueue(): void {
  if (!isPythonReady || queuedFramesBeforeReady.length === 0) return;
  while (queuedFramesBeforeReady.length > 0) {
    const item = queuedFramesBeforeReady.shift();
    if (item) dispatchToPython(item.payload, item.resolve, item.reject);
  }
}

function failStartupQueue(reason: string): void {
  while (queuedFramesBeforeReady.length > 0) {
    const item = queuedFramesBeforeReady.shift();
    if (item) {
      item.resolve({ success: false, error: reason, events: [] });
    }
  }
}

function startPythonWorker(forceResetError = false): void {
  if (pythonProcess && !pythonProcess.killed) return;
  if (workerFatalStartupError && !forceResetError) return;

  if (forceResetError) {
    workerFatalStartupError = null;
    lastStderrLine = null;
  }

  if (!fs.existsSync(SCRIPT_PATH)) {
    workerFatalStartupError = `ProctorService.py not found at ${SCRIPT_PATH}`;
    console.error(`[ProctorBridge] ${workerFatalStartupError}`);
    return;
  }

  const venvDir = path.resolve(__dirname, '.venv');
  const workerEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PYTHONUNBUFFERED: '1',
    ...(fs.existsSync(venvDir) ? { VIRTUAL_ENV: venvDir } : {}),
  };

  console.log(`[ProctorBridge] Spawning Python CV worker: ${PYTHON_BIN} "${SCRIPT_PATH}" (cwd: ${path.dirname(SCRIPT_PATH)})`);

  const child = spawn(PYTHON_BIN, ['-u', SCRIPT_PATH], {
    cwd: path.dirname(SCRIPT_PATH),
    env: workerEnv,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  pythonProcess = child;
  isPythonReady = false;
  stdoutBuffer = '';

  child.stdout.on('data', (chunk: Buffer) => {
    if (pythonProcess !== child) return;
    stdoutBuffer += chunk.toString('utf8');
    const lines = stdoutBuffer.split('\n');
    stdoutBuffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed || !trimmed.startsWith('{')) continue;

      try {
        const msg = JSON.parse(trimmed) as {
          status?: string;
          error?: string;
          req_id?: number;
          success?: boolean;
          events?: unknown[];
          saved_rel_path?: string;
          width?: number;
          height?: number;
        };

        if (msg.status === 'ready') {
          console.log('[ProctorBridge] ProctorService.py CV models loaded and ready.');
          isPythonReady = true;
          workerFatalStartupError = null;
          flushStartupQueue();
          continue;
        }

        if (msg.status === 'error') {
          workerFatalStartupError = msg.error || 'ProctorService.py reported initialization error';
          console.error(`[ProctorBridge] Startup error: ${workerFatalStartupError}`);
          failStartupQueue(workerFatalStartupError);
          continue;
        }

        const reqId = msg.req_id;
        if (reqId !== undefined && pendingRequests.has(reqId)) {
          const pending = pendingRequests.get(reqId)!;
          clearTimeout(pending.timer);
          pendingRequests.delete(reqId);
          if (msg.success) {
            pending.resolve({
              success: true,
              events: msg.events || [],
              saved_rel_path: msg.saved_rel_path,
              width: msg.width,
              height: msg.height,
            });
          } else {
            pending.resolve({
              success: false,
              error: msg.error || 'Inference error',
              events: [],
            });
          }
        }
      } catch {
        console.warn('[ProctorBridge] Non-JSON stdout from Python:', trimmed);
      }
    }
  });

  child.stderr.on('data', (chunk: Buffer) => {
    if (pythonProcess !== child) return;
    const text = chunk.toString('utf8').trim();
    if (text) {
      lastStderrLine = text.split('\n').slice(-1)[0];
      console.error(`[ProctorService-PY] ${text}`);
    }
  });

  child.on('exit', (code, signal) => {
    console.warn(`[ProctorBridge] Python worker exited (code: ${code}, signal: ${signal})`);
    if (pythonProcess !== child) return;
    const exitedEarlyBeforeReady = !isPythonReady;
    pythonProcess = null;
    isPythonReady = false;

    if (exitedEarlyBeforeReady && !workerFatalStartupError) {
      workerFatalStartupError =
        lastStderrLine ||
        `ProctorService.py exited before becoming ready (exit code ${code ?? 'unknown'}). Ensure Python CV dependencies (cv2, ultralytics, mediapipe, numpy) and model files are present.`;
      failStartupQueue(workerFatalStartupError);
    }

    for (const [, pending] of pendingRequests.entries()) {
      clearTimeout(pending.timer);
      pending.reject(new Error(workerFatalStartupError || 'Computer vision worker exited.'));
    }
    pendingRequests.clear();

    // Only auto-restart if it had already initialized successfully and crashed unexpectedly
    if (!exitedEarlyBeforeReady && signal !== 'SIGTERM' && signal !== 'SIGINT') {
      setTimeout(() => startPythonWorker(false), 3000);
    }
  });

  child.on('error', (err: Error) => {
    if (pythonProcess !== child) return;
    workerFatalStartupError = `Failed to spawn Python binary "${PYTHON_BIN}": ${err.message}`;
    console.error(`[ProctorBridge] ${workerFatalStartupError}`);
    failStartupQueue(workerFatalStartupError);
  });
}

function sendSessionStopToPython(sessionId: string, studentId: string): Promise<void> {
  return new Promise((resolve) => {
    if (!isPythonReady || !pythonProcess || pythonProcess.killed) {
      resolve();
      return;
    }
    dispatchToPython(
      { cmd: 'session_stop', session_id: sessionId, student_id: studentId },
      () => resolve(),
      () => resolve()
    );
  });
}

// ============================================================================
// PERSISTENT PROCTOR DASHBOARD WORKER (proctor-dashboard.py) & PROXY
// ============================================================================
let dashboardProcess: ChildProcessWithoutNullStreams | null = null;
let isShuttingDown = false;

function startDashboardWorker(): void {
  if (isShuttingDown) return;
  if (dashboardProcess && !dashboardProcess.killed) return;
  if (!fs.existsSync(DASHBOARD_SCRIPT_PATH)) {
    console.warn(`[ProctorDashboard] proctor-dashboard.py not found at ${DASHBOARD_SCRIPT_PATH}`);
    return;
  }

  const venvDir = path.resolve(__dirname, '.venv');
  const dashEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PYTHONUNBUFFERED: '1',
    PROCTOR_DASHBOARD_PORT: String(PROCTOR_DASHBOARD_PORT),
    ...(fs.existsSync(venvDir) ? { VIRTUAL_ENV: venvDir } : {}),
  };

  console.log(`[ProctorDashboard] Starting FastAPI dashboard: ${PYTHON_BIN} "${DASHBOARD_SCRIPT_PATH}" on 127.0.0.1:${PROCTOR_DASHBOARD_PORT}`);
  const child = spawn(PYTHON_BIN, ['-u', DASHBOARD_SCRIPT_PATH], {
    cwd: path.dirname(DASHBOARD_SCRIPT_PATH),
    env: dashEnv,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  dashboardProcess = child;

  child.stdout.on('data', (chunk: Buffer) => {
    if (dashboardProcess !== child) return;
    const text = chunk.toString('utf8').trim();
    if (text) console.log(`[ProctorDashboard] ${text}`);
  });

  child.stderr.on('data', (chunk: Buffer) => {
    if (dashboardProcess !== child) return;
    const text = chunk.toString('utf8').trim();
    if (text) console.error(`[ProctorDashboard-PY] ${text}`);
  });

  child.on('exit', (code, signal) => {
    console.warn(`[ProctorDashboard] Exited (code: ${code}, signal: ${signal})`);
    if (dashboardProcess !== child) return;
    dashboardProcess = null;
    if (!isShuttingDown && signal !== 'SIGTERM' && signal !== 'SIGINT') {
      setTimeout(() => startDashboardWorker(), 3000);
    }
  });

  child.on('error', (err: Error) => {
    if (dashboardProcess !== child) return;
    console.error(`[ProctorDashboard] Failed to spawn: ${err.message}`);
  });
}

function proxyToDashboard(req: Request, res: Response, targetPath: string): void {
  const headers: http.OutgoingHttpHeaders = {
    ...req.headers,
    host: `127.0.0.1:${PROCTOR_DASHBOARD_PORT}`,
  };
  delete headers['content-length'];

  const proxyReq = http.request(
    {
      hostname: '127.0.0.1',
      port: PROCTOR_DASHBOARD_PORT,
      path: targetPath,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    }
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.status(503).json({
        error: `Proctor dashboard service is starting or unavailable: ${err.message}`,
      });
    }
  });

  req.pipe(proxyReq, { end: true });
}

// ============================================================================
// EXPRESS SERVER & ROUTES
// ============================================================================
async function startServer() {
  startPythonWorker(false);
  startDashboardWorker();

  const app = express();

  // Explicitly delegate camera & display-capture permissions to same-origin contexts when outer host allows
  app.use((_req: Request, res: Response, next) => {
    res.setHeader('Permissions-Policy', 'camera=(self), display-capture=(self)');
    next();
  });

  // Reverse proxy admin/proctor-dashboard routes BEFORE express.json() so request bodies stream intact
  app.use('/admin', (req: Request, res: Response) => {
    proxyToDashboard(req, res, req.url || '/');
  });
  app.use('/proctor-dashboard', (req: Request, res: Response) => {
    proxyToDashboard(req, res, req.url || '/');
  });
  app.use(['/api/overview', '/api/sessions', '/api/media', '/api/docs', '/openapi.json'], (req: Request, res: Response) => {
    proxyToDashboard(req, res, req.originalUrl);
  });

  app.use(express.json({ limit: '15mb' }));

  // Serve exact pre-assessment consent.html preserving original filename & route
  const serveConsentHtml = (_req: Request, res: Response) => {
    if (fs.existsSync(CONSENT_HTML_PATH)) {
      res.sendFile(CONSENT_HTML_PATH);
    } else {
      res.status(404).send('pre-assessment consent.html not found');
    }
  };
  app.get('/pre-assessment-consent.html', serveConsentHtml);
  app.get('/pre-assessment%20consent.html', serveConsentHtml);

  // --------------------------------------------------------------------------
  // 1. PROCTOR WORKER ROUTES (/api/v1/proctor/*)
  // --------------------------------------------------------------------------
  app.get('/api/v1/proctor/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      worker_running: !!(pythonProcess && !pythonProcess.killed),
      models_ready: isPythonReady,
      worker_error: workerFatalStartupError,
      python_bin: PYTHON_BIN,
      pending_requests: pendingRequests.size,
      queued_frames: queuedFramesBeforeReady.length,
    });
  });

  app.post('/api/v1/proctor/restart', (_req: Request, res: Response) => {
    if (pythonProcess && !pythonProcess.killed) {
      pythonProcess.kill('SIGTERM');
      pythonProcess = null;
    }
    startPythonWorker(true);
    res.json({
      status: 'restarting',
      worker_running: !!(pythonProcess && !pythonProcess.killed),
      models_ready: isPythonReady,
      worker_error: workerFatalStartupError,
    });
  });

  app.post('/api/v1/proctor/process-frame', async (req: Request, res: Response) => {
    const { student_id, session_id, frame_id, timestamp, frame_bgr_base64, window_focused } = req.body || {};

    if (!frame_bgr_base64) {
      res.status(400).json({
        success: false,
        error: 'Missing frame_bgr_base64 payload.',
        events: [],
      });
      return;
    }

    // Enforce Step 1 Consent before active CV processing
    const submissions = loadSubmissions();
    const sessionRec = session_id ? submissions[String(session_id)] : undefined;
    if (session_id && sessionRec && !sessionRec.consent_accepted) {
      res.status(403).json({
        success: false,
        error: 'Pre-assessment consent has not been accepted for this session.',
        events: [],
      });
      return;
    }

    if (workerFatalStartupError && !pythonProcess) {
      res.status(503).json({
        success: false,
        error: workerFatalStartupError,
        events: [],
      });
      return;
    }

    const payload = {
      cmd: 'process_frame',
      student_id: student_id || 'candidate_01',
      session_id: session_id || 'default_session',
      frame_id: frame_id || 1,
      timestamp: timestamp || new Date().toISOString(),
      frame_bgr_base64,
      window_focused: window_focused !== false,
    };

    try {
      if (!isPythonReady) {
        if (!pythonProcess) {
          res.status(503).json({
            success: false,
            error: workerFatalStartupError || 'ProctorService.py is not running.',
            events: [],
          });
          return;
        }
        if (queuedFramesBeforeReady.length >= MAX_STARTUP_QUEUE) {
          queuedFramesBeforeReady.shift();
        }
        const result = await new Promise<{ success: boolean; events: unknown[]; error?: string }>(
          (resolve, reject) => {
            queuedFramesBeforeReady.push({ payload, resolve, reject });
          }
        );
        res.status(result.success ? 200 : 503).json(result);
        return;
      }

      const result = await new Promise<{ success: boolean; events: unknown[]; error?: string }>(
        (resolve, reject) => {
          dispatchToPython(payload, resolve, reject);
        }
      );
      res.json(result);
    } catch (err) {
      res.status(500).json({
        success: false,
        error: (err as Error).message,
        events: [],
      });
    }
  });

  app.post('/api/v1/proctor/process-screen-frame', async (req: Request, res: Response) => {
    const {
      student_id,
      session_id,
      frame_id,
      timestamp,
      frame_bgr_base64,
      screen_frame_base64,
      window_focused,
      display_surface,
      event_reason,
    } = req.body || {};

    const rawScreenFrame =
      typeof screen_frame_base64 === 'string' && screen_frame_base64
        ? screen_frame_base64
        : typeof frame_bgr_base64 === 'string' && frame_bgr_base64
        ? frame_bgr_base64
        : '';

    if (!rawScreenFrame) {
      res.status(400).json({
        success: false,
        error: 'Missing screen_frame_base64 payload.',
        events: [],
      });
      return;
    }

    const sid = String(session_id || '').trim();
    const submissions = loadSubmissions();
    const sessionRec = sid ? submissions[sid] : undefined;
    if (sid && sessionRec && !sessionRec.consent_accepted) {
      res.status(403).json({
        success: false,
        error: 'Pre-assessment consent has not been accepted for this session.',
        events: [],
      });
      return;
    }

    if (workerFatalStartupError && !pythonProcess) {
      res.status(503).json({
        success: false,
        error: workerFatalStartupError,
        events: [],
      });
      return;
    }

    const cleanSurface = String(display_surface || 'unknown').slice(0, 40);
    const payload = {
      cmd: 'process_screen_frame',
      student_id: student_id || 'candidate_01',
      session_id: sid || 'default_session',
      frame_id: Number(frame_id) || 1,
      timestamp: timestamp || new Date().toISOString(),
      frame_bgr_base64: rawScreenFrame,
      window_focused: window_focused !== false,
      display_surface: cleanSurface,
      event_reason: String(event_reason || 'periodic_sample').slice(0, 40),
    };

    try {
      const result = !isPythonReady
        ? await new Promise<PythonWorkerResponse>((resolve, reject) => {
            if (!pythonProcess) {
              reject(new Error(workerFatalStartupError || 'ProctorService.py is not running.'));
              return;
            }
            if (queuedFramesBeforeReady.length >= MAX_STARTUP_QUEUE) {
              queuedFramesBeforeReady.shift();
            }
            queuedFramesBeforeReady.push({ payload, resolve, reject });
          })
        : await new Promise<PythonWorkerResponse>((resolve, reject) => {
            dispatchToPython(payload, resolve, reject);
          });

      if (result.success && sid && sessionRec) {
        updateSubmission(sid, (cur) => ({
          ...cur,
          screen_status: cur.submitted_at ? cur.screen_status || 'Ended Cleanly' : 'Active',
          screen_surface: cleanSurface,
          screen_frames_captured: (cur.screen_frames_captured || 0) + 1,
        }));
      }

      res.status(result.success ? 200 : 500).json(result);
    } catch (err) {
      res.status(500).json({
        success: false,
        error: (err as Error).message,
        events: [],
      });
    }
  });

  const ALLOWED_CLIENT_EVENTS = new Set([
    'Screen Sharing Started',
    'Screen Sharing Stopped',
    'Screen Sharing Disconnected',
    'Camera Disconnected',
    'Window Focus Changed',
    'Page Visibility Lost',
  ]);

  app.post('/api/v1/proctor/log-event', async (req: Request, res: Response) => {
    const {
      student_id,
      session_id,
      event_name,
      window_focused,
      display_surface,
      detail,
      screen_frame_base64,
      webcam_frame_base64,
    } = req.body || {};

    const cleanEvent = String(event_name || '').trim();
    if (!ALLOWED_CLIENT_EVENTS.has(cleanEvent)) {
      res.status(400).json({
        success: false,
        error: 'Unsupported proctoring event type.',
        events: [],
      });
      return;
    }

    const sid = String(session_id || '').trim();
    const submissions = loadSubmissions();
    const sessionRec = sid ? submissions[sid] : undefined;
    if (sid && sessionRec && !sessionRec.consent_accepted) {
      res.status(403).json({
        success: false,
        error: 'Pre-assessment consent has not been accepted for this session.',
        events: [],
      });
      return;
    }

    if (sid && sessionRec) {
      updateSubmission(sid, (cur) => {
        let nextScreenStatus = cur.screen_status || 'Not Started';
        let nextCamStatus = cur.camera_status || 'Active';
        if (cleanEvent === 'Screen Sharing Started' && !cur.submitted_at) nextScreenStatus = 'Active';
        else if (cleanEvent === 'Screen Sharing Stopped') nextScreenStatus = 'Stopped';
        else if (cleanEvent === 'Screen Sharing Disconnected') nextScreenStatus = 'Disconnected';
        else if (cleanEvent === 'Camera Disconnected') nextCamStatus = 'Disconnected';

        return {
          ...cur,
          camera_status: nextCamStatus,
          screen_status: nextScreenStatus,
          screen_surface: display_surface ? String(display_surface).slice(0, 40) : cur.screen_surface,
        };
      });
    }

    if (!isPythonReady || !pythonProcess || pythonProcess.killed) {
      res.json({
        success: true,
        events: [
          {
            event_name: cleanEvent,
            severity: cleanEvent.includes('Stopped') || cleanEvent.includes('Disconnected') ? 'CRITICAL' : 'WARNING',
            timestamp: new Date().toISOString(),
            description: String(detail || cleanEvent),
          },
        ],
      });
      return;
    }

    const payload = {
      cmd: 'log_client_event',
      student_id: student_id || 'candidate_01',
      session_id: sid || 'default_session',
      event_name: cleanEvent,
      window_focused: window_focused !== false,
      display_surface: String(display_surface || 'unknown').slice(0, 40),
      detail: String(detail || '').slice(0, 200),
      screen_frame_base64: typeof screen_frame_base64 === 'string' ? screen_frame_base64 : '',
      webcam_frame_base64: typeof webcam_frame_base64 === 'string' ? webcam_frame_base64 : '',
    };

    try {
      const result = await new Promise<PythonWorkerResponse>((resolve, reject) => {
        dispatchToPython(payload, resolve, reject);
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        success: false,
        error: (err as Error).message,
        events: [],
      });
    }
  });

  app.post('/api/v1/proctor/session-stop', async (req: Request, res: Response) => {
    const { session_id, student_id } = req.body || {};
    await sendSessionStopToPython(String(session_id || ''), String(student_id || ''));
    res.json({ success: true, message: 'Proctoring session stopped and telemetry flushed.' });
  });

  // --------------------------------------------------------------------------
  // 2. ASSESSMENT WORKFLOW ROUTES (/api/assessment/*)
  // --------------------------------------------------------------------------
  app.post('/api/assessment/session/init', (req: Request, res: Response) => {
    const { intern_name, intern_id, assessment_type, session_id } = req.body || {};
    const cleanName = String(intern_name || 'Aarav Sharma').trim() || 'Aarav Sharma';
    const cleanId = String(intern_id || 'PBL-2026-01').trim() || 'PBL-2026-01';
    const cleanType = String(assessment_type || 'PBL Online MCQ Assessment').trim();
    const sid =
      String(session_id || '').trim() ||
      `SESS_${Date.now().toString(36).toUpperCase()}`;

    const all = loadSubmissions();
    if (!all[sid]) {
      saveSubmission(sid, {
        session_id: sid,
        intern_name: cleanName,
        intern_id: cleanId,
        assessment_type: cleanType,
        assessment_title: ASSESSMENT_TITLE,
        consent_accepted: false,
        consent_accepted_at: null,
        consent_version: null,
        device_verification: null,
        started_at: null,
        submitted_at: null,
        submission_reason: null,
        answers: {},
        score: null,
        total_marks: QUESTION_BANK.reduce((acc, q) => acc + q.marks, 0),
        answered_count: 0,
        total_questions: QUESTION_BANK.length,
        question_results: [],
      });
    }

    res.json({
      session_id: sid,
      intern_name: all[sid]?.intern_name || cleanName,
      intern_id: all[sid]?.intern_id || cleanId,
      assessment_type: cleanType,
      consent_accepted: Boolean(all[sid]?.consent_accepted),
    });
  });

  app.post('/api/assessment/consent', (req: Request, res: Response) => {
    const {
      session_id,
      intern_name,
      intern_id,
      assessment_type,
      consent_version,
      accepted_at,
      device_verification,
      monitoring_consent_acknowledged,
      rules_and_privacy_acknowledged,
    } = req.body || {};

    const sid = String(session_id || '').trim();
    if (!sid) {
      res.status(400).json({ error: 'session_id is required.' });
      return;
    }

    if (!monitoring_consent_acknowledged || !rules_and_privacy_acknowledged) {
      res.status(400).json({
        error: 'Both monitoring consent and privacy/rules acknowledgments are required.',
      });
      return;
    }

    const acceptedTimestamp = String(accepted_at || new Date().toISOString());
    const all = loadSubmissions();
    const existing = all[sid];
    const cleanName = String(intern_name || existing?.intern_name || 'Candidate').trim();
    const cleanId = String(intern_id || existing?.intern_id || 'PBL-2026-01').trim();
    const cleanType = String(assessment_type || existing?.assessment_type || 'Gate 1').trim();

    const updated: StoredSubmission = {
      session_id: sid,
      intern_name: cleanName,
      intern_id: cleanId,
      assessment_type: cleanType,
      assessment_title: ASSESSMENT_TITLE,
      consent_accepted: true,
      consent_accepted_at: acceptedTimestamp,
      consent_version: String(consent_version || '1.5'),
      device_verification: device_verification || null,
      started_at: existing?.started_at || new Date().toISOString(),
      submitted_at: existing?.submitted_at || null,
      submission_reason: existing?.submission_reason || null,
      answers: existing?.answers || {},
      score: existing?.score ?? null,
      total_marks: QUESTION_BANK.reduce((acc, q) => acc + q.marks, 0),
      answered_count: existing?.answered_count || 0,
      total_questions: QUESTION_BANK.length,
      question_results: existing?.question_results || [],
    };

    saveSubmission(sid, updated);
    syncReviewRecord(sid, {
      intern_name: cleanName,
      intern_id: cleanId,
      assessment_type: cleanType,
      consent_accepted_at: acceptedTimestamp,
    });

    res.json({
      success: true,
      session_id: sid,
      consent_accepted_at: acceptedTimestamp,
    });
  });

  app.get('/api/assessment/questions', (req: Request, res: Response) => {
    const sid = String(req.query.sessionId || '').trim();
    if (!sid) {
      res.status(400).json({ error: 'sessionId is required.' });
      return;
    }

    const all = loadSubmissions();
    const record = all[sid];
    if (!record || !record.consent_accepted) {
      res.status(403).json({
        error: 'Pre-assessment consent must be completed before accessing assessment questions.',
      });
      return;
    }

    if (!record.started_at) {
      updateSubmission(sid, (cur) => ({
        ...cur,
        started_at: cur.started_at || new Date().toISOString(),
      }));
    }

    const studentQuestions = QUESTION_BANK.map(({ correctIndex: _omit, ...q }) => q);

    res.json({
      session_id: sid,
      assessment_title: ASSESSMENT_TITLE,
      duration_seconds: ASSESSMENT_DURATION_SECONDS,
      total_marks: QUESTION_BANK.reduce((acc, q) => acc + q.marks, 0),
      questions: studentQuestions,
    });
  });

  app.post('/api/assessment/submit', async (req: Request, res: Response) => {
    const { session_id, answers, submission_reason, marked_for_review } = req.body || {};
    const sid = String(session_id || '').trim();
    if (!sid) {
      res.status(400).json({ error: 'session_id is required.' });
      return;
    }

    const all = loadSubmissions();
    const record = all[sid];
    if (!record || !record.consent_accepted) {
      res.status(403).json({ error: 'Cannot submit an assessment without valid session consent.' });
      return;
    }

    // If already submitted, return existing stored summary idempotently
    if (record.submitted_at) {
      res.json({
        session_id: record.session_id,
        intern_name: record.intern_name,
        intern_id: record.intern_id,
        assessment_title: record.assessment_title,
        score: record.score,
        total_marks: record.total_marks,
        answered_count: record.answered_count,
        unanswered_count: record.unanswered_count ?? Math.max(0, record.total_questions - record.answered_count),
        marked_count: record.marked_count ?? 0,
        total_questions: record.total_questions,
        consent_accepted_at: record.consent_accepted_at,
        submitted_at: record.submitted_at,
        submission_reason: record.submission_reason || 'manual',
      });
      return;
    }

    const answerMap: Record<string, number | null> =
      answers && typeof answers === 'object' ? answers : {};
    const markedMap: Record<string, boolean> =
      marked_for_review && typeof marked_for_review === 'object' ? marked_for_review : {};

    let score = 0;
    let answeredCount = 0;
    const markedQuestionIds: number[] = [];

    const questionResults: QuestionResultRecord[] = QUESTION_BANK.map((q) => {
      const rawChoice = answerMap[String(q.id)];
      const selectedIdx =
        typeof rawChoice === 'number' && Number.isInteger(rawChoice) && rawChoice >= 0 && rawChoice < q.options.length
          ? rawChoice
          : null;
      if (selectedIdx !== null) answeredCount += 1;
      if (markedMap[String(q.id)]) markedQuestionIds.push(q.id);
      const isCorrect = selectedIdx === q.correctIndex;
      const marksAwarded = isCorrect ? q.marks : 0;
      score += marksAwarded;
      return {
        question_id: q.id,
        topic: q.topic,
        prompt: q.prompt,
        selected_index: selectedIdx,
        selected_text: selectedIdx !== null ? q.options[selectedIdx] : null,
        correct_index: q.correctIndex,
        correct_text: q.options[q.correctIndex],
        is_correct: isCorrect,
        marks_awarded: marksAwarded,
        marks_total: q.marks,
      };
    });

    const submittedAt = new Date().toISOString();
    const reason: 'manual' | 'timer_expired' =
      submission_reason === 'timer_expired' ? 'timer_expired' : 'manual';
    const totalMarks = QUESTION_BANK.reduce((acc, q) => acc + q.marks, 0);
    const totalQuestions = QUESTION_BANK.length;
    const unansweredCount = Math.max(0, totalQuestions - answeredCount);
    const markedCount = markedQuestionIds.length;

    let finalized: StoredSubmission | null = null;
    try {
      finalized = updateSubmission(sid, (cur) => ({
        ...cur,
        submitted_at: submittedAt,
        submission_reason: reason,
        answers: answerMap,
        score,
        total_marks: totalMarks,
        answered_count: answeredCount,
        unanswered_count: unansweredCount,
        marked_count: markedCount,
        marked_question_ids: markedQuestionIds,
        total_questions: totalQuestions,
        question_results: questionResults,
        camera_status: cur.camera_status === 'Disconnected' ? 'Disconnected' : 'Ended Cleanly',
        screen_status:
          cur.screen_status === 'Stopped' || cur.screen_status === 'Disconnected'
            ? cur.screen_status
            : 'Ended Cleanly',
      }));

      if (!finalized) {
        throw new Error('Session record missing during finalization.');
      }

      syncReviewRecord(sid, {
        intern_name: finalized.intern_name,
        intern_id: finalized.intern_id,
        assessment_type: finalized.assessment_type,
        consent_accepted_at: finalized.consent_accepted_at,
        submitted_at: submittedAt,
        exam_score: score,
        exam_total: totalMarks,
        answered_count: answeredCount,
        unanswered_count: unansweredCount,
        marked_count: markedCount,
        total_questions: totalQuestions,
      });
    } catch (persistErr) {
      console.error('[Assessment Submit Persist ERROR]', persistErr);
      res.status(500).json({
        error: `Failed to persist assessment submission: ${(persistErr as Error).message}`,
      });
      return;
    }

    // Safely stop Python proctor tracking & flush telemetry without deleting captured evidence
    await sendSessionStopToPython(sid, finalized.intern_id);

    res.json({
      session_id: finalized.session_id,
      intern_name: finalized.intern_name,
      intern_id: finalized.intern_id,
      assessment_title: finalized.assessment_title,
      score: finalized.score,
      total_marks: finalized.total_marks,
      answered_count: finalized.answered_count,
      unanswered_count: finalized.unanswered_count ?? unansweredCount,
      marked_count: finalized.marked_count ?? markedCount,
      total_questions: finalized.total_questions,
      consent_accepted_at: finalized.consent_accepted_at,
      submitted_at: finalized.submitted_at,
      submission_reason: finalized.submission_reason,
    });
  });

  // --------------------------------------------------------------------------
  // 3. PROCTOR DASHBOARD STATUS CHECK (proctor-dashboard.py on port 8001)
  // --------------------------------------------------------------------------
  app.get('/api/proctor-dashboard/status', async (_req: Request, res: Response) => {
    const dashboardUrl = `http://127.0.0.1:${PROCTOR_DASHBOARD_PORT}/api/overview`;
    const isRunning = await new Promise<boolean>((resolve) => {
      const req = http.get(dashboardUrl, { timeout: 3500 }, (resp) => {
        resp.resume();
        resolve(resp.statusCode === 200);
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
    });

    res.json({
      running: isRunning,
      port: PROCTOR_DASHBOARD_PORT,
      url: '/admin',
      direct_url: `http://localhost:${PROCTOR_DASHBOARD_PORT}`,
      command: `${PYTHON_BIN} proctor-dashboard.py`,
    });
  });

  // --------------------------------------------------------------------------
  // 4. VITE MIDDLEWARE / PRODUCTION STATIC HOSTING
  // --------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] Online Assessment & Proctoring Portal running on http://localhost:${PORT}`);
  });
}

function shutdownWorker() {
  isShuttingDown = true;
  if (pythonProcess && !pythonProcess.killed) {
    pythonProcess.kill('SIGTERM');
    pythonProcess = null;
  }
  if (dashboardProcess && !dashboardProcess.killed) {
    dashboardProcess.kill('SIGTERM');
    dashboardProcess = null;
  }
}

process.on('exit', shutdownWorker);
process.on('SIGINT', () => {
  shutdownWorker();
  process.exit(0);
});
process.on('SIGTERM', () => {
  shutdownWorker();
  process.exit(0);
});

startServer().catch((err) => {
  console.error('[Server FATAL]', err);
  process.exit(1);
});
