import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Cpu,
  FileSearch,
  Filter,
  Layers,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AssessmentConfigRecord,
  AssessmentReviewRecord,
  AuthenticatedUserContext,
  IncidentMediaRecord,
  MultimodalAssessmentRecord,
  TrinetraApiClient,
} from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@trinetra/shared-ui';
import { FusionPanel } from './fusion/FusionPanel';
import type { useFusionAssessment } from './fusion/useFusionAssessment';

type DetailTab = 'overview' | 'evidence' | 'human_review';
type AssessmentWorkspaceMode = 'ledger' | 'fusion';

function derivePriorityBadge(a: MultimodalAssessmentRecord): { label: string; cls: string } {
  const sev = (a.hazard_severity ?? '').toLowerCase();
  const score = a.response_priorities?.composite_priority_score ?? 0;
  if (sev === 'critical' || score >= 0.75) {
    return { label: 'P1 · Critical', cls: 'bg-[#FDECEC] text-[#DC4545] border-[#F9C6C6]' };
  }
  if (sev === 'high' || score >= 0.55) {
    return { label: 'P2 · High', cls: 'bg-[#FEF6E8] text-[#B45309] border-[#FDE2B8]' };
  }
  if (sev === 'moderate' || sev === 'medium' || score >= 0.35) {
    return { label: 'P3 · Moderate', cls: 'bg-[#FEFCE8] text-[#A16207] border-[#FEF08A]' };
  }
  return { label: 'P4 · Low', cls: 'bg-[#EAF7F1] text-[#159B68] border-[#BCE8D4]' };
}

export function AiAssessmentView({
  apiClient,
  user,
  fusionState,
}: {
  apiClient: TrinetraApiClient | null;
  user: AuthenticatedUserContext;
  fusionState?: ReturnType<typeof useFusionAssessment>;
}) {
  const [workspaceMode, setWorkspaceMode] = useState<AssessmentWorkspaceMode>('ledger');
  const [config, setConfig] = useState<AssessmentConfigRecord | null>(null);
  const [assessments, setAssessments] = useState<MultimodalAssessmentRecord[]>([]);
  const [selected, setSelected] = useState<MultimodalAssessmentRecord | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [reviews, setReviews] = useState<AssessmentReviewRecord[]>([]);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);
  const [incidentMedia, setIncidentMedia] = useState<IncidentMediaRecord[]>([]);

  const [decision, setDecision] = useState<
    'confirmed' | 'rejected' | 'needs_verification' | 'escalated'
  >('confirmed');
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & pagination
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [hazardFilter, setHazardFilter] = useState('');
  const [reviewFilter, setReviewFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const canReview = ['state_admin', 'analyst', 'command_operator'].includes(user.primaryRole);

  const loadData = useCallback(async () => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);
    const [cfgRes, listRes] = await Promise.all([
      apiClient.getActiveAssessmentConfig(),
      apiClient.listMultimodalAssessments({ limit: 50 }),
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
    setMediaPreviewUrl(null);
    setIncidentMedia([]);
    if (!apiClient || !selected) {
      setReviews([]);
      return;
    }
    void apiClient.listAssessmentReviews(selected.id).then((res) => {
      if (res.ok) setReviews(res.data);
    });

    if (selected.incident_id && typeof apiClient.listIncidentMedia === 'function') {
      void apiClient.listIncidentMedia(selected.incident_id).then((res) => {
        if (!res.ok) return;
        const list = res.data as IncidentMediaRecord[];
        setIncidentMedia(list);
        const photo = list.find((m) => m.media_type === 'photo');
        if (photo && typeof apiClient.getSignedMediaUrl === 'function') {
          void apiClient
            .getSignedMediaUrl(photo.storage_bucket, photo.storage_path, 300)
            .then((urlRes) => {
              if (urlRes.ok) setMediaPreviewUrl(urlRes.data.signedUrl);
            });
        }
      });
    }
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

  const hazardCategories = useMemo(
    () =>
      Array.from(
        new Set(assessments.map((a) => a.disaster_type).filter((v): v is string => Boolean(v))),
      ).sort(),
    [assessments],
  );

  const filteredAssessments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const startMs = dateFrom ? Date.parse(`${dateFrom}T00:00:00Z`) : null;
    const endMs = dateTo ? Date.parse(`${dateTo}T23:59:59Z`) : null;

    return assessments.filter((a) => {
      const ts = Date.parse(a.assessed_at);
      if (startMs !== null && ts < startMs) return false;
      if (endMs !== null && ts > endMs) return false;
      if (hazardFilter && a.disaster_type !== hazardFilter) return false;
      if (reviewFilter && a.review_status !== reviewFilter) return false;
      if (q) {
        const hay = [
          a.id,
          a.incident_id ?? '',
          a.disaster_type ?? '',
          a.explanation?.assessment_headline ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assessments, dateFrom, dateTo, hazardFilter, reviewFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredAssessments.length / pageSize));
  const pagedAssessments = filteredAssessments.slice((page - 1) * pageSize, page * pageSize);

  // 4 KPI counts derived strictly from actual filtered assessments
  const highPriorityCount = useMemo(
    () =>
      filteredAssessments.filter(
        (a) =>
          a.hazard_severity === 'critical' ||
          a.hazard_severity === 'high' ||
          (a.response_priorities?.composite_priority_score ?? 0) >= 0.7,
      ).length,
    [filteredAssessments],
  );
  const awaitingReviewCount = useMemo(
    () =>
      filteredAssessments.filter(
        (a) => a.review_status === 'pending_review' || a.review_status === 'needs_verification',
      ).length,
    [filteredAssessments],
  );
  const humanReviewedCount = useMemo(
    () =>
      filteredAssessments.filter(
        (a) =>
          a.review_status === 'confirmed' ||
          a.review_status === 'rejected' ||
          a.review_status === 'escalated',
      ).length,
    [filteredAssessments],
  );

  return (
    <div className="space-y-4">
      {/* Model Information Banner */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EBF3FE] text-[#1769E0]">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-[16px] font-semibold text-[#17243A]">
              Multimodal AI Assessment & Response Prioritisation
            </h2>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              AI outputs are separated from officer-verified facts. Confidence is calculated independently from priority.
            </p>
          </div>
        </div>

        {config && (
          <div className="rounded-xl border border-[#BFDBFE] bg-[#F5F8FC] px-3 py-2 text-[11px] text-[#17243A]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-[#EBF3FE] px-2 py-0.5 font-mono font-semibold text-[#1769E0]">
                {config.config_name}
              </span>
              <span>
                Human exposure {Math.round(config.human_exposure_weight * 100)}% • Infrastructure
                exposure {Math.round(config.infrastructure_impact_weight * 100)}% • Hazard severity{' '}
                {Math.round(config.hazard_severity_weight * 100)}% • Access difficulty{' '}
                {Math.round(config.access_difficulty_weight * 100)}%
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Shared Module Switcher: Officer Supabase Ledger vs Live Multimodal Fusion Space */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-black/15 bg-[#FAF5EB] p-1.5 text-xs">
        <button
          type="button"
          onClick={() => setWorkspaceMode('ledger')}
          className={`rounded-lg px-3 py-1.5 font-semibold transition ${
            workspaceMode === 'ledger'
              ? 'border border-[#111111] bg-[#FFE47A] text-[#111111] shadow-[2px_2px_0_#111111]'
              : 'text-[#514F4B] hover:bg-white hover:text-[#111111]'
          }`}
        >
          Officer Assessment Ledger
        </button>
        <button
          type="button"
          onClick={() => setWorkspaceMode('fusion')}
          className={`rounded-lg px-3 py-1.5 font-semibold transition ${
            workspaceMode === 'fusion'
              ? 'border border-[#111111] bg-[#FFE47A] text-[#111111] shadow-[2px_2px_0_#111111]'
              : 'text-[#514F4B] hover:bg-white hover:text-[#111111]'
          }`}
        >
          Multimodal Fusion Engine (50/30/20)
        </button>
      </div>

      {workspaceMode === 'fusion' ? (
        <FusionPanel fusionState={fusionState} compact />
      ) : (
        <>

      {/* Date, Hazard & Review Status Filters */}
      <section
        aria-label="Assessment Filters"
        className="flex flex-wrap items-end gap-2.5 rounded-xl border border-[#DFE7F0] bg-white p-3.5 text-xs shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
      >
        <div>
          <label className="block text-[10px] font-semibold text-[#64748B]">From</label>
          <input
            type="date"
            aria-label="Filter from date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="mt-1 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1.5 text-[#17243A]"
          />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-[#64748B]">To</label>
          <input
            type="date"
            aria-label="Filter to date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="mt-1 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1.5 text-[#17243A]"
          />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-[#64748B]">Hazard Category</label>
          <select
            aria-label="Filter by hazard category"
            value={hazardFilter}
            onChange={(e) => {
              setHazardFilter(e.target.value);
              setPage(1);
            }}
            className="mt-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
          >
            <option value="">All Categories</option>
            {hazardCategories.map((hc) => (
              <option key={hc} value={hc}>
                {hc}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-[#64748B]">Review Status</label>
          <select
            aria-label="Filter by review status"
            value={reviewFilter}
            onChange={(e) => {
              setReviewFilter(e.target.value);
              setPage(1);
            }}
            className="mt-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
          >
            <option value="">All Statuses</option>
            <option value="pending_review">Pending Review</option>
            <option value="needs_verification">Needs Verification</option>
            <option value="confirmed">Confirmed</option>
            <option value="escalated">Escalated</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
        <div className="min-w-[180px] flex-1">
          <label className="block text-[10px] font-semibold text-[#64748B]">Search</label>
          <div className="relative mt-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              type="search"
              aria-label="Search assessments"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search ID, headline, hazard..."
              className="w-full rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] py-1.5 pr-2.5 pl-8 text-[#17243A]"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setDateFrom('');
            setDateTo('');
            setHazardFilter('');
            setReviewFilter('');
            setSearchQuery('');
            setPage(1);
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-[#DFE7F0] bg-white px-3 py-1.5 font-medium text-[#64748B] hover:bg-[#F5F8FC]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset</span>
        </button>
      </section>

      {/* Four Compact KPI Cards */}
      <section
        aria-label="AI Assessment Statistics"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="flex items-center gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EBF3FE] text-[#1769E0]">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[12px] font-medium text-[#64748B]">Total Assessments</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {loading ? '...' : filteredAssessments.length}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FDECEC] text-[#DC4545]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[12px] font-medium text-[#64748B]">High Priority</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {loading ? '...' : highPriorityCount}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FEF6E8] text-[#E9A23B]">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[12px] font-medium text-[#64748B]">Awaiting Review</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {loading ? '...' : awaitingReviewCount}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF7F1] text-[#159B68]">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[12px] font-medium text-[#64748B]">Human Reviewed</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {loading ? '...' : humanReviewedCount}
            </p>
          </div>
        </div>
      </section>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Versioned Assessments List */}
        <div className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 text-xs shadow-[0_1px_2px_rgba(23,36,58,0.04)] xl:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[15px] font-semibold text-[#17243A]">
              Assessments ({filteredAssessments.length})
            </h3>
            <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
              <Filter className="h-3 w-3" />
              Page {page} of {totalPages}
            </span>
          </div>

          {loading && <LoadingState message="Loading multimodal assessments..." />}
          {error && <ErrorState message={error} onRetry={() => void loadData()} />}
          {!loading && !error && filteredAssessments.length === 0 && (
            <EmptyState
              title="No multimodal assessments recorded"
              description="Run an evidence assessment from the Python assessment service to inspect priority breakdowns, confidence, and human review controls."
            />
          )}
          {!loading && !error && pagedAssessments.length > 0 && (
            <>
              <ul className="space-y-2">
                {pagedAssessments.map((a) => {
                  const badge = derivePriorityBadge(a);
                  const isSelected = selected?.id === a.id;
                  return (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => setSelected(a)}
                        className={`flex w-full items-start justify-between gap-2 rounded-xl border p-3 text-left transition-colors ${
                          isSelected
                            ? 'border-[#1769E0] bg-[#EBF3FE]/70'
                            : 'border-[#DFE7F0] bg-[#F5F8FC]/60 hover:border-[#BFDBFE] hover:bg-[#F5F8FC]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <span className="font-mono text-[10px] text-[#64748B]">
                              {a.id.slice(0, 12)}
                            </span>
                          </div>
                          <p className="mt-1.5 truncate font-semibold text-[#17243A]">
                            {a.explanation?.assessment_headline ??
                              `${a.disaster_type ?? 'Disaster'} Assessment`}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#64748B]">
                            Confidence: {a.confidence_category ?? 'N/A'} (
                            {a.confidence_score != null ? a.confidence_score : 'N/A'}) • Completeness:{' '}
                            {a.data_completeness != null
                              ? `${Math.round(a.data_completeness * 100)}%`
                              : 'N/A'}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-[10px] text-[#64748B]">
                            <Calendar className="h-3 w-3" />
                            <span>{new Date(a.assessed_at).toLocaleString()}</span>
                          </p>
                        </div>
                        <StatusBadge status={a.review_status} />
                      </button>
                    </li>
                  );
                })}
              </ul>

              {totalPages > 1 && (
                <div className="mt-3 flex items-center justify-between border-t border-[#EEF2F7] pt-3">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-[#DFE7F0] px-2.5 py-1 font-medium text-[#17243A] disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-lg border border-[#DFE7F0] px-2.5 py-1 font-medium text-[#17243A] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Right: Assessment Details Panel */}
        <aside className="rounded-xl border border-[#DFE7F0] bg-white p-4 text-xs shadow-[0_1px_2px_rgba(23,36,58,0.04)] xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold text-[#17243A]">
              {selected
                ? `Assessment Details — ${selected.id.slice(0, 12)}`
                : 'Assessment & Human Oversight'}
            </h3>
            {selected && (() => {
              const badge = derivePriorityBadge(selected);
              return (
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                  {badge.label}
                </span>
              );
            })()}
          </div>

          {!selected ? (
            <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-8">
              <EmptyState
                title="No assessment selected"
                description="Select an assessment to inspect its priority breakdown, supporting/contradictory evidence, and human verification controls."
              />
            </div>
          ) : (
            <div className="space-y-4">
              {/* 3 Tabs */}
              <div className="flex gap-1 border-b border-[#DFE7F0]">
                {(
                  [
                    { id: 'overview', label: 'Overview' },
                    { id: 'evidence', label: 'Evidence' },
                    { id: 'human_review', label: 'Human Review' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDetailTab(t.id)}
                    className={`border-b-2 px-3 py-1.5 text-xs font-semibold transition-colors ${
                      detailTab === t.id
                        ? 'border-[#1769E0] text-[#1769E0]'
                        : 'border-transparent text-[#64748B] hover:text-[#17243A]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {detailTab === 'overview' && (
                <div className="space-y-4">
                  {/* Evidence Preview + Metadata */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    <div className="md:col-span-5">
                      {mediaPreviewUrl ? (
                        <img
                          src={mediaPreviewUrl}
                          alt="Assessment evidence preview"
                          className="h-40 w-full rounded-xl border border-[#DFE7F0] object-cover"
                        />
                      ) : (
                        <div className="flex h-40 flex-col items-center justify-center rounded-xl border border-[#DFE7F0] bg-[#F5F8FC] p-4 text-center text-[11px] text-[#64748B]">
                          <FileSearch className="mb-1.5 h-6 w-6 text-[#64748B]" />
                          <span>No attached photo preview</span>
                        </div>
                      )}
                    </div>
                    <dl className="grid grid-cols-2 gap-2 text-[11px] md:col-span-7">
                      <div className="rounded-lg bg-[#F5F8FC] p-2">
                        <dt className="text-[#64748B]">Incident ID</dt>
                        <dd className="mt-0.5 truncate font-mono font-semibold text-[#17243A]">
                          {selected.incident_id ?? 'Unlinked'}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-[#F5F8FC] p-2">
                        <dt className="text-[#64748B]">Hazard Category</dt>
                        <dd className="mt-0.5 font-semibold text-[#17243A] capitalize">
                          {selected.disaster_type ?? 'Unspecified'}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-[#F5F8FC] p-2">
                        <dt className="text-[#64748B]">Model Version</dt>
                        <dd className="mt-0.5 font-mono font-semibold text-[#1769E0]">
                          {config?.config_name ?? 'trinetra_priority_v2'}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-[#F5F8FC] p-2">
                        <dt className="text-[#64748B]">Confidence</dt>
                        <dd className="mt-0.5 font-semibold text-[#17243A]">
                          {selected.confidence_score != null
                            ? `${(selected.confidence_score * 100).toFixed(1)}% (${selected.confidence_category ?? 'N/A'})`
                            : 'N/A'}
                        </dd>
                      </div>
                      <div className="col-span-2 rounded-lg bg-[#F5F8FC] p-2">
                        <dt className="text-[#64748B]">Generated At</dt>
                        <dd className="mt-0.5 font-medium text-[#17243A]">
                          {new Date(selected.assessed_at).toLocaleString()}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* Priority Score Breakdown (preserving exact weights & backend values) */}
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
                      <div className="rounded-xl border border-[#DFE7F0] bg-[#F5F8FC]/70 p-3.5">
                        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                          <h4 className="font-semibold text-[#17243A]">Priority Score Breakdown</h4>
                          <span className="rounded-lg bg-white px-2.5 py-1 font-bold text-[#1769E0]">
                            Priority Score: {total100}/100 ({rp.composite_priority_score})
                          </span>
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                          {rows.map((row) => (
                            <div
                              key={row.label}
                              className="rounded-lg border border-[#DFE7F0] bg-white p-2.5 text-[11px]"
                            >
                              <p className="font-medium text-[#64748B]">
                                {row.label} ({Math.round(row.weight * 100)}%)
                              </p>
                              <p className="mt-1 font-bold text-[#17243A] tabular-nums">
                                {row.score}/100 → +{Math.round(row.score * row.weight * 100) / 100}
                              </p>
                            </div>
                          ))}
                        </div>
                        {selected.scoring_methodology && (
                          <p className="mt-2 text-[10px] text-[#64748B]">
                            {selected.scoring_methodology}
                          </p>
                        )}
                      </div>
                    );
                  })()}

                  {/* AI Summary + Human Review Status */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    <div className="rounded-xl border border-[#DFE7F0] bg-[#F5F8FC] p-3 md:col-span-7">
                      <h4 className="mb-2 flex items-center gap-1.5 font-semibold text-[#17243A]">
                        <Sparkles className="h-4 w-4 text-[#1769E0]" />
                        <span>AI Summary</span>
                      </h4>
                      <ul className="space-y-1 text-[11px] text-[#17243A]">
                        {(selected.explanation?.supporting_observations ?? []).map((obs, idx) => (
                          <li key={idx}>• {obs}</li>
                        ))}
                        {(selected.explanation?.uncertainty ?? []).map((u, idx) => (
                          <li key={`u-${idx}`} className="text-[#92400E]">
                            • Uncertainty: {u}
                          </li>
                        ))}
                        {(!selected.explanation?.supporting_observations?.length &&
                          !selected.explanation?.uncertainty?.length) && (
                          <li className="text-[#64748B]">
                            {selected.explanation?.assessment_headline ??
                              'No detailed AI explanation lines recorded.'}
                          </li>
                        )}
                      </ul>
                      <p className="mt-2 border-t border-[#DFE7F0] pt-1.5 text-[10px] text-[#64748B]">
                        AI-generated observations are distinct from officer-verified facts.
                      </p>
                    </div>

                    <div className="flex flex-col justify-between rounded-xl border border-[#DFE7F0] bg-[#F5F8FC] p-3 md:col-span-5">
                      <div>
                        <h4 className="mb-2 flex items-center gap-1.5 font-semibold text-[#17243A]">
                          <ShieldCheck className="h-4 w-4 text-[#1769E0]" />
                          <span>Human Review</span>
                        </h4>
                        <StatusBadge status={selected.review_status} />
                        <p className="mt-1.5 text-[11px] text-[#64748B]">
                          {reviews.length} recorded review(s)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDetailTab('human_review')}
                        className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1769E0] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1357BD]"
                      >
                        <span>Review Assessment</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {detailTab === 'evidence' && (
                <div className="space-y-3">
                  <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
                    <h4 className="font-semibold text-[#17243A]">
                      Attached Incident Media ({incidentMedia.length})
                    </h4>
                    {incidentMedia.length === 0 ? (
                      <p className="mt-1 text-[11px] text-[#64748B]">
                        No incident media attachments linked to this assessment.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-1 text-[11px] text-[#17243A]">
                        {incidentMedia.map((m) => (
                          <li key={m.id}>
                            • {m.media_type} ({m.mime_type}, {Math.round(m.byte_size / 1024)} KB)
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {selected.missing_evidence.length > 0 && (
                    <div className="rounded-lg border border-[#FDE2B8] bg-[#FEF6E8] p-3 text-[11px] text-[#92400E]">
                      <p className="font-semibold">Missing Evidence Gaps:</p>
                      {selected.missing_evidence.map((m, i) => (
                        <p key={i}>• {m}</p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'human_review' && (
                <div className="space-y-3">
                  {canReview ? (
                    <div className="space-y-2 rounded-xl border border-[#DFE7F0] bg-[#F5F8FC] p-3">
                      <h4 className="font-semibold text-[#17243A]">
                        Human Verification & Escalation
                      </h4>
                      <select
                        aria-label="Review decision"
                        value={decision}
                        onChange={(e) =>
                          setDecision(
                            e.target.value as
                              | 'confirmed'
                              | 'rejected'
                              | 'needs_verification'
                              | 'escalated',
                          )
                        }
                        className="w-full rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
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
                        className="w-full rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleReviewSubmit()}
                        className="w-full rounded-lg bg-[#1769E0] px-3 py-1.5 font-semibold text-white hover:bg-[#1357BD]"
                      >
                        Submit Human Review
                      </button>
                      {feedback && <p className="text-[11px] text-[#1769E0]">{feedback}</p>}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[#FDE2B8] bg-[#FEF6E8] p-3 text-[11px] text-[#92400E]">
                      Read-only role ({user.primaryRole}) cannot submit human verification decisions.
                    </div>
                  )}

                  <div>
                    <h4 className="font-semibold text-[#17243A]">
                      Review History ({reviews.length})
                    </h4>
                    {reviews.length === 0 ? (
                      <p className="mt-1 text-[11px] text-[#64748B]">
                        No human reviews recorded for this assessment yet.
                      </p>
                    ) : (
                      reviews.map((r) => (
                        <div
                          key={r.id}
                          className="mt-1.5 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2.5 text-[11px]"
                        >
                          <StatusBadge status={r.decision} />
                          <p className="mt-1 text-[#17243A]">{r.notes}</p>
                          <p className="mt-0.5 text-[10px] text-[#64748B]">
                            {r.profiles?.full_name ?? 'Reviewer'} •{' '}
                            {new Date(r.created_at).toLocaleString()}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
        </>
      )}
    </div>
  );
}
