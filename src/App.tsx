import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  ChevronLeft,
  ChevronRight,
  Flag,
  Eraser,
  Send,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import {
  AssessmentStage,
  CameraErrorKind,
  CandidateProfile,
  ConsentPayload,
  ProctorHealthStatus,
  ScreenShareStatus,
  StudentQuestion,
  SubmissionSummary,
} from './types/assessment';
import { ConsentStage } from './components/ConsentStage';
import { ProctorStartupGate } from './components/ProctorStartupGate';
import { LiveProctoringPanel } from './components/LiveProctoringPanel';
import { SubmissionModal } from './components/SubmissionModal';
import { CompletionScreen } from './components/CompletionScreen';

function createInitialProfile(): CandidateProfile {
  const params = new URLSearchParams(window.location.search);
  return {
    intern_name: params.get('intern_name') || 'Aarav Sharma',
    intern_id: params.get('intern_id') || 'PBL-2026-01',
    assessment_type: params.get('assessment_type') || 'PBL Online MCQ Assessment',
    session_id: params.get('session_id') || `SESS_${Date.now().toString(36).toUpperCase()}`,
  };
}

function formatTimer(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function classifyWebcamError(err: unknown): { kind: Exclude<CameraErrorKind, null>; message: string } {
  const e = err as { name?: string; message?: string };
  if (e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError') {
    return {
      kind: 'permission_denied',
      message: 'Webcam permission was denied. Allow camera access in your browser settings and retry.',
    };
  }
  if (e?.name === 'NotFoundError' || e?.name === 'DevicesNotFoundError') {
    return {
      kind: 'no_camera',
      message: 'No webcam device detected on this machine. Connect a camera and retry.',
    };
  }
  if (e?.name === 'NotReadableError' || e?.name === 'TrackStartError') {
    return {
      kind: 'connection_failed',
      message: 'Webcam is currently occupied by another application. Close other video apps and retry.',
    };
  }
  return {
    kind: 'connection_failed',
    message: e?.message || 'Unable to access webcam.',
  };
}

async function probeWebcamPlayback(stream: MediaStream): Promise<void> {
  const track = stream.getVideoTracks()[0];
  if (!track || track.readyState !== 'live') {
    throw new Error('Webcam returned no active video track.');
  }

  const probe = document.createElement('video');
  probe.muted = true;
  probe.playsInline = true;
  probe.autoplay = true;
  probe.srcObject = stream;

  try {
    await probe.play().catch((err) => {
      throw new Error((err as Error)?.message || 'Browser blocked webcam video playback.');
    });

    const deadline = Date.now() + 3500;
    while (Date.now() < deadline) {
      if (track.readyState !== 'live') {
        throw new Error('Webcam stream ended during initialization.');
      }
      if (
        probe.readyState >= 2 &&
        probe.videoWidth > 0 &&
        probe.videoHeight > 0 &&
        !track.muted
      ) {
        return;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    if (track.muted) {
      throw new Error(
        'Webcam track is muted or blocked by your operating system or privacy shutter.'
      );
    }
    throw new Error(
      'Webcam opened but produced no visible video frames. Check your camera driver or privacy settings.'
    );
  } finally {
    probe.pause();
    probe.srcObject = null;
  }
}

function classifyScreenShareError(err: unknown): { status: ScreenShareStatus; message: string } {
  const e = err as { name?: string; message?: string };
  const msgLower = String(e?.message || '').toLowerCase();
  let isEmbedded = false;
  try {
    isEmbedded = window.self !== window.top;
  } catch {
    isEmbedded = true;
  }

  if (e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError' || e?.name === 'AbortError') {
    if (
      isEmbedded &&
      (msgLower.includes('policy') ||
        msgLower.includes('disallowed') ||
        msgLower.includes('permission') ||
        msgLower.includes('display-capture'))
    ) {
      return {
        status: 'permission_denied',
        message:
          'Screen sharing was blocked by the outer embedded preview host (display-capture Permissions-Policy). Open the assessment in a dedicated browser tab to share your entire screen.',
      };
    }
    return {
      status: 'permission_denied',
      message:
        'Screen sharing permission was denied or canceled. Click "Share Entire Screen", select Entire Screen, and click Share.',
    };
  }
  if (e?.name === 'NotSupportedError') {
    return {
      status: 'permission_denied',
      message: 'This browser does not support getDisplayMedia screen sharing.',
    };
  }
  return {
    status: 'disconnected',
    message: e?.message || 'Unable to start screen sharing.',
  };
}

async function probeScreenSharePlayback(stream: MediaStream): Promise<{ width: number; height: number }> {
  const track = stream.getVideoTracks()[0];
  if (!track || track.readyState !== 'live') {
    throw new Error('Screen sharing returned no active video track.');
  }

  const probe = document.createElement('video');
  probe.muted = true;
  probe.playsInline = true;
  probe.autoplay = true;
  probe.srcObject = stream;

  try {
    await probe.play().catch((err) => {
      throw new Error((err as Error)?.message || 'Browser blocked screen-share video playback.');
    });

    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      if (track.readyState !== 'live') {
        throw new Error('Screen sharing ended during initialization.');
      }
      if (probe.readyState >= 2 && probe.videoWidth > 0 && probe.videoHeight > 0 && !track.muted) {
        return { width: probe.videoWidth, height: probe.videoHeight };
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    throw new Error('Screen sharing did not produce active video frames.');
  } finally {
    probe.pause();
    probe.srcObject = null;
  }
}

async function captureSnapshotFromStream(
  stream: MediaStream | null,
  maxWidth = 1280
): Promise<string | null> {
  if (!stream) return null;
  const track = stream.getVideoTracks()[0];
  if (!track || track.readyState !== 'live' || track.muted) return null;

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.srcObject = stream;

  try {
    await video.play();
    const deadline = Date.now() + 1200;
    while (Date.now() < deadline) {
      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        break;
      }
      await new Promise((r) => setTimeout(r, 60));
    }
    if (video.videoWidth <= 0 || video.videoHeight <= 0) return null;

    const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.7);
  } catch {
    return null;
  } finally {
    video.pause();
    video.srcObject = null;
  }
}

export default function App() {
  const [stage, setStage] = useState<AssessmentStage>('consent');
  const [candidate, setCandidate] = useState<CandidateProfile>(createInitialProfile);
  const [assessmentTitle, setAssessmentTitle] = useState<string>(
    'PBL Assessment – Computer Vision & Proctoring Systems'
  );
  const [questions, setQuestions] = useState<StudentQuestion[]>([]);
  const [totalMarks, setTotalMarks] = useState<number>(10);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, number | null>>({});
  const [markedForReview, setMarkedForReview] = useState<Record<number, boolean>>({});
  const [remainingSeconds, setRemainingSeconds] = useState<number>(15 * 60);

  // Step 2 Startup State
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const startupTokenRef = useRef<number>(0);
  const [cameraState, setCameraState] = useState<'requesting' | 'ready' | 'error'>('requesting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraErrorKind, setCameraErrorKind] = useState<CameraErrorKind>(null);
  const [pipelineState, setPipelineState] = useState<'checking' | 'ready' | 'error'>('checking');
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [proctorHealth, setProctorHealth] = useState<ProctorHealthStatus | null>(null);
  const [cameraLostNotice, setCameraLostNotice] = useState<string | null>(null);

  // Real Full-Screen Sharing State (lives at top-level across Step 2 -> Step 3 exam)
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const [screenShareStatus, setScreenShareStatus] = useState<ScreenShareStatus>('not_started');
  const [screenError, setScreenError] = useState<string | null>(null);
  const [screenSurface, setScreenSurface] = useState<string | null>(null);
  const [screenDims, setScreenDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [screenLostNotice, setScreenLostNotice] = useState<string | null>(null);
  const candidateRef = useRef(candidate);
  candidateRef.current = candidate;

  // Step 4 Submission State
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submissionSummary, setSubmissionSummary] = useState<SubmissionSummary | null>(null);
  const hasSubmittedRef = useRef<boolean>(false);

  const stopWebcamTracks = useCallback(() => {
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach((track) => track.stop());
      webcamStreamRef.current = null;
    }
    setWebcamStream(null);
  }, []);

  const stopScreenTracks = useCallback(() => {
    const existing = screenStreamRef.current;
    screenStreamRef.current = null;
    if (existing) {
      existing.getTracks().forEach((track) => track.stop());
    }
    setScreenStream(null);
  }, []);

  // Initialize assessment session on mount & guarantee camera + screen cleanup on unload
  const initSession = useCallback(async (profile: CandidateProfile) => {
    try {
      const res = await fetch('/api/assessment/session/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile),
      });
      if (res.ok) {
        const data = await res.json();
        setCandidate((prev) => ({
          ...prev,
          session_id: data.session_id || prev.session_id,
        }));
      }
    } catch {
      // ignore transient startup network error; consent POST also ensures session exists
    }
  }, []);

  useEffect(() => {
    initSession(candidate);
    const handleUnload = () => {
      startupTokenRef.current += 1;
      stopWebcamTracks();
      stopScreenTracks();
    };
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      handleUnload();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const acquireVerifiedWebcam = useCallback(
    async (token: number): Promise<MediaStream | null> => {
      stopWebcamTracks();
      // Give the consent iframe time to release hardware driver handles
      await new Promise((r) => setTimeout(r, 250));
      if (startupTokenRef.current !== token) return null;

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        throw Object.assign(
          new Error('Browser does not support WebRTC getUserMedia webcam capture.'),
          { name: 'NotSupportedError' }
        );
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 24 },
            facingMode: 'user',
          },
          audio: false,
        });
      } catch (err) {
        const e = err as { name?: string };
        if (e?.name === 'OverconstrainedError' || e?.name === 'ConstraintNotSatisfiedError') {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } else {
          throw err;
        }
      }

      if (startupTokenRef.current !== token) {
        stream.getTracks().forEach((t) => t.stop());
        return null;
      }

      try {
        await probeWebcamPlayback(stream);
      } catch (probeErr) {
        stream.getTracks().forEach((t) => t.stop());
        throw probeErr;
      }

      if (startupTokenRef.current !== token) {
        stream.getTracks().forEach((t) => t.stop());
        return null;
      }

      webcamStreamRef.current = stream;
      setWebcamStream(stream);
      return stream;
    },
    [stopWebcamTracks]
  );

  const acquireVerifiedScreenShare = useCallback(async (): Promise<MediaStream | null> => {
    setScreenError(null);
    setScreenLostNotice(null);

    if (
      !window.isSecureContext ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== 'function'
    ) {
      setScreenShareStatus('permission_denied');
      setScreenError('Browser does not support WebRTC getDisplayMedia screen sharing.');
      return null;
    }

    stopScreenTracks();
    setScreenShareStatus('permission_required');

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: { cursor: 'always', displaySurface: 'monitor' } as MediaTrackConstraints,
          audio: false,
        });
      } catch (constraintErr) {
        const ce = constraintErr as { name?: string };
        if (ce?.name === 'OverconstrainedError' || ce?.name === 'TypeError') {
          stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        } else {
          throw constraintErr;
        }
      }

      const track = stream.getVideoTracks()[0];
      if (!track || track.readyState !== 'live') {
        stream.getTracks().forEach((t) => t.stop());
        throw new Error('Screen sharing returned no live video track.');
      }

      const settings = track.getSettings ? (track.getSettings() as MediaTrackSettings & { displaySurface?: string }) : {};
      const surface = settings.displaySurface || 'unknown';

      if (surface === 'window' || surface === 'browser') {
        stream.getTracks().forEach((t) => t.stop());
        setScreenShareStatus('permission_denied');
        setScreenSurface(surface);
        setScreenError(
          `You selected a ${surface === 'browser' ? 'browser tab' : 'single window'}. Entire Screen / Full Display is strictly required. Click "Share Entire Screen" and select Entire Screen.`
        );
        return null;
      }

      let dims: { width: number; height: number };
      try {
        dims = await probeScreenSharePlayback(stream);
      } catch (probeErr) {
        stream.getTracks().forEach((t) => t.stop());
        throw probeErr;
      }

      track.addEventListener('ended', () => {
        if (screenStreamRef.current !== stream || hasSubmittedRef.current) return;
        screenStreamRef.current = null;
        setScreenStream(null);
        setScreenShareStatus('stopped');
        const reason =
          'Screen sharing stopped! Click "Share Entire Screen" immediately to resume proctored screen monitoring.';
        setScreenError(reason);
        setScreenLostNotice(reason);

        const activeCand = candidateRef.current;
        captureSnapshotFromStream(webcamStreamRef.current, 640).then((webcamSnap) => {
          fetch('/api/v1/proctor/log-event', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              student_id: activeCand.intern_id,
              session_id: activeCand.session_id,
              event_name: 'Screen Sharing Stopped',
              severity: 'CRITICAL',
              description: 'Candidate stopped entire-screen sharing during session.',
              timestamp: new Date().toISOString(),
              window_focused: !document.hidden,
              display_surface: surface,
              webcam_frame_base64: webcamSnap,
            }),
          }).catch(() => {});
        });
      });

      track.addEventListener('mute', () => {
        if (screenStreamRef.current !== stream || hasSubmittedRef.current) return;
        setScreenShareStatus('disconnected');
        setScreenLostNotice('Screen sharing stream became muted or unavailable.');
      });

      screenStreamRef.current = stream;
      setScreenStream(stream);
      setScreenSurface(surface);
      setScreenDims({ w: dims.width, h: dims.height });
      setScreenShareStatus('active');
      setScreenError(null);
      setScreenLostNotice(null);

      // Capture real initial screen snapshot & log Screen Sharing Started
      const activeCand = candidateRef.current;
      captureSnapshotFromStream(stream, 1280).then((screenSnap) => {
        fetch('/api/v1/proctor/log-event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            student_id: activeCand.intern_id,
            session_id: activeCand.session_id,
            event_name: 'Screen Sharing Started',
            severity: 'INFO',
            description: `Entire-screen sharing verified (${surface}, ${dims.width}x${dims.height}).`,
            timestamp: new Date().toISOString(),
            window_focused: !document.hidden,
            display_surface: surface,
            screen_frame_base64: screenSnap,
          }),
        }).catch(() => {});
      });

      return stream;
    } catch (err) {
      const { status, message } = classifyScreenShareError(err);
      setScreenShareStatus(status);
      setScreenError(message);
      stopScreenTracks();
      return null;
    }
  }, [stopScreenTracks]);

  // Step 2: Acquire real webcam + verify CV pipeline + preload questions (exam unlocks once screen share is also active)
  const startProctoringPipeline = useCallback(
    async (sessionId: string) => {
      const token = ++startupTokenRef.current;

      setStage('initializing_proctor');
      setCameraState('requesting');
      setCameraError(null);
      setCameraErrorKind(null);
      setPipelineState('checking');
      setPipelineError(null);
      setCameraLostNotice(null);
      setScreenLostNotice(null);

      // 1. Start Webcam Mode and verify real decoded frames
      try {
        const stream = await acquireVerifiedWebcam(token);
        if (!stream || startupTokenRef.current !== token) return;
        setCameraState('ready');
        setCameraErrorKind(null);
      } catch (err) {
        if (startupTokenRef.current !== token) return;
        const { kind, message } = classifyWebcamError(err);
        setCameraState('error');
        setCameraErrorKind(kind);
        setCameraError(message);
        stopWebcamTracks();
        return;
      }

      // 2. Verify ProctorService.py (final_detection.py pipeline) health
      let modelsReady = false;
      let latestHealth: ProctorHealthStatus | null = null;

      for (let attempt = 0; attempt < 25; attempt++) {
        if (startupTokenRef.current !== token) {
          stopWebcamTracks();
          return;
        }
        try {
          const res = await fetch('/api/v1/proctor/health');
          const health: ProctorHealthStatus = await res.json();
          if (startupTokenRef.current !== token) {
            stopWebcamTracks();
            return;
          }
          latestHealth = health;
          setProctorHealth(health);

          if (health.models_ready && health.worker_running) {
            modelsReady = true;
            break;
          }
          if (health.worker_error) {
            setPipelineState('error');
            setPipelineError(health.worker_error);
            stopWebcamTracks();
            return;
          }
        } catch (err) {
          if (startupTokenRef.current !== token) {
            stopWebcamTracks();
            return;
          }
          setPipelineState('error');
          setPipelineError((err as Error).message || 'Unable to reach proctoring backend.');
          stopWebcamTracks();
          return;
        }
        await new Promise((r) => setTimeout(r, 800));
      }

      if (startupTokenRef.current !== token) {
        stopWebcamTracks();
        return;
      }

      if (!modelsReady) {
        setPipelineState('error');
        setPipelineError(
          latestHealth?.worker_error ||
            'Computer vision detection models failed to finish loading in ProctorService.py.'
        );
        stopWebcamTracks();
        return;
      }

      setPipelineState('ready');

      // 3. Load gated MCQ Questions from server
      try {
        const qRes = await fetch(
          `/api/assessment/questions?sessionId=${encodeURIComponent(sessionId)}`
        );
        const qData = await qRes.json();
        if (startupTokenRef.current !== token) {
          stopWebcamTracks();
          return;
        }
        if (!qRes.ok) {
          throw new Error(qData.error || 'Failed to load assessment questions.');
        }
        setAssessmentTitle(qData.assessment_title);
        setQuestions(qData.questions || []);
        setTotalMarks(qData.total_marks || 10);
        setRemainingSeconds(qData.duration_seconds || 15 * 60);
        setCurrentIdx(0);
        hasSubmittedRef.current = false;
      } catch (err) {
        if (startupTokenRef.current !== token) {
          stopWebcamTracks();
          return;
        }
        setPipelineState('error');
        setPipelineError((err as Error).message || 'Could not start exam session.');
        stopWebcamTracks();
      }
    },
    [acquireVerifiedWebcam, stopWebcamTracks]
  );

  // Automatically unlock Step 3 ('exam') ONLY when Webcam + CV Pipeline + Real Screen Share are ALL active & questions loaded
  useEffect(() => {
    if (
      stage === 'initializing_proctor' &&
      cameraState === 'ready' &&
      pipelineState === 'ready' &&
      screenShareStatus === 'active' &&
      screenStream &&
      questions.length > 0
    ) {
      setStage('exam');
    }
  }, [stage, cameraState, pipelineState, screenShareStatus, screenStream, questions.length]);

  const reconnectCameraInExam = useCallback(async () => {
    const token = ++startupTokenRef.current;
    setCameraLostNotice(null);
    setCameraError(null);
    setCameraErrorKind(null);

    try {
      const stream = await acquireVerifiedWebcam(token);
      if (!stream || startupTokenRef.current !== token) return;
      setCameraState('ready');
      setCameraErrorKind(null);
      setCameraLostNotice(null);
    } catch (err) {
      if (startupTokenRef.current !== token) return;
      const { kind, message } = classifyWebcamError(err);
      setCameraState('error');
      setCameraErrorKind(kind);
      setCameraError(message);
      setCameraLostNotice(message);
      stopWebcamTracks();
    }
  }, [acquireVerifiedWebcam, stopWebcamTracks]);

  const handleCameraLost = useCallback((reason: string, kind?: CameraErrorKind) => {
    setCameraLostNotice(reason);
    setCameraErrorKind(kind || 'connection_failed');
  }, []);

  // Step 1 -> Step 2 handler
  const handleConsentCompleted = useCallback(
    async (payload: ConsentPayload) => {
      const updatedCandidate: CandidateProfile = {
        intern_name:
          payload.intern_name && !payload.intern_name.includes('Not Available')
            ? payload.intern_name
            : candidate.intern_name,
        intern_id:
          payload.intern_id && !payload.intern_id.includes('Not Available')
            ? payload.intern_id
            : candidate.intern_id,
        assessment_type: payload.assessment_type || candidate.assessment_type,
        session_id:
          payload.session_id && !payload.session_id.includes('Assigned')
            ? payload.session_id
            : candidate.session_id,
      };
      setCandidate(updatedCandidate);

      const res = await fetch('/api/assessment/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          intern_name: updatedCandidate.intern_name,
          intern_id: updatedCandidate.intern_id,
          session_id: updatedCandidate.session_id,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to persist consent acceptance.');
      }

      await startProctoringPipeline(updatedCandidate.session_id);
    },
    [candidate, startProctoringPipeline]
  );

  const handleRetryProctoring = useCallback(async () => {
    try {
      await fetch('/api/v1/proctor/restart', { method: 'POST' });
    } catch {
      // continue to health check
    }
    await startProctoringPipeline(candidate.session_id);
  }, [candidate.session_id, startProctoringPipeline]);

  // Step 4: Finalize & Submit Assessment
  const finalizeSubmission = useCallback(
    async (reason: 'manual' | 'timer_expired') => {
      if (hasSubmittedRef.current) return;
      hasSubmittedRef.current = true;
      setIsSubmitting(true);
      setSubmitError(null);

      try {
        const res = await fetch('/api/assessment/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            session_id: candidate.session_id,
            answers,
            marked_for_review: markedForReview,
            submission_reason: reason,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Submission failed.');
        }
        stopWebcamTracks();
        stopScreenTracks();
        setSubmissionSummary(data as SubmissionSummary);
        setIsSubmitModalOpen(false);
        setStage('submitted');
      } catch (err) {
        hasSubmittedRef.current = false;
        const msg = (err as Error).message || 'Submission failed; please try again.';
        setSubmitError(msg);
      } finally {
        setIsSubmitting(false);
      }
    },
    [answers, markedForReview, candidate.session_id, stopWebcamTracks, stopScreenTracks]
  );

  // Countdown Timer during active exam
  useEffect(() => {
    if (stage !== 'exam') return;

    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          finalizeSubmission('timer_expired');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [stage, finalizeSubmission]);

  const handleStartNewDemo = useCallback(async () => {
    startupTokenRef.current += 1;
    stopWebcamTracks();
    stopScreenTracks();
    const fresh: CandidateProfile = {
      ...candidate,
      session_id: `SESS_${Date.now().toString(36).toUpperCase()}`,
    };
    setCandidate(fresh);
    setAnswers({});
    setMarkedForReview({});
    setQuestions([]);
    setCurrentIdx(0);
    setSubmissionSummary(null);
    setCameraError(null);
    setCameraErrorKind(null);
    setCameraLostNotice(null);
    setScreenShareStatus('not_started');
    setScreenError(null);
    setScreenSurface(null);
    setScreenDims({ w: 0, h: 0 });
    setScreenLostNotice(null);
    setSubmitError(null);
    hasSubmittedRef.current = false;
    setStage('consent');
    await initSession(fresh);
  }, [candidate, initSession, stopWebcamTracks, stopScreenTracks]);

  const answeredCount = useMemo(
    () =>
      questions.filter((q) => {
        const val = answers[String(q.id)];
        return typeof val === 'number' && val >= 0;
      }).length,
    [questions, answers]
  );

  const markedCount = useMemo(
    () => questions.filter((q) => Boolean(markedForReview[q.id])).length,
    [questions, markedForReview]
  );

  // --------------------------------------------------------------------------
  // RENDER STAGES
  // --------------------------------------------------------------------------
  if (stage === 'consent') {
    return (
      <ConsentStage
        candidate={candidate}
        onUpdateCandidate={(updated) => {
          setCandidate(updated);
          initSession(updated);
        }}
        onConsentCompleted={handleConsentCompleted}
      />
    );
  }

  if (stage === 'initializing_proctor') {
    return (
      <ProctorStartupGate
        cameraState={cameraState}
        cameraError={cameraError}
        cameraErrorKind={cameraErrorKind}
        screenShareStatus={screenShareStatus}
        screenError={screenError}
        screenSurface={screenSurface}
        screenDims={screenDims}
        pipelineState={pipelineState}
        pipelineError={pipelineError}
        proctorHealth={proctorHealth}
        onRequestScreenShare={acquireVerifiedScreenShare}
        onRetryStartup={handleRetryProctoring}
        onBackToConsent={() => {
          startupTokenRef.current += 1;
          stopWebcamTracks();
          stopScreenTracks();
          setScreenShareStatus('not_started');
          setScreenError(null);
          setStage('consent');
        }}
      />
    );
  }

  if (stage === 'submitted' && submissionSummary) {
    return (
      <CompletionScreen summary={submissionSummary} onStartNewDemo={handleStartNewDemo} />
    );
  }

  // Stage === 'exam': CBT Student Exam Dashboard
  const currentQuestion = questions[currentIdx];
  const selectedOption = currentQuestion ? answers[String(currentQuestion.id)] ?? null : null;
  const isMarked = currentQuestion ? Boolean(markedForReview[currentQuestion.id]) : false;
  const remainingCount = Math.max(0, questions.length - answeredCount);
  const timerUrgent = remainingSeconds <= 60;
  const timerWarning = remainingSeconds > 60 && remainingSeconds <= 180;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Sticky Top Header Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-indigo-700 text-white flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              {assessmentTitle}
            </h1>
            <p className="text-xs text-slate-500 truncate">
              Candidate: <span className="font-semibold text-slate-800">{candidate.intern_name}</span>{' '}
              &middot; ID: <span className="font-mono text-slate-700">{candidate.intern_id}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div
            className={`px-3 py-1.5 rounded-lg border flex items-center gap-2 ${
              timerUrgent
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : timerWarning
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-slate-50 border-slate-200 text-slate-900'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <div className="leading-none">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Time Remaining
              </span>
              <span className="font-mono text-sm font-bold tabular-nums">
                {formatTimer(remainingSeconds)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setSubmitError(null);
              setIsSubmitModalOpen(true);
            }}
            className="px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shadow-xs"
          >
            <Send className="w-3.5 h-3.5" />
            Submit Test
          </button>
        </div>
      </header>

      {/* Exam Info Strip */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5">
        <div className="max-w-[1400px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <span>
              Total Questions:{' '}
              <strong className="text-slate-900 tabular-nums">{questions.length}</strong>
            </span>
            <span>
              Total Marks:{' '}
              <strong className="text-slate-900 tabular-nums">{totalMarks}</strong>
            </span>
            <span>
              Current Question:{' '}
              <strong className="text-indigo-700 tabular-nums">
                {questions.length > 0 ? `${currentIdx + 1} of ${questions.length}` : '-'}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <span>
              Answered:{' '}
              <strong className="text-emerald-700 tabular-nums">{answeredCount}</strong>
            </span>
            <span>
              Marked for Review:{' '}
              <strong className="text-amber-700 tabular-nums">{markedCount}</strong>
            </span>
            <span>
              Remaining:{' '}
              <strong className="text-slate-900 tabular-nums">{remainingCount}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Camera Disconnection Warning Banner (only if real camera drops mid-exam) */}
      {cameraLostNotice && (
        <div className="max-w-[1400px] w-full mx-auto px-4 sm:px-6 pt-4">
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>
                <strong>Proctoring Interruption:</strong> {cameraLostNotice}
              </span>
            </div>
            <button
              type="button"
              onClick={reconnectCameraInExam}
              className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold text-xs transition cursor-pointer"
            >
              Reconnect Camera
            </button>
          </div>
        </div>
      )}

      {/* Screen Sharing Stopped Warning Banner (if candidate stops sharing mid-exam) */}
      {screenLostNotice && screenShareStatus !== 'active' && (
        <div className="max-w-[1400px] w-full mx-auto px-4 sm:px-6 pt-3">
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-950 text-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>
                <strong>Screen Sharing Stopped:</strong> {screenLostNotice}
              </span>
            </div>
            <button
              type="button"
              onClick={acquireVerifiedScreenShare}
              className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold text-xs transition cursor-pointer"
            >
              Share Entire Screen
            </button>
          </div>
        </div>
      )}

      {/* Main 3-Column CBT Workspace */}
      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Question Navigation Panel */}
        <section
          aria-label="Question Navigation"
          className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-4 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Question Palette
            </h2>
            <span className="text-[11px] font-mono text-slate-500 tabular-nums">
              {answeredCount}/{questions.length}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIdx;
              const isAns = typeof answers[String(q.id)] === 'number';
              const isRev = Boolean(markedForReview[q.id]);

              let btnStyle =
                'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300';
              if (isAns && !isRev) {
                btnStyle =
                  'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100';
              } else if (isRev) {
                btnStyle =
                  'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100';
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIdx(idx)}
                  aria-label={`Question ${idx + 1}${isAns ? ' Answered' : ' Unanswered'}${
                    isRev ? ' Marked for Review' : ''
                  }`}
                  className={`relative h-10 rounded-lg border font-mono text-xs font-semibold tabular-nums transition cursor-pointer flex items-center justify-center ${btnStyle} ${
                    isCurrent ? 'ring-2 ring-indigo-600 border-indigo-600 font-bold' : ''
                  }`}
                >
                  {idx + 1}
                  {isRev && (
                    <span
                      className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-600"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Palette Legend */}
          <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-[11px] text-slate-600">
            <div className="flex items-center gap-2">
              <span className="w-4 h-4 rounded border-2 border-indigo-600 bg-white inline-block shrink-0" />
              <span>Current</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-4 h-4 rounded border border-emerald-300 bg-emerald-50 inline-block shrink-0" />
              <span>Answered</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-4 h-4 rounded border border-amber-300 bg-amber-50 inline-block shrink-0" />
              <span>Review</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-4 h-4 rounded border border-slate-200 bg-slate-50 inline-block shrink-0" />
              <span>Unanswered</span>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
            <span>Answers are saved automatically as you navigate across questions.</span>
          </div>
        </section>

        {/* Center Column: Main Question Card */}
        <section
          aria-label="Question Content"
          className="lg:col-span-6 bg-white border border-slate-200 rounded-xl flex flex-col justify-between min-h-[460px]"
        >
          {currentQuestion ? (
            <>
              <div>
                {/* Question Card Header */}
                <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs">
                    <span className="font-bold text-slate-900">
                      Question {currentIdx + 1} of {questions.length}
                    </span>
                    <span className="text-slate-300">&bull;</span>
                    <span className="text-slate-600 font-medium">Multiple Choice</span>
                    <span className="text-slate-300">&bull;</span>
                    <span className="font-mono text-indigo-700 font-semibold">
                      {currentQuestion.marks} Mark
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setMarkedForReview((prev) => ({
                        ...prev,
                        [currentQuestion.id]: !prev[currentQuestion.id],
                      }))
                    }
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                      isMarked
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Flag className="w-3.5 h-3.5" />
                    {isMarked ? 'Marked for Review' : 'Mark for Review'}
                  </button>
                </div>

                {/* Question Prompt & Options */}
                <div className="p-6 space-y-5">
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {currentQuestion.topic}
                    </p>
                    <h2 className="text-base sm:text-[17px] font-semibold text-slate-900 leading-relaxed">
                      {currentQuestion.prompt}
                    </h2>
                  </div>

                  <div className="space-y-2.5" role="radiogroup" aria-label={`Options for Question ${currentIdx + 1}`}>
                    {currentQuestion.options.map((optText, optIdx) => {
                      const isSelected = selectedOption === optIdx;
                      const letter = String.fromCharCode(65 + optIdx);

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() =>
                            setAnswers((prev) => ({
                              ...prev,
                              [String(currentQuestion.id)]: optIdx,
                            }))
                          }
                          className={`w-full text-left p-3.5 rounded-xl border transition flex items-start gap-3 cursor-pointer ${
                            isSelected
                              ? 'bg-indigo-50/70 border-indigo-600 text-slate-950 ring-1 ring-indigo-600'
                              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50 hover:border-slate-300'
                          }`}
                        >
                          <span
                            className={`w-6 h-6 rounded-md font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 border ${
                              isSelected
                                ? 'bg-indigo-700 border-indigo-700 text-white'
                                : 'bg-slate-50 border-slate-300 text-slate-600'
                            }`}
                          >
                            {letter}
                          </span>
                          <span className="text-sm leading-snug pt-0.5">{optText}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Card Action Footer */}
              <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-200 rounded-b-xl flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentIdx === 0}
                    onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Previous Question
                  </button>

                  <button
                    type="button"
                    disabled={selectedOption === null}
                    onClick={() =>
                      setAnswers((prev) => {
                        const copy = { ...prev };
                        delete copy[String(currentQuestion.id)];
                        return copy;
                      })
                    }
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    Clear Response
                  </button>
                </div>

                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    Next Question
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsSubmitModalOpen(true)}
                    className="px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Review &amp; Submit
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-xs text-slate-500">
              Loading assessment questions...
            </div>
          )}
        </section>

        {/* Right Column: Live Proctoring Panel */}
        <div className="lg:col-span-3">
          <LiveProctoringPanel
            studentId={candidate.intern_id}
            sessionId={candidate.session_id}
            webcamStream={webcamStream}
            screenStream={screenStream}
            cameraErrorKind={cameraErrorKind}
            cameraErrorMessage={cameraLostNotice}
            screenShareStatus={screenShareStatus}
            screenError={screenError}
            screenSurface={screenSurface}
            isActive={stage === 'exam'}
            onCameraLost={handleCameraLost}
            onReconnectCamera={reconnectCameraInExam}
            onReconnectScreenShare={acquireVerifiedScreenShare}
          />
        </div>
      </main>

      {/* Bottom Navigation Strip */}
      <footer className="bg-white border-t border-slate-200 px-4 sm:px-6 py-3">
        <div className="max-w-[1400px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
          <button
            type="button"
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Previous
          </button>

          <div className="text-slate-600 font-medium tabular-nums">
            Question <strong className="text-slate-900">{currentIdx + 1}</strong> of{' '}
            <strong className="text-slate-900">{questions.length}</strong> &middot;{' '}
            <strong className="text-emerald-700">{answeredCount}</strong> Answered
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentIdx >= questions.length - 1}
              onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsSubmitModalOpen(true)}
              className="px-4 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              Submit Test
            </button>
          </div>
        </div>
      </footer>

      <SubmissionModal
        isOpen={isSubmitModalOpen}
        totalQuestions={questions.length}
        answeredCount={answeredCount}
        markedCount={markedCount}
        isSubmitting={isSubmitting}
        submitError={submitError}
        onCancel={() => {
          setSubmitError(null);
          setIsSubmitModalOpen(false);
        }}
        onConfirm={() => finalizeSubmission('manual')}
      />
    </div>
  );
}
