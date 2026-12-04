import React from 'react';
import {
  Camera,
  Cpu,
  Monitor,
  AlertTriangle,
  RefreshCw,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import {
  CameraErrorKind,
  ProctorHealthStatus,
  ScreenShareStatus,
} from '../types/assessment';

interface ProctorStartupGateProps {
  cameraState: 'requesting' | 'ready' | 'error';
  cameraError: string | null;
  cameraErrorKind?: CameraErrorKind;
  screenShareStatus: ScreenShareStatus;
  screenError: string | null;
  screenSurface: string | null;
  screenDims: { w: number; h: number };
  pipelineState: 'checking' | 'ready' | 'error';
  pipelineError: string | null;
  proctorHealth: ProctorHealthStatus | null;
  onRequestScreenShare: () => void;
  onRetryStartup: () => void;
  onBackToConsent: () => void;
}

function formatCameraStatus(
  cameraState: 'requesting' | 'ready' | 'error',
  cameraErrorKind?: CameraErrorKind
): string {
  if (cameraState === 'ready') return 'Active';
  if (cameraState === 'requesting') return 'Requesting Access...';
  if (cameraErrorKind === 'permission_denied') return 'Camera Permission Denied';
  if (cameraErrorKind === 'no_camera') return 'No Camera Detected';
  return 'Camera Connection Failed';
}

function formatScreenStatus(status: ScreenShareStatus): string {
  switch (status) {
    case 'active':
      return 'Screen Sharing: Active';
    case 'permission_required':
      return 'Screen Sharing: Permission Required';
    case 'disconnected':
    case 'stopped':
      return 'Screen Sharing: Disconnected';
    case 'permission_denied':
      return 'Screen Sharing: Permission Denied';
    default:
      return 'Screen Sharing: Not Started';
  }
}

export const ProctorStartupGate: React.FC<ProctorStartupGateProps> = ({
  cameraState,
  cameraError,
  cameraErrorKind = null,
  screenShareStatus,
  screenError,
  screenSurface,
  screenDims,
  pipelineState,
  pipelineError,
  proctorHealth,
  onRequestScreenShare,
  onRetryStartup,
  onBackToConsent,
}) => {
  const hasFailure =
    cameraState === 'error' ||
    pipelineState === 'error' ||
    screenShareStatus === 'permission_denied' ||
    screenShareStatus === 'disconnected' ||
    screenShareStatus === 'stopped';
  const cameraStatusLabel = formatCameraStatus(cameraState, cameraErrorKind);
  const screenStatusLabel = formatScreenStatus(screenShareStatus);
  const isEmbeddedHost = (() => {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  })();

  const currentTopUrl = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-xl w-full bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 bg-slate-900 text-white">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
            Step 2 of 3 &middot; Proctoring Device &amp; Screen Verification
          </p>
          <h1 className="text-lg font-bold mt-1">
            Initializing Webcam, Full-Screen Sharing &amp; CV Pipeline
          </h1>
          <p className="text-xs text-slate-300 mt-1">
            Both your live webcam feed and genuine entire-screen sharing via <span className="font-mono">getDisplayMedia()</span> must be active before the assessment unlocks.
          </p>
        </div>

        <div className="p-6 space-y-4">
          {/* Check 1: Webcam */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start gap-3">
            <div className="mt-0.5 shrink-0">
              {cameraState === 'ready' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              ) : cameraState === 'error' ? (
                <AlertTriangle className="w-5 h-5 text-rose-600" />
              ) : (
                <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-slate-500" />
                  Live Webcam Stream (Webcam Mode)
                </p>
                <span
                  className={`text-xs font-semibold ${
                    cameraState === 'ready'
                      ? 'text-emerald-700'
                      : cameraState === 'error'
                      ? 'text-rose-700'
                      : 'text-indigo-700'
                  }`}
                >
                  {cameraStatusLabel}
                </span>
              </div>
              {cameraError && (
                <p className="mt-1.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5 leading-relaxed">
                  {cameraError}
                </p>
              )}
            </div>
          </div>

          {/* Check 2: Python CV Pipeline */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start gap-3">
            <div className="mt-0.5 shrink-0">
              {pipelineState === 'ready' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              ) : pipelineState === 'error' ? (
                <AlertTriangle className="w-5 h-5 text-rose-600" />
              ) : (
                <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-slate-500" />
                  Computer Vision Detection Engine
                </p>
                <span
                  className={`text-xs font-semibold ${
                    pipelineState === 'ready'
                      ? 'text-emerald-700'
                      : pipelineState === 'error'
                      ? 'text-rose-700'
                      : 'text-indigo-700'
                  }`}
                >
                  {pipelineState === 'ready'
                    ? 'Models Loaded'
                    : pipelineState === 'error'
                    ? 'Pipeline Disconnected'
                    : 'Starting Worker...'}
                </span>
              </div>
              {proctorHealth && (
                <p className="text-[11px] text-slate-500 font-mono mt-1">
                  python: {proctorHealth.python_bin} &middot; worker: {proctorHealth.worker_running ? 'running' : 'stopped'} &middot; models: {proctorHealth.models_ready ? 'ready' : 'not ready'}
                </p>
              )}
              {pipelineError && (
                <div className="mt-2 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg p-3 space-y-1.5 leading-relaxed">
                  <p className="font-semibold">Detection Pipeline Error:</p>
                  <p className="font-mono text-[11px] break-words">{pipelineError}</p>
                </div>
              )}
            </div>
          </div>

          {/* Check 3: Real Full-Screen Sharing (User Gesture Required) */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start gap-3">
            <div className="mt-0.5 shrink-0">
              {screenShareStatus === 'active' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              ) : screenShareStatus === 'permission_denied' ||
                screenShareStatus === 'disconnected' ||
                screenShareStatus === 'stopped' ? (
                <AlertTriangle className="w-5 h-5 text-rose-600" />
              ) : screenShareStatus === 'permission_required' ? (
                <Loader2 className="w-5 h-5 text-amber-600 animate-spin" />
              ) : (
                <Monitor className="w-5 h-5 text-indigo-600" />
              )}
            </div>
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <Monitor className="w-4 h-4 text-slate-500" />
                  Entire Screen Sharing (Required)
                </p>
                <span
                  className={`text-xs font-semibold ${
                    screenShareStatus === 'active'
                      ? 'text-emerald-700'
                      : screenShareStatus === 'permission_denied' ||
                        screenShareStatus === 'disconnected' ||
                        screenShareStatus === 'stopped'
                      ? 'text-rose-700'
                      : 'text-amber-700'
                  }`}
                >
                  {screenStatusLabel}
                </span>
              </div>

              {screenShareStatus === 'active' ? (
                <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 font-medium">
                  Active display verified ({screenSurface || 'monitor'} &middot; {screenDims.w}x{screenDims.h}). Keep screen sharing enabled until you submit your test.
                </p>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Click <strong>Share Entire Screen</strong> below, choose <strong>Entire Screen</strong> in your browser prompt, and click <strong>Share</strong>. Screen sharing remains live throughout your exam.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onRequestScreenShare}
                      disabled={screenShareStatus === 'permission_required'}
                      className="px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 shadow-xs"
                    >
                      <Monitor className="w-3.5 h-3.5" />
                      {screenShareStatus === 'permission_required'
                        ? 'Waiting for Screen Selection...'
                        : 'Share Entire Screen'}
                    </button>

                    {isEmbeddedHost && screenShareStatus === 'permission_denied' && (
                      <a
                        href={currentTopUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3.5 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open in New Browser Tab
                      </a>
                    )}
                  </div>
                </div>
              )}

              {screenError && (
                <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg p-2.5 leading-relaxed">
                  {screenError}
                </p>
              )}
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onBackToConsent}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to Consent
            </button>
            {hasFailure && (
              <button
                type="button"
                onClick={onRetryStartup}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Webcam &amp; CV Pipeline
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
