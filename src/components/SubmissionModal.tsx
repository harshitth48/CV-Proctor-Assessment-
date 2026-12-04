import React from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, Loader2 } from 'lucide-react';

interface SubmissionModalProps {
  isOpen: boolean;
  totalQuestions: number;
  answeredCount: number;
  markedCount: number;
  isSubmitting: boolean;
  submitError?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export const SubmissionModal: React.FC<SubmissionModalProps> = ({
  isOpen,
  totalQuestions,
  answeredCount,
  markedCount,
  isSubmitting,
  submitError = null,
  onCancel,
  onConfirm,
}) => {
  if (!isOpen) return null;

  const unansweredCount = Math.max(0, totalQuestions - answeredCount);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="submit-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 id="submit-modal-title" className="text-base font-bold text-slate-900">
            Confirm Assessment Submission
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Review your response summary before finalizing your test.
          </p>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
              <div className="flex items-center justify-center gap-1 text-emerald-700 text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Answered
              </div>
              <p className="text-xl font-bold text-emerald-900 mt-1 tabular-nums">{answeredCount}</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex items-center justify-center gap-1 text-slate-600 text-xs font-semibold">
                <HelpCircle className="w-3.5 h-3.5" />
                Unanswered
              </div>
              <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{unansweredCount}</p>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
              <div className="text-amber-800 text-xs font-semibold">Marked</div>
              <p className="text-xl font-bold text-amber-900 mt-1 tabular-nums">{markedCount}</p>
            </div>
          </div>

          {unansweredCount > 0 && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                You still have <strong>{unansweredCount}</strong> unanswered question
                {unansweredCount > 1 ? 's' : ''}. You can cancel to complete them before submitting.
              </span>
            </div>
          )}

          <p className="text-xs text-slate-600 leading-relaxed">
            Once confirmed, your answers will be locked, webcam proctoring will terminate cleanly, and your session will be queued for proctor review.
          </p>

          {submitError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>
                <strong>Submission Error:</strong> {submitError}
              </span>
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirm}
            className="px-5 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Submitting...
              </>
            ) : (
              'Confirm Submission'
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
