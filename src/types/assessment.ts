export type AssessmentStage =
  | 'intake'
  | 'consent'
  | 'initializing_proctor'
  | 'exam'
  | 'submitted';

export type CameraErrorKind =
  | 'permission_denied'
  | 'no_camera'
  | 'connection_failed'
  | null;

export type ScreenShareStatus =
  | 'not_started'
  | 'permission_required'
  | 'active'
  | 'disconnected'
  | 'stopped'
  | 'permission_denied';

export interface CandidateProfile {
  intern_name: string;
  intern_id: string;
  assessment_type: string;
  session_id: string;
}

export interface ConsentPayload {
  intern_name: string;
  intern_id: string;
  assessment_type: string;
  session_id: string;
  consent_version: string;
  accepted_at: string;
  device_verification: {
    browser_supported: boolean;
    webcam_verified: boolean;
    screen_sharing_verified: boolean;
    screen_surface_detected: string;
    screen_user_confirmed_fullscreen: boolean;
  };
  monitoring_consent_acknowledged: boolean;
  rules_and_privacy_acknowledged: boolean;
  mode: string;
}

export interface StudentQuestion {
  id: number;
  topic: string;
  marks: number;
  prompt: string;
  options: string[];
}

export interface ProctorHealthStatus {
  status: string;
  worker_running: boolean;
  models_ready: boolean;
  worker_error: string | null;
  python_bin: string;
  pending_requests: number;
  queued_frames: number;
}

export interface ProctorEvent {
  event_name: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO' | string;
  timestamp: string;
  duration_sec?: number;
  evidence_ref?: boolean;
  description?: string;
  source?: 'webcam' | 'screen' | 'browser' | string;
}

export interface SubmissionSummary {
  session_id: string;
  intern_name: string;
  intern_id: string;
  assessment_title: string;
  score: number;
  total_marks: number;
  answered_count: number;
  total_questions: number;
  consent_accepted_at: string;
  submitted_at: string;
  submission_reason: 'manual' | 'timer_expired';
}
