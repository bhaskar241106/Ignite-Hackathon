import { useCallback, useEffect, useState } from 'react';
import type {
  AssessmentConfigRecord,
  AssessmentReviewRecord,
  AuthenticatedUserContext,
  MultimodalAssessmentRecord,
  TrinetraApiClient,
} from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@trinetra/shared-ui';

export function AiAssessmentView({
  apiClient,
  user,
}: {
  apiClient: TrinetraApiClient | null;
  user: AuthenticatedUserContext;
}) {
  const [config, setConfig] = useState<AssessmentConfigRecord | null>(null);
  const [assessments, setAssessments] = useState<MultimodalAssessmentRecord[]>([]);
  const [selected, setSelected] = useState<MultimodalAssessmentRecord | null>(null);
  const [reviews, setReviews] = useState<AssessmentReviewRecord[]>([]);
  const [decision, setDecision] = useState<'confirmed' | 'rejected' | 'needs_verification' | 'escalated'>(
    'confirmed',
  );
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canReview = ['state_admin', 'analyst', 'command_operator'].includes(user.primaryRole);

  const loadData = useCallback(async () => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);
    const [cfgRes, listRes] = await Promise.all([
      apiClient.getActiveAssessmentConfig(),
      apiClient.listMultimodalAssessments({ limit: 30 }),
    ]);
    if (cfgRes.ok) setConfig(cfgRes.data);
    if (listRes.ok) setAssessments(listRes.data);
    else setError(listRes.error.message);
    setLoading(false);
  }, [apiClient]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!apiClient || !selected) {
      setReviews([]);
      return;
    }
    void apiClient.listAssessmentReviews(selected.id).then((res) => {
      if (res.ok) setReviews(res.data);
    });
  }, [apiClient, selected]);

  const handleReviewSubmit = async () => {
    if (!apiClient || !selected) return;
    setFeedback(null);
    const res = await apiClient.submitAssessmentReview({
      assessmentResultId: selected.id,
      reviewerId: user.userId,
      decision,
      notes,
    });
    if (res.ok) {
      setFeedback('Human review recorded.');
      setNotes('');
      await loadData();
    } else {
      setFeedback(res.error.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900 p-3 text-xs">
        <div>
          <h2 className="font-semibold text-slate-100">
            Multimodal AI Assessment & Response Prioritisation
          </h2>
          <p className="text-[11px] text-slate-400">
            AI outputs are separated from officer-verified facts. Confidence is calculated independently from priority.
          </p>
        </div>
        {config && (
          <div className="rounded border border-slate-800 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300">
            <span className="font-semibold text-slate-200">{config.config_name}</span>:{' '}
            Human exposure {Math.round(config.human_exposure_weight * 100)}% •{' '}
            Infrastructure exposure {Math.round(config.infrastructure_impact_weight * 100)}% •{' '}
            Hazard severity {Math.round(config.hazard_severity_weight * 100)}% •{' '}
            Access difficulty {Math.round(config.access_difficulty_weight * 100)}%
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="rounded border border-slate-800 bg-slate-900 p-3 text-xs xl:col-span-2">
          <h3 className="mb-2 font-semibold tracking-wider text-slate-300 uppercase">
            Versioned Assessments ({assessments.length})
          </h3>
          {loading && <LoadingState message="Loading multimodal assessments..." />}
          {error && <ErrorState message={error} onRetry={() => void loadData()} />}
          {!loading && !error && assessments.length === 0 && (
            <EmptyState
              title="No multimodal assessments recorded"
              description="Run an evidence assessment from the Python assessment service to inspect priority breakdowns, confidence, and human review controls."
            />
          )}
          {!loading && !error && assessments.length > 0 && (
            <ul className="space-y-2">
              {assessments.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(a)}
                    className={`flex w-full items-center justify-between rounded border p-3 text-left ${
                      selected?.id === a.id
                        ? 'border-sky-500/50 bg-sky-950/30'
                        : 'border-slate-800 bg-slate-950/60 hover:bg-slate-800/40'
                    }`}
                  >
                    <div>
                      <p className="font-semibold text-slate-100">
                        {a.explanation?.assessment_headline ?? `${a.disaster_type ?? 'Disaster'} Assessment`}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Confidence: {a.confidence_category ?? 'N/A'} (
                        {a.confidence_score != null ? a.confidence_score : 'N/A'}) • Completeness:{' '}
                        {a.data_completeness != null ? `${Math.round(a.data_completeness * 100)}%` : 'N/A'}
                      </p>
                    </div>
                    <StatusBadge status={a.review_status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <aside className="rounded border border-slate-800 bg-slate-900 p-3 text-xs">
          <h3 className="font-semibold tracking-wider text-slate-300 uppercase">
            Assessment & Human Oversight
          </h3>
          {!selected ? (
            <div className="mt-2">
              <EmptyState
                title="No assessment selected"
                description="Select an assessment to inspect its priority breakdown, supporting/contradictory evidence, and human verification controls."
              />
            </div>
          ) : (
            <div className="mt-2 space-y-3">
              {selected.response_priorities && (() => {
                const rp = selected.response_priorities;
                const wHuman = config?.human_exposure_weight ?? 0.3;
                const wInfra = config?.infrastructure_impact_weight ?? 0.25;
                const wHazard = config?.hazard_severity_weight ?? 0.25;
                const wAccess = config?.access_difficulty_weight ?? 0.2;
                const h100 = Math.round(rp.human_exposure_norm * 10000) / 100;
                const i100 = Math.round(rp.infrastructure_impact_norm * 10000) / 100;
                const z100 = Math.round(rp.hazard_severity_norm * 10000) / 100;
                const a100 = Math.round(rp.access_difficulty_norm * 10000) / 100;
                const total100 = Math.round(rp.composite_priority_score * 10000) / 100;
                const rows = [
                  { label: 'Human exposure', weight: wHuman, score: h100 },
                  { label: 'Infrastructure exposure', weight: wInfra, score: i100 },
                  { label: 'Hazard severity', weight: wHazard, score: z100 },
                  { label: 'Access difficulty', weight: wAccess, score: a100 },
                ];
                return (
                  <div className="space-y-1.5 rounded border border-slate-800 bg-slate-950 p-2.5 text-[11px]">
                    <p className="font-semibold text-slate-200">
                      Priority Score: {total100}/100 ({rp.composite_priority_score})
                    </p>
                    <ul className="space-y-1 text-slate-400">
                      {rows.map((row) => (
                        <li key={row.label} className="flex justify-between">
                          <span>
                            {row.label} ({Math.round(row.weight * 100)}%)
                          </span>
                          <span>
                            {row.score}/100 → +{Math.round(row.score * row.weight * 100) / 100}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {selected.scoring_methodology && (
                      <p className="text-[10px] text-slate-500">{selected.scoring_methodology}</p>
                    )}
                  </div>
                );
              })()}

              {selected.explanation?.uncertainty && selected.explanation.uncertainty.length > 0 && (
                <div className="rounded border border-amber-500/40 bg-amber-950/30 p-2 text-[11px] text-amber-200">
                  <p className="font-semibold">Uncertainty Factors:</p>
                  {selected.explanation.uncertainty.map((u, idx) => (
                    <p key={idx}>• {u}</p>
                  ))}
                </div>
              )}

              {canReview && (
                <div className="space-y-2 border-t border-slate-800 pt-2">
                  <h4 className="font-semibold text-slate-300">Human Verification & Escalation</h4>
                  <select
                    aria-label="Review decision"
                    value={decision}
                    onChange={(e) =>
                      setDecision(
                        e.target.value as 'confirmed' | 'rejected' | 'needs_verification' | 'escalated',
                      )
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
                  >
                    <option value="confirmed">Confirm Observation</option>
                    <option value="needs_verification">Request Field Verification</option>
                    <option value="escalated">Escalate Incident</option>
                    <option value="rejected">Reject AI Assessment</option>
                  </select>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Human review rationale..."
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => void handleReviewSubmit()}
                    className="w-full rounded bg-sky-600 px-3 py-1.5 font-semibold text-white hover:bg-sky-500"
                  >
                    Submit Human Review
                  </button>
                  {feedback && <p className="text-[11px] text-slate-300">{feedback}</p>}
                </div>
              )}

              <div className="border-t border-slate-800 pt-2">
                <h4 className="font-semibold text-slate-300">Review History ({reviews.length})</h4>
                {reviews.map((r) => (
                  <div key={r.id} className="mt-1 rounded border border-slate-800 bg-slate-950 p-2 text-[11px]">
                    <StatusBadge status={r.decision} />
                    <p className="mt-1 text-slate-300">{r.notes}</p>
                    <p className="text-[10px] text-slate-500">
                      {r.profiles?.full_name ?? 'Reviewer'} • {new Date(r.created_at).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
