import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Award, BarChart3, RotateCcw, ExternalLink, Terminal } from 'lucide-react';
import { SubmissionSummary } from '../types/assessment';

interface CompletionScreenProps {
  summary: SubmissionSummary;
  onStartNewDemo: () => void;
}

interface DashboardStatus {
  running: boolean;
  port: number;
  url: string;
  command: string;
}

export const CompletionScreen: React.FC<CompletionScreenProps> = ({
  summary,
  onStartNewDemo,
}) => {
  const [dashboardStatus, setDashboardStatus] = useState<DashboardStatus | null>(null);

  useEffect(() => {
    fetch('/api/proctor-dashboard/status')
      .then((r) => r.json())
      .then((d) => setDashboardStatus(d))
      .catch(() => setDashboardStatus(null));
  }, []);

  const percentage =
    summary.total_marks > 0 ? Math.round((summary.score / summary.total_marks) * 100) : 0;

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 flex items-center justify-center">
      <div className="max-w-2xl w-full space-y-5">
        {/* Main Confirmation Card */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-6 py-6 border-b border-slate-200 bg-slate-900 text-white flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                {summary.submission_reason === 'timer_expired'
                  ? 'Time Expired · Auto-Submitted'
                  : 'Submission Recorded'}
              </p>
              <h1 className="text-xl font-bold mt-0.5">Assessment Completed Successfully</h1>
              <p className="text-xs text-slate-300 mt-0.5">{summary.assessment_title}</p>
            </div>
          </div>

          <div className="p-6 space-y-6">
            {/* Score & Summary Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-800">
                  <Award className="w-4 h-4" />
                  Assessment Score
                </div>
                <p className="text-2xl font-bold text-indigo-950 mt-1.5 tabular-nums">
                  {summary.score} <span className="text-sm font-medium text-indigo-700">/ {summary.total_marks}</span>
                </p>
                <p className="text-xs text-indigo-700 mt-0.5 tabular-nums">{percentage}% score</p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Questions Answered
                </div>
                <p className="text-2xl font-bold text-slate-900 mt-1.5 tabular-nums">
                  {summary.answered_count}{' '}
                  <span className="text-sm font-medium text-slate-500">/ {summary.total_questions}</span>
                </p>
                <p className="text-xs text-slate-500 mt-0.5">Responses saved</p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <Clock className="w-4 h-4 text-slate-500" />
                  Proctoring Session
                </div>
                <p className="text-sm font-bold text-slate-900 mt-2">Closed Cleanly</p>
                <p className="text-xs text-slate-500 mt-1">Camera released</p>
              </div>
            </div>

            {/* Candidate Metadata */}
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
              <div className="px-4 py-2.5 flex justify-between gap-4">
                <span className="text-slate-500">Candidate Name</span>
                <span className="font-semibold text-slate-900">{summary.intern_name}</span>
              </div>
              <div className="px-4 py-2.5 flex justify-between gap-4">
                <span className="text-slate-500">Candidate ID</span>
                <span className="font-mono font-semibold text-slate-900">{summary.intern_id}</span>
              </div>
              <div className="px-4 py-2.5 flex justify-between gap-4">
                <span className="text-slate-500">Session Reference</span>
                <span className="font-mono text-slate-700">{summary.session_id}</span>
              </div>
              <div className="px-4 py-2.5 flex justify-between gap-4">
                <span className="text-slate-500">Consent Recorded</span>
                <span className="text-slate-700 tabular-nums">
                  {new Date(summary.consent_accepted_at).toLocaleString()}
                </span>
              </div>
              <div className="px-4 py-2.5 flex justify-between gap-4">
                <span className="text-slate-500">Submitted At</span>
                <span className="text-slate-700 tabular-nums">
                  {new Date(summary.submitted_at).toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Proctor Dashboard Linkage Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Proctoring Insights &amp; Review Dashboard
                </h2>
                <p className="text-xs text-slate-500">
                  Submitted exam scores, consent record, and CV evidence are linked to session{' '}
                  <span className="font-mono text-slate-700">{summary.session_id}</span>.
                </p>
              </div>
            </div>

            {dashboardStatus?.running ? (
              <a
                href={dashboardStatus.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                Open Proctor Dashboard
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ) : (
              <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                Start proctor-dashboard.py to view
              </span>
            )}
          </div>

          {!dashboardStatus?.running && (
            <div className="p-3 rounded-lg bg-slate-900 text-slate-200 text-xs font-mono flex items-center gap-2">
              <Terminal className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>python3 proctor-dashboard.py</span>
              <span className="text-slate-400 ml-auto">http://localhost:8001</span>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={onStartNewDemo}
              className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Start New Assessment Demo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
