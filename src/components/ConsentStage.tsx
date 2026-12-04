import React, { useEffect, useState } from 'react';
import { ShieldCheck, UserCheck, AlertCircle, RefreshCw, ExternalLink } from 'lucide-react';
import { CandidateProfile, ConsentPayload } from '../types/assessment';

interface ConsentStageProps {
  candidate: CandidateProfile;
  onUpdateCandidate: (updated: CandidateProfile) => void;
  onConsentCompleted: (payload: ConsentPayload) => Promise<void>;
}

export const ConsentStage: React.FC<ConsentStageProps> = ({
  candidate,
  onUpdateCandidate,
  onConsentCompleted,
}) => {
  const [nameInput, setNameInput] = useState(candidate.intern_name);
  const [idInput, setIdInput] = useState(candidate.intern_id);
  const [appliedProfile, setAppliedProfile] = useState(candidate);
  const [submitting, setSubmitting] = useState(false);
  const [cancelledNotice, setCancelledNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isEmbeddedHost, setIsEmbeddedHost] = useState(false);

  useEffect(() => {
    try {
      setIsEmbeddedHost(window.self !== window.top);
    } catch {
      setIsEmbeddedHost(true);
    }
  }, []);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'PROCTORED_CONSENT_ACCEPTED' && data.payload) {
        setSubmitting(true);
        setErrorMsg(null);
        try {
          await onConsentCompleted(data.payload as ConsentPayload);
        } catch (err) {
          setErrorMsg((err as Error).message || 'Failed to record consent acceptance.');
          setSubmitting(false);
        }
      } else if (data.type === 'PROCTORED_CONSENT_CANCELLED') {
        setCancelledNotice(true);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onConsentCompleted]);

  const handleApplyCandidate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = nameInput.trim() || 'Aarav Sharma';
    const trimmedId = idInput.trim() || 'PBL-2026-01';
    const next: CandidateProfile = {
      ...candidate,
      intern_name: trimmedName,
      intern_id: trimmedId,
    };
    setAppliedProfile(next);
    onUpdateCandidate(next);
  };

  const currentTopUrl = typeof window !== 'undefined' ? window.location.href : '/';

  const iframeSrc = `/pre-assessment-consent.html?${new URLSearchParams({
    intern_name: appliedProfile.intern_name,
    intern_id: appliedProfile.intern_id,
    assessment_type: appliedProfile.assessment_type,
    session_id: appliedProfile.session_id,
    app_url: currentTopUrl,
  }).toString()}`;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Slim Candidate Session Context Bar */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-indigo-700 text-white flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900 leading-tight">
                Step 1 of 3 &middot; Pre-Assessment Consent &amp; Readiness Check
              </p>
              <p className="text-[11px] text-slate-500">
                Session <span className="font-mono text-slate-700">{appliedProfile.session_id}</span>
              </p>
            </div>
          </div>

          <form onSubmit={handleApplyCandidate} className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                aria-label="Candidate Name"
                placeholder="Candidate Name"
                className="px-2.5 py-1 rounded-md border border-slate-300 bg-slate-50 text-slate-800 text-xs font-medium w-36 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <input
              type="text"
              value={idInput}
              onChange={(e) => setIdInput(e.target.value)}
              aria-label="Candidate Roll or ID"
              placeholder="Roll / ID"
              className="px-2.5 py-1 rounded-md border border-slate-300 bg-slate-50 text-slate-800 font-mono text-xs w-28 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-900 text-white font-semibold text-xs transition inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              Update
            </button>
          </form>
        </div>
      </div>

      {isEmbeddedHost && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
            <p>
              <strong>Embedded Preview Detected:</strong> If your browser blocks native screen sharing inside this embedded frame, open the assessment in a dedicated browser tab.
            </p>
            <a
              href={currentTopUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1 rounded-md bg-amber-800 hover:bg-amber-900 text-white font-semibold text-[11px] inline-flex items-center gap-1.5 transition shrink-0"
            >
              <ExternalLink className="w-3 h-3" />
              Open in New Browser Tab
            </a>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="max-w-4xl w-full mx-auto mt-4 px-4">
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        </div>
      )}

      {cancelledNotice && (
        <div className="max-w-4xl w-full mx-auto mt-4 px-4">
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-bold">Assessment Setup Cancelled</p>
              <p className="text-amber-800 mt-0.5">
                Consent acceptance, webcam verification, and full-screen sharing verification are mandatory before the exam can begin.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCancelledNotice(false)}
              className="px-3 py-1.5 rounded-lg bg-amber-800 text-white font-semibold text-xs hover:bg-amber-900 transition cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Embedded Original pre-assessment consent.html */}
      <div className="flex-1 w-full relative">
        {submitting && (
          <div className="absolute inset-0 z-20 bg-white/80 backdrop-blur-xs flex items-center justify-center">
            <div className="bg-white border border-slate-200 rounded-xl px-6 py-5 shadow-sm text-center space-y-2">
              <div className="w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-sm font-semibold text-slate-900">Recording Consent &amp; Launching Proctoring...</p>
              <p className="text-xs text-slate-500">Initializing webcam feed, screen sharing, and CV detection pipeline</p>
            </div>
          </div>
        )}
        <iframe
          key={`${appliedProfile.intern_name}|${appliedProfile.intern_id}|${appliedProfile.session_id}`}
          src={iframeSrc}
          title="Pre-Assessment Consent"
          allow="camera; microphone; display-capture"
          className="w-full h-[calc(100vh-53px)] border-0 block bg-slate-50"
        />
      </div>
    </div>
  );
};
