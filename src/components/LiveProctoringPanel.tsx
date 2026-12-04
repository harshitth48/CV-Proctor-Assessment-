import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Video, Monitor, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react';
import { CameraErrorKind, ProctorEvent, ScreenShareStatus } from '../types/assessment';

interface LiveProctoringPanelProps {
  studentId: string;
  sessionId: string;
  webcamStream: MediaStream | null;
  screenStream: MediaStream | null;
  cameraErrorKind?: CameraErrorKind;
  cameraErrorMessage?: string | null;
  screenShareStatus: ScreenShareStatus;
  screenError?: string | null;
  screenSurface?: string | null;
  isActive: boolean;
  onCameraLost: (reason: string, kind?: CameraErrorKind) => void;
  onReconnectCamera?: () => void;
  onReconnectScreenShare?: () => void;
}

interface ActiveWarningBanner {
  eventName: string;
  severity: 'CRITICAL' | 'WARNING';
  detail: string;
  receivedAt: number;
}

const NON_WARNING_EVENTS = new Set([
  'Hand-Object Interaction',
  'Stationery Present',
]);

const CRITICAL_EVENT_NAMES = new Set([
  'Screen Sharing Stopped',
  'Screen Sharing Disconnected',
  'Camera Disconnected',
  'Multiple People Detected',
  'Prohibited Item Detected',
  'Electronic Device Detected',
  'Mobile Phone Detected',
  'Candidate Missing',
]);

function selectPrimaryWarning(events: ProctorEvent[]): ProctorEvent | null {
  const candidates = events.filter(
    (ev) => ev && ev.event_name && !NON_WARNING_EVENTS.has(ev.event_name)
  );
  if (candidates.length === 0) return null;

  const rank = (sev: string, name: string): number => {
    const s = String(sev || '').toUpperCase();
    if (s.includes('CRITICAL') || CRITICAL_EVENT_NAMES.has(name)) return 3;
    if (s.includes('WARNING')) return 2;
    return 1;
  };

  return [...candidates].sort(
    (a, b) => rank(b.severity, b.event_name) - rank(a.severity, a.event_name)
  )[0];
}

function formatScreenStatusLabel(status: ScreenShareStatus): string {
  switch (status) {
    case 'active':
      return 'Active';
    case 'permission_required':
      return 'Permission Required';
    case 'disconnected':
    case 'stopped':
      return 'Disconnected';
    case 'permission_denied':
      return 'Permission Denied';
    default:
      return 'Not Started';
  }
}

export const LiveProctoringPanel: React.FC<LiveProctoringPanelProps> = ({
  studentId,
  sessionId,
  webcamStream,
  screenStream,
  cameraErrorKind = null,
  cameraErrorMessage = null,
  screenShareStatus,
  screenError = null,
  screenSurface = null,
  isActive,
  onCameraLost,
  onReconnectCamera,
  onReconnectScreenShare,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const frameCounterRef = useRef(0);
  const screenFrameCounterRef = useRef(0);
  const lastBlurSentRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const consecutiveZeroFramesRef = useRef(0);
  const warningTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onCameraLostRef = useRef(onCameraLost);
  onCameraLostRef.current = onCameraLost;

  const [pipelineStatus, setPipelineStatus] = useState<'active' | 'connecting' | 'error'>('connecting');
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [windowFocused, setWindowFocused] = useState(true);
  const [lastSyncTime, setLastSyncTime] = useState<string>('--:--:--');
  const [lastScreenSyncTime, setLastScreenSyncTime] = useState<string>('--:--:--');
  const [activeWarning, setActiveWarning] = useState<ActiveWarningBanner | null>(null);

  // Real browser webcam rendering & track health states
  const [streamAttached, setStreamAttached] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoDims, setVideoDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [trackLive, setTrackLive] = useState(false);
  const [trackMuted, setTrackMuted] = useState(false);
  const [localCameraError, setLocalCameraError] = useState<string | null>(null);
  const [blackFrameWarning, setBlackFrameWarning] = useState(false);

  // Real browser screen-share rendering & track health states
  const [screenVideoPlaying, setScreenVideoPlaying] = useState(false);
  const [screenDims, setScreenDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [screenTrackLive, setScreenTrackLive] = useState(false);

  const captureScreenFrameBase64 = useCallback((): string | null => {
    const sVideo = screenVideoRef.current;
    const sCanvas = screenCanvasRef.current;
    if (
      !sVideo ||
      !sCanvas ||
      sVideo.readyState < 2 ||
      sVideo.videoWidth <= 0 ||
      sVideo.videoHeight <= 0 ||
      sVideo.paused
    ) {
      return null;
    }
    const maxW = 1280;
    const scale = sVideo.videoWidth > maxW ? maxW / sVideo.videoWidth : 1;
    sCanvas.width = Math.max(1, Math.round(sVideo.videoWidth * scale));
    sCanvas.height = Math.max(1, Math.round(sVideo.videoHeight * scale));
    const ctx = sCanvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(sVideo, 0, 0, sCanvas.width, sCanvas.height);
    return sCanvas.toDataURL('image/jpeg', 0.68);
  }, []);

  const showCandidateWarning = useCallback(
    (eventName: string, severity: 'CRITICAL' | 'WARNING', detail: string, sticky = false) => {
      setActiveWarning({
        eventName,
        severity,
        detail,
        receivedAt: Date.now(),
      });
      if (warningTimeoutRef.current) {
        clearTimeout(warningTimeoutRef.current);
        warningTimeoutRef.current = null;
      }
      if (!sticky) {
        warningTimeoutRef.current = setTimeout(() => {
          setActiveWarning(null);
        }, 6000);
      }
    },
    []
  );

  // Attach real webcam MediaStream to <video> and verify actual frame playback
  useEffect(() => {
    const video = videoRef.current;
    setVideoPlaying(false);
    setVideoDims({ w: 0, h: 0 });
    setLocalCameraError(null);
    setBlackFrameWarning(false);
    consecutiveZeroFramesRef.current = 0;

    if (!video || !webcamStream) {
      if (video) {
        video.srcObject = null;
      }
      setStreamAttached(false);
      setTrackLive(false);
      setTrackMuted(false);
      return;
    }

    const track = webcamStream.getVideoTracks()[0];
    if (!track || track.readyState !== 'live') {
      setStreamAttached(false);
      setTrackLive(false);
      setLocalCameraError('Webcam video track is not active.');
      return;
    }

    setTrackLive(true);
    setTrackMuted(track.muted);

    let cancelled = false;
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.srcObject = webcamStream;
    setStreamAttached(true);

    const syncVideoState = () => {
      if (cancelled) return;
      const w = video.videoWidth || 0;
      const h = video.videoHeight || 0;
      setVideoDims({ w, h });
      const playingNow =
        video.readyState >= 2 &&
        w > 0 &&
        h > 0 &&
        !video.paused &&
        !video.ended &&
        track.readyState === 'live' &&
        !track.muted;
      setVideoPlaying(playingNow);
    };

    const attemptPlay = async () => {
      try {
        await video.play();
        syncVideoState();
      } catch (err) {
        if (!cancelled) {
          const msg = (err as Error)?.message || 'Browser prevented webcam video playback.';
          setLocalCameraError(msg);
          setVideoPlaying(false);
        }
      }
    };

    const handleEnded = () => {
      if (cancelled) return;
      setTrackLive(false);
      setVideoPlaying(false);
      setLocalCameraError('Webcam stream was disconnected or stopped.');
      onCameraLostRef.current('Webcam stream was disconnected or stopped.', 'connection_failed');
      showCandidateWarning(
        'Camera Disconnected',
        'CRITICAL',
        'Your webcam feed disconnected during the assessment. Reconnect your camera immediately.',
        true
      );
      // Log real Camera Disconnected event (along with latest screen frame if live)
      const latestScreenB64 = captureScreenFrameBase64();
      fetch('/api/v1/proctor/log-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: studentId,
          session_id: sessionId,
          event_name: 'Camera Disconnected',
          severity: 'CRITICAL',
          description: 'Webcam video track ended unexpectedly during active assessment.',
          timestamp: new Date().toISOString(),
          window_focused: !document.hidden,
          screen_frame_base64: latestScreenB64,
        }),
      }).catch(() => {});
    };

    const handleMute = () => {
      if (cancelled) return;
      setTrackMuted(true);
      setVideoPlaying(false);
      setLocalCameraError('Webcam feed became muted or blocked by your system/browser.');
    };

    const handleUnmute = () => {
      if (cancelled) return;
      setTrackMuted(false);
      setLocalCameraError(null);
      attemptPlay();
    };

    const handlePause = () => {
      if (!cancelled && track.readyState === 'live' && !track.muted) {
        attemptPlay();
      }
      syncVideoState();
    };

    const handleVideoError = () => {
      if (!cancelled) {
        setVideoPlaying(false);
        setLocalCameraError('Video element failed to decode webcam frames.');
      }
    };

    video.addEventListener('loadedmetadata', syncVideoState);
    video.addEventListener('loadeddata', syncVideoState);
    video.addEventListener('canplay', syncVideoState);
    video.addEventListener('playing', syncVideoState);
    video.addEventListener('resize', syncVideoState);
    video.addEventListener('pause', handlePause);
    video.addEventListener('error', handleVideoError);

    track.addEventListener('ended', handleEnded);
    track.addEventListener('mute', handleMute);
    track.addEventListener('unmute', handleUnmute);

    attemptPlay();

    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', syncVideoState);
      video.removeEventListener('loadeddata', syncVideoState);
      video.removeEventListener('canplay', syncVideoState);
      video.removeEventListener('playing', syncVideoState);
      video.removeEventListener('resize', syncVideoState);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('error', handleVideoError);

      track.removeEventListener('ended', handleEnded);
      track.removeEventListener('mute', handleMute);
      track.removeEventListener('unmute', handleUnmute);

      video.srcObject = null;
    };
  }, [webcamStream, studentId, sessionId, captureScreenFrameBase64, showCandidateWarning]);

  // Attach real screen-share MediaStream to screen <video>
  useEffect(() => {
    const sVideo = screenVideoRef.current;
    setScreenVideoPlaying(false);
    setScreenDims({ w: 0, h: 0 });

    if (!sVideo || !screenStream) {
      if (sVideo) sVideo.srcObject = null;
      setScreenTrackLive(false);
      return;
    }

    const track = screenStream.getVideoTracks()[0];
    if (!track || track.readyState !== 'live') {
      setScreenTrackLive(false);
      return;
    }

    setScreenTrackLive(true);
    let cancelled = false;
    sVideo.muted = true;
    sVideo.playsInline = true;
    sVideo.autoplay = true;
    sVideo.srcObject = screenStream;

    const syncScreenState = () => {
      if (cancelled) return;
      const w = sVideo.videoWidth || 0;
      const h = sVideo.videoHeight || 0;
      setScreenDims({ w, h });
      const liveNow =
        sVideo.readyState >= 2 &&
        w > 0 &&
        h > 0 &&
        !sVideo.paused &&
        !sVideo.ended &&
        track.readyState === 'live' &&
        !track.muted;
      setScreenVideoPlaying(liveNow);
    };

    const attemptScreenPlay = async () => {
      try {
        await sVideo.play();
        syncScreenState();
      } catch {
        if (!cancelled) setScreenVideoPlaying(false);
      }
    };

    const onEnded = () => {
      if (!cancelled) {
        setScreenTrackLive(false);
        setScreenVideoPlaying(false);
      }
    };

    sVideo.addEventListener('loadedmetadata', syncScreenState);
    sVideo.addEventListener('loadeddata', syncScreenState);
    sVideo.addEventListener('playing', syncScreenState);
    sVideo.addEventListener('resize', syncScreenState);
    track.addEventListener('ended', onEnded);

    attemptScreenPlay();

    return () => {
      cancelled = true;
      sVideo.removeEventListener('loadedmetadata', syncScreenState);
      sVideo.removeEventListener('loadeddata', syncScreenState);
      sVideo.removeEventListener('playing', syncScreenState);
      sVideo.removeEventListener('resize', syncScreenState);
      track.removeEventListener('ended', onEnded);
      sVideo.srcObject = null;
    };
  }, [screenStream]);

  // Display critical red warning immediately if screen sharing stops or disconnects during active exam
  useEffect(() => {
    if (!isActive) return;
    if (screenShareStatus === 'stopped' || screenShareStatus === 'disconnected') {
      showCandidateWarning(
        'Screen Sharing Stopped',
        'CRITICAL',
        'Your screen sharing stopped. Click "Share Entire Screen" immediately to restore full-screen proctoring.',
        true
      );
    } else if (screenShareStatus === 'active' && activeWarning?.eventName === 'Screen Sharing Stopped') {
      setActiveWarning(null);
    }
  }, [isActive, screenShareStatus, activeWarning?.eventName, showCandidateWarning]);

  // Camera is ONLY truly live when track is active, unmuted, attached, playing, and producing non-zero dimensions
  const cameraLive = Boolean(
    webcamStream &&
      streamAttached &&
      trackLive &&
      !trackMuted &&
      videoPlaying &&
      videoDims.w > 0 &&
      videoDims.h > 0 &&
      !localCameraError &&
      !cameraErrorKind
  );

  const screenLive = Boolean(
    screenStream &&
      screenShareStatus === 'active' &&
      screenTrackLive &&
      screenVideoPlaying &&
      screenDims.w > 0 &&
      screenDims.h > 0
  );

  // Sample grid luminance to warn cleanly if hardware shutter / virtual driver sends solid 0x000000 black frames
  const checkIfSolidBlackFrame = (ctx: CanvasRenderingContext2D, w: number, h: number): boolean => {
    try {
      const cols = 6;
      const rows = 6;
      for (let gx = 1; gx <= cols; gx++) {
        for (let gy = 1; gy <= rows; gy++) {
          const px = Math.min(w - 1, Math.floor((gx / (cols + 1)) * w));
          const py = Math.min(h - 1, Math.floor((gy / (rows + 1)) * h));
          const data = ctx.getImageData(px, py, 1, 1).data;
          if (data[0] > 2 || data[1] > 2 || data[2] > 2) {
            return false;
          }
        }
      }
      return true;
    } catch {
      return false;
    }
  };

  const captureAndSend = useCallback(
    async (focused: boolean) => {
      if (!isActive || !webcamStream) return;
      const track = webcamStream.getVideoTracks()[0];
      if (!track || track.readyState !== 'live') {
        setTrackLive(false);
        setVideoPlaying(false);
        onCameraLost('Webcam video track is no longer live.', 'connection_failed');
        return;
      }

      if (track.muted) {
        setTrackMuted(true);
        setVideoPlaying(false);
        return;
      }

      const video = videoRef.current;
      if (
        !video ||
        video.readyState < 2 ||
        video.videoWidth === 0 ||
        video.videoHeight === 0 ||
        video.paused
      ) {
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      if (checkIfSolidBlackFrame(ctx, canvas.width, canvas.height)) {
        consecutiveZeroFramesRef.current += 1;
        if (consecutiveZeroFramesRef.current >= 2) {
          setBlackFrameWarning(true);
        }
      } else {
        consecutiveZeroFramesRef.current = 0;
        setBlackFrameWarning(false);
      }

      const base64Data = canvas.toDataURL('image/jpeg', 0.72);
      frameCounterRef.current += 1;

      try {
        const res = await fetch('/api/v1/proctor/process-frame', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            student_id: studentId,
            session_id: sessionId,
            frame_id: frameCounterRef.current,
            timestamp: new Date().toISOString(),
            frame_bgr_base64: base64Data,
            window_focused: focused,
          }),
          signal: abortRef.current?.signal,
        });

        const data = await res.json();
        if (res.ok && data.success) {
          setPipelineStatus('active');
          setPipelineError(null);
          setLastSyncTime(new Date().toLocaleTimeString([], { hour12: false }));

          if (Array.isArray(data.events)) {
            const topWarning = selectPrimaryWarning(data.events as ProctorEvent[]);
            if (topWarning) {
              const sevUpper = String(topWarning.severity || 'WARNING').toUpperCase();
              const isCrit =
                sevUpper.includes('CRITICAL') || CRITICAL_EVENT_NAMES.has(topWarning.event_name);
              showCandidateWarning(
                topWarning.event_name,
                isCrit ? 'CRITICAL' : 'WARNING',
                isCrit
                  ? 'Please maintain proper exam conditions, keep your face clearly visible on camera, and keep your entire screen shared.'
                  : 'Please stay focused on the assessment window and keep your eyes on the screen.',
                false
              );
            }
          }
        } else {
          setPipelineStatus('error');
          setPipelineError(data.error || 'Pipeline Disconnected: CV worker failed to process frame.');
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setPipelineStatus('error');
          setPipelineError('Pipeline Disconnected: lost connection to proctoring backend.');
        }
      }
    },
    [isActive, webcamStream, studentId, sessionId, onCameraLost, showCandidateWarning]
  );

  const captureAndSendScreenFrame = useCallback(
    async (eventReason: string, focused: boolean) => {
      if (!isActive || !screenLive) return;
      const screenBase64 = captureScreenFrameBase64();
      if (!screenBase64) return;

      screenFrameCounterRef.current += 1;
      try {
        const res = await fetch('/api/v1/proctor/process-screen-frame', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            student_id: studentId,
            session_id: sessionId,
            frame_id: screenFrameCounterRef.current,
            timestamp: new Date().toISOString(),
            screen_frame_base64: screenBase64,
            display_surface: screenSurface || 'monitor',
            window_focused: focused,
            event_reason: eventReason,
          }),
          signal: abortRef.current?.signal,
        });
        if (res.ok) {
          setLastScreenSyncTime(new Date().toLocaleTimeString([], { hour12: false }));
        }
      } catch {
        // Ignore transient or aborted network errors
      }
    },
    [isActive, screenLive, captureScreenFrameBase64, studentId, sessionId, screenSurface]
  );

  // Periodic webcam frame capture every 1.5s once cameraLive is confirmed
  useEffect(() => {
    if (!isActive || !webcamStream || !cameraLive) return;
    abortRef.current = new AbortController();

    const initialTimer = setTimeout(() => {
      captureAndSend(!document.hidden);
    }, 250);

    const interval = setInterval(() => {
      captureAndSend(!document.hidden);
    }, 1500);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
      abortRef.current?.abort();
      if (warningTimeoutRef.current) {
        clearTimeout(warningTimeoutRef.current);
        warningTimeoutRef.current = null;
      }
    };
  }, [isActive, webcamStream, cameraLive, captureAndSend]);

  // Periodic real shared-screen capture every 10s once screenLive is confirmed
  useEffect(() => {
    if (!isActive || !screenLive) return;

    const initialTimer = setTimeout(() => {
      captureAndSendScreenFrame('periodic_sample', !document.hidden);
    }, 1200);

    const interval = setInterval(() => {
      captureAndSendScreenFrame('periodic_sample', !document.hidden);
    }, 10000);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [isActive, screenLive, captureAndSendScreenFrame]);

  // Focus & visibility change detection — captures BOTH webcam and screen frames on blur/tab switch
  useEffect(() => {
    if (!isActive) return;

    const handleBlur = () => {
      setWindowFocused(false);
      const now = Date.now();
      if (now - lastBlurSentRef.current < 800) return;
      lastBlurSentRef.current = now;

      const reason = document.hidden ? 'tab_hidden' : 'focus_lost';
      const evtName = document.hidden ? 'Page Visibility Lost' : 'Window Focus Changed';
      showCandidateWarning(
        evtName,
        'WARNING',
        'You navigated away from the assessment window. Return immediately and keep only the exam active.',
        false
      );

      if (cameraLive) captureAndSend(false);
      if (screenLive) captureAndSendScreenFrame(reason, false);
      if (!cameraLive) {
        fetch('/api/v1/proctor/log-event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            student_id: studentId,
            session_id: sessionId,
            event_name: evtName,
            severity: 'WARNING',
            description: `Browser ${reason} triggered while camera was inactive.`,
            timestamp: new Date().toISOString(),
            window_focused: false,
            screen_frame_base64: screenLive ? captureScreenFrameBase64() : null,
          }),
        }).catch(() => {});
      }
    };

    const handleFocus = () => {
      setWindowFocused(true);
      if (cameraLive) captureAndSend(true);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        handleBlur();
      } else {
        handleFocus();
      }
    };

    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [
    isActive,
    cameraLive,
    screenLive,
    studentId,
    sessionId,
    captureAndSend,
    captureAndSendScreenFrame,
    captureScreenFrameBase64,
    showCandidateWarning,
  ]);

  // Truthful Camera Status Label
  const cameraStatusText = (() => {
    if (cameraErrorKind === 'permission_denied') return 'Camera Permission Denied';
    if (cameraErrorKind === 'no_camera') return 'No Camera Detected';
    if (cameraErrorKind === 'connection_failed' || localCameraError || trackMuted || (webcamStream && !trackLive)) {
      return 'Camera Connection Failed';
    }
    if (!webcamStream) return 'No Camera Detected';
    if (cameraLive) return blackFrameWarning ? 'Live (Dark / Blocked Lens)' : 'Live';
    return 'Connecting...';
  })();

  const screenStatusText = formatScreenStatusLabel(
    screenLive ? 'active' : screenShareStatus === 'active' ? 'permission_required' : screenShareStatus
  );

  // Truthful CV Pipeline Status Label
  const cvPipelineText =
    pipelineStatus === 'active'
      ? 'Running'
      : pipelineStatus === 'error'
      ? 'Pipeline Disconnected'
      : 'Starting';

  // Truthful Overall Live Proctoring Header Status
  const headerStatus = (() => {
    if (cameraErrorKind === 'permission_denied') {
      return { label: 'Camera Permission Denied', tone: 'error' as const };
    }
    if (cameraErrorKind === 'no_camera' || !webcamStream) {
      return { label: 'No Camera Detected', tone: 'error' as const };
    }
    if (localCameraError || trackMuted || !trackLive || cameraErrorKind === 'connection_failed') {
      return { label: 'Camera Connection Failed', tone: 'error' as const };
    }
    if (
      screenShareStatus === 'stopped' ||
      screenShareStatus === 'disconnected' ||
      screenShareStatus === 'permission_denied'
    ) {
      return { label: `Screen ${screenStatusText}`, tone: 'error' as const };
    }
    if (pipelineStatus === 'error') {
      return { label: 'Pipeline Disconnected', tone: 'error' as const };
    }
    if (cameraLive && screenLive && pipelineStatus === 'active') {
      return { label: 'Active', tone: 'active' as const };
    }
    return { label: 'Connecting', tone: 'connecting' as const };
  })();

  const displayedCameraError = cameraErrorMessage || localCameraError;

  return (
    <aside className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50/80">
        <div className="flex items-center gap-2 shrink-0">
          <Video className="w-4 h-4 text-indigo-700" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900">
            Live Proctoring
          </h2>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold truncate ${
            headerStatus.tone === 'active'
              ? 'text-emerald-700'
              : headerStatus.tone === 'error'
              ? 'text-rose-700'
              : 'text-amber-700'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              headerStatus.tone === 'active'
                ? 'bg-emerald-500 animate-pulse'
                : headerStatus.tone === 'error'
                ? 'bg-rose-500'
                : 'bg-amber-500 animate-pulse'
            }`}
          />
          {headerStatus.label}
        </span>
      </div>

      {/* Real Browser Feeds & Telemetry */}
      <div className="p-3.5 space-y-3">
        {/* 1. Live Webcam Feed */}
        <div className="relative aspect-[4/3] w-full rounded-lg overflow-hidden bg-slate-950 border border-slate-200">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover block"
            style={{ transform: 'scaleX(-1)' }}
          />
          {!cameraLive && (
            <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center p-4 text-center text-slate-200 gap-2">
              <AlertTriangle className="w-6 h-6 text-rose-400" />
              <p className="text-xs font-semibold">{cameraStatusText}</p>
              {displayedCameraError && (
                <p className="text-[11px] text-slate-400 leading-snug max-w-[230px]">
                  {displayedCameraError}
                </p>
              )}
              {onReconnectCamera && (
                <button
                  type="button"
                  onClick={onReconnectCamera}
                  className="mt-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Retry Webcam
                </button>
              )}
            </div>
          )}
          <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between text-[10px] font-mono text-white bg-slate-950/75 px-2 py-1 rounded">
            <span>
              {cameraLive
                ? `WEBCAM ${videoDims.w}x${videoDims.h}`
                : 'WEBCAM OFFLINE'}
            </span>
            <span className="tabular-nums">{lastSyncTime}</span>
          </div>
        </div>

        {/* 2. Live Shared Screen Preview */}
        <div className="relative aspect-video w-full rounded-lg overflow-hidden bg-slate-950 border border-slate-200">
          <video
            ref={screenVideoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-contain block"
          />
          {!screenLive && (
            <div className="absolute inset-0 bg-slate-950/92 flex flex-col items-center justify-center p-3 text-center text-slate-200 gap-1.5">
              <Monitor className="w-5 h-5 text-rose-400" />
              <p className="text-[11px] font-semibold">Screen Sharing: {screenStatusText}</p>
              {screenError && (
                <p className="text-[10px] text-slate-400 leading-snug max-w-[230px]">
                  {screenError}
                </p>
              )}
              {onReconnectScreenShare && (
                <button
                  type="button"
                  onClick={onReconnectScreenShare}
                  className="mt-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Share Entire Screen
                </button>
              )}
            </div>
          )}
          <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between text-[10px] font-mono text-white bg-slate-950/75 px-2 py-1 rounded">
            <span>
              {screenLive
                ? `SCREEN ${screenDims.w}x${screenDims.h}`
                : 'SCREEN OFFLINE'}
            </span>
            <span className="tabular-nums">{lastScreenSyncTime}</span>
          </div>
        </div>

        {blackFrameWarning && cameraLive && (
          <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] leading-snug">
            Camera is streaming black pixels. Check your webcam shutter, OS camera privacy settings, or selected camera source.
          </div>
        )}

        {/* Truthful Pipeline Telemetry Rows */}
        <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
          <div className="px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-slate-500">Camera Stream</span>
            <span
              className={`font-semibold text-right ${
                cameraLive
                  ? blackFrameWarning
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                  : headerStatus.tone === 'connecting'
                  ? 'text-amber-700'
                  : 'text-rose-700'
              }`}
            >
              {cameraStatusText}
            </span>
          </div>
          <div className="px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-slate-500">Screen Sharing</span>
            <span
              className={`font-semibold text-right ${
                screenLive
                  ? 'text-emerald-700'
                  : screenShareStatus === 'permission_required'
                  ? 'text-amber-700'
                  : 'text-rose-700'
              }`}
            >
              {screenStatusText}
            </span>
          </div>
          <div className="px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-slate-500">CV Pipeline</span>
            <span
              className={`font-semibold text-right ${
                pipelineStatus === 'active'
                  ? 'text-emerald-700'
                  : pipelineStatus === 'error'
                  ? 'text-rose-700'
                  : 'text-amber-700'
              }`}
            >
              {cvPipelineText}
            </span>
          </div>
          <div className="px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-slate-500">Window Focus</span>
            <span className={`font-semibold ${windowFocused ? 'text-slate-800' : 'text-amber-700'}`}>
              {windowFocused ? 'Focused' : 'Focus Lost'}
            </span>
          </div>
        </div>

        {pipelineError && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] leading-relaxed">
            <p className="font-semibold flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Proctoring Backend Error
            </p>
            <p className="mt-0.5 font-mono break-words">{pipelineError}</p>
          </div>
        )}

        {/* Dynamic Student Proctoring Warning Banner (Red for Critical, Yellow for Focus/Warning — No Detection Log) */}
        {activeWarning ? (
          <div
            role="alert"
            aria-live="assertive"
            className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
              activeWarning.severity === 'CRITICAL'
                ? 'bg-rose-50 border-rose-300 text-rose-950'
                : 'bg-amber-50 border-amber-300 text-amber-950'
            }`}
          >
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                activeWarning.severity === 'CRITICAL' ? 'text-rose-600' : 'text-amber-600'
              }`}
            />
            <div className="min-w-0 space-y-0.5">
              <p
                className={`font-bold leading-snug ${
                  activeWarning.severity === 'CRITICAL' ? 'text-rose-900' : 'text-amber-900'
                }`}
              >
                Proctoring Alert: {activeWarning.eventName}
              </p>
              <p
                className={`text-[11px] leading-snug ${
                  activeWarning.severity === 'CRITICAL' ? 'text-rose-800' : 'text-amber-800'
                }`}
              >
                {activeWarning.detail}
              </p>
            </div>
          </div>
        ) : (
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>
              {cameraLive && screenLive && pipelineStatus === 'active'
                ? 'Webcam & entire-screen monitoring active.'
                : 'Waiting for verified webcam, screen share, and CV frames.'}
            </span>
          </div>
        )}
      </div>

      <canvas ref={canvasRef} className="hidden" />
      <canvas ref={screenCanvasRef} className="hidden" />
    </aside>
  );
};
