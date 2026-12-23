import { useCallback, useEffect, useState } from 'react';
import type {
  AdminUnitRecord,
  AuthenticatedUserContext,
  EvidenceRecordItem,
  IncidentCategoryRecord,
  IncidentDetailRecord,
  IncidentMediaRecord,
  IncidentSeverity,
  IncidentStatus,
  IncidentStatusHistoryRecord,
  IncidentVerificationStatus,
  TrinetraApiClient,
} from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, SeverityBadge, StatusBadge } from '@trinetra/shared-ui';

const ALLOWED_STATUSES: IncidentStatus[] = [
  'reported',
  'triaged',
  'dispatched',
  'in_progress',
  'resolved',
  'closed',
];

const VERIFICATION_OPTIONS: IncidentVerificationStatus[] = [
  'unverified',
  'officer_reported',
  'independently_verified',
  'disputed',
];

export interface IncidentManagementViewProps {
  apiClient: TrinetraApiClient | null;
  user: AuthenticatedUserContext;
  districts: AdminUnitRecord[];
  initialIncidentId?: string | null | undefined;
  initialEventId?: string | null | undefined;
  onOpenEvidence?: (evidenceId: string) => void;
  onIncidentUpdated?: () => void;
}

export function IncidentManagementView({
  apiClient,
  user,
  districts,
  initialIncidentId,
  initialEventId,
  onOpenEvidence,
  onIncidentUpdated,
}: IncidentManagementViewProps) {
  const [categories, setCategories] = useState<IncidentCategoryRecord[]>([]);
  const [items, setItems] = useState<IncidentDetailRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const pageSize = 15;

  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [verificationFilter, setVerificationFilter] = useState('');
  const [sortBy, setSortBy] = useState<'reported_at' | 'updated_at' | 'severity'>('reported_at');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(initialIncidentId ?? null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    incident: IncidentDetailRecord;
    history: IncidentStatusHistoryRecord[];
    evidence: EvidenceRecordItem[];
    media: IncidentMediaRecord[];
  } | null>(null);

  const [nextStatus, setNextStatus] = useState<IncidentStatus>('triaged');
  const [nextVerification, setNextVerification] = useState<IncidentVerificationStatus>('officer_reported');
  const [workflowNotes, setWorkflowNotes] = useState('');
  const [workflowSaving, setWorkflowSaving] = useState(false);
  const [workflowFeedback, setWorkflowFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const canUpdateWorkflow = ['state_admin', 'command_operator', 'analyst', 'field_officer'].includes(
    user.primaryRole,
  );

  useEffect(() => {
    if (initialIncidentId) setSelectedId(initialIncidentId);
  }, [initialIncidentId]);

  useEffect(() => {
    if (!apiClient) return;
    void apiClient.listIncidentCategories().then((res) => {
      if (res.ok) setCategories(res.data);
    });
  }, [apiClient]);

  const loadIncidents = useCallback(async () => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);
    const res = await apiClient.listIncidentsFiltered({
      limit: pageSize,
      offset: page * pageSize,
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(districtId ? { districtId } : {}),
      ...(statusFilter ? { status: statusFilter as IncidentStatus } : {}),
      ...(severityFilter ? { severity: severityFilter as IncidentSeverity } : {}),
      ...(verificationFilter
        ? { verificationStatus: verificationFilter as IncidentVerificationStatus }
        : {}),
      ...(initialEventId ? { disasterEventId: initialEventId } : {}),
      sortBy,
      sortOrder: 'desc',
    });

    if (res.ok) {
      setItems(res.data.items);
      setTotal(res.data.total);
    } else {
      setError(res.error.message);
    }
    setLoading(false);
  }, [
    apiClient,
    page,
    search,
    categoryId,
    districtId,
    statusFilter,
    severityFilter,
    verificationFilter,
    initialEventId,
    sortBy,
  ]);

  useEffect(() => {
    void loadIncidents();
  }, [loadIncidents]);

  const loadDetail = useCallback(
    async (incidentId: string) => {
      if (!apiClient) return;
      setDetailLoading(true);
      setDetailError(null);
      setWorkflowFeedback(null);
      const res = await apiClient.getIncidentDetail(incidentId);
      if (res.ok) {
        setDetail(res.data);
        setNextStatus(res.data.incident.current_status as IncidentStatus);
        setNextVerification(res.data.incident.verification_status as IncidentVerificationStatus);
      } else {
        setDetailError(res.error.message);
        setDetail(null);
      }
      setDetailLoading(false);
    },
    [apiClient],
  );

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId);
    } else {
      setDetail(null);
    }
  }, [selectedId, loadDetail]);

  const handleWorkflowSubmit = async (overrideStatus?: IncidentStatus, overrideNotes?: string) => {
    if (!apiClient || !detail) return;
    const targetStatus = overrideStatus ?? nextStatus;
    const targetNotes = overrideNotes ?? workflowNotes;
    setWorkflowSaving(true);
    setWorkflowFeedback(null);
    const res = await apiClient.updateIncidentWorkflow({
      incidentId: detail.incident.id,
      previousStatus: detail.incident.current_status as IncidentStatus,
      newStatus: targetStatus,
      verificationStatus: nextVerification,
      notes: targetNotes,
      changedBy: user.userId,
    });
    if (res.ok) {
      setWorkflowFeedback({
        ok: true,
        msg:
          targetStatus === 'resolved'
            ? 'Incident marked as Solved and removed from active map.'
            : 'Incident status updated and recorded in audit history.',
      });
      setWorkflowNotes('');
      await Promise.all([loadDetail(detail.incident.id), loadIncidents()]);
      onIncidentUpdated?.();
    } else {
      setWorkflowFeedback({ ok: false, msg: res.error.message });
    }
    setWorkflowSaving(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-white p-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            aria-label="Search incidents by ID or title"
            value={search}
            onChange={(e) => {
              setPage(0);
              setSearch(e.target.value);
            }}
            placeholder="Search incident UUID or title..."
            className="w-56 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900 placeholder:text-slate-500"
          />
          <select
            aria-label="Filter by category"
            value={categoryId}
            onChange={(e) => {
              setPage(0);
              setCategoryId(e.target.value);
            }}
            className="rounded border border-slate-300 bg-slate-50 px-2 py-1.5 text-slate-800"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.display_name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by district"
            value={districtId}
            onChange={(e) => {
              setPage(0);
              setDistrictId(e.target.value);
            }}
            className="rounded border border-slate-300 bg-slate-50 px-2 py-1.5 text-slate-800"
          >
            <option value="">All Districts</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setPage(0);
              setStatusFilter(e.target.value);
            }}
            className="rounded border border-slate-300 bg-slate-50 px-2 py-1.5 text-slate-800"
          >
            <option value="">All Statuses</option>
            {ALLOWED_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) => {
              setPage(0);
              setSeverityFilter(e.target.value);
            }}
            className="rounded border border-slate-300 bg-slate-50 px-2 py-1.5 text-slate-800"
          >
            <option value="">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="moderate">Moderate</option>
            <option value="low">Low</option>
          </select>
          <select
            aria-label="Filter by verification"
            value={verificationFilter}
            onChange={(e) => {
              setPage(0);
              setVerificationFilter(e.target.value);
            }}
            className="rounded border border-slate-300 bg-slate-50 px-2 py-1.5 text-slate-800"
          >
            <option value="">All Verification</option>
            {VERIFICATION_OPTIONS.map((v) => (
              <option key={v} value={v}>
                {v.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="incident-sort" className="text-slate-600">
            Sort:
          </label>
          <select
            id="incident-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'reported_at' | 'updated_at' | 'severity')}
            className="rounded border border-slate-300 bg-slate-50 px-2 py-1.5 text-slate-800"
          >
            <option value="reported_at">Reported Date</option>
            <option value="updated_at">Latest Update</option>
            <option value="severity">Priority / Severity</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="rounded border border-slate-200 bg-white p-3 xl:col-span-2">
          {loading && <LoadingState message="Loading incidents..." />}
          {error && <ErrorState title="Failed to load incidents" message={error} onRetry={() => void loadIncidents()} />}
          {!loading && !error && items.length === 0 && (
            <EmptyState
              title="No matching incidents"
              description="No incidents in the database match the current filters."
            />
          )}

          {!loading && !error && items.length > 0 && (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[11px] text-slate-600 uppercase">
                    <tr>
                      <th className="py-2 pr-3">Incident</th>
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 pr-3">Admin Unit</th>
                      <th className="py-2 pr-3">Priority</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Verification</th>
                      <th className="py-2">Reported</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {items.map((inc) => (
                      <tr
                        key={inc.id}
                        onClick={() => setSelectedId(inc.id)}
                        className={`cursor-pointer hover:bg-slate-100 ${
                          selectedId === inc.id ? 'bg-sky-50' : ''
                        }`}
                      >
                        <td className="py-2 pr-3">
                          <p className="font-medium text-slate-900">{inc.title}</p>
                          <p className="font-mono text-[10px] text-slate-500">{inc.id.slice(0, 8)}</p>
                        </td>
                        <td className="py-2 pr-3 text-slate-700">
                          {inc.incident_categories?.display_name ?? '—'}
                        </td>
                        <td className="py-2 pr-3 text-slate-700">
                          {inc.districts?.name ?? 'Unassigned'}
                        </td>
                        <td className="py-2 pr-3">
                          <SeverityBadge severity={inc.severity} />
                        </td>
                        <td className="py-2 pr-3">
                          <StatusBadge status={inc.current_status} />
                        </td>
                        <td className="py-2 pr-3">
                          <StatusBadge status={inc.verification_status} />
                        </td>
                        <td className="py-2 text-slate-600">
                          {new Date(inc.reported_at).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-2 text-xs text-slate-600">
                <span>
                  Showing {items.length} of {total} incidents
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    className="rounded border border-slate-300 px-2 py-1 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={(page + 1) * pageSize >= total}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded border border-slate-300 px-2 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        <aside className="rounded border border-slate-200 bg-white p-3 text-xs">
          <h2 className="font-semibold tracking-wider text-slate-700 uppercase">
            Incident Inspector
          </h2>
          {!selectedId && (
            <div className="mt-3">
              <EmptyState
                title="No incident selected"
                description="Select an incident from the list or map to inspect details, evidence, and status history."
              />
            </div>
          )}
          {selectedId && detailLoading && <LoadingState message="Loading incident details..." />}
          {selectedId && detailError && <ErrorState message={detailError} />}

          {detail && (
            <div className="mt-3 space-y-4">
              <div>
                <p className="font-mono text-[10px] text-slate-500">{detail.incident.id}</p>
                <h3 className="mt-0.5 text-sm font-semibold text-slate-900">
                  {detail.incident.title}
                </h3>
                <p className="mt-1 text-slate-700">{detail.incident.description}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <SeverityBadge severity={detail.incident.severity} />
                  <StatusBadge status={detail.incident.current_status} />
                  <StatusBadge status={detail.incident.verification_status} />
                </div>
              </div>

              <dl className="space-y-1 border-t border-slate-200 pt-2 text-[11px]">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Reporter</dt>
                  <dd className="text-slate-800">{detail.incident.profiles?.full_name ?? 'Restricted'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Coordinates</dt>
                  <dd className="font-mono text-slate-800">
                    {detail.incident.location?.coordinates
                      ? `${detail.incident.location.coordinates[1]}, ${detail.incident.location.coordinates[0]}`
                      : 'Unavailable'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Est. Affected Pop.</dt>
                  <dd className="text-slate-800">
                    {detail.incident.estimated_affected_population != null
                      ? `${detail.incident.estimated_affected_population} (Estimate)`
                      : 'Not supplied'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Disaster Event</dt>
                  <dd className="text-slate-800">
                    {detail.incident.disaster_events?.title ?? 'Unlinked'}
                  </dd>
                </div>
              </dl>

              <div className="space-y-2 border-t border-slate-200 pt-2">
                <h4 className="font-semibold text-slate-700">Status & Verification Workflow</h4>
                {canUpdateWorkflow ? (
                  <>
                    {detail.incident.current_status !== 'resolved' &&
                      detail.incident.current_status !== 'closed' && (
                        <button
                          type="button"
                          disabled={workflowSaving}
                          onClick={() =>
                            void handleWorkflowSubmit(
                              'resolved',
                              workflowNotes.trim() || 'Marked as Solved — removed from active map',
                            )
                          }
                          className="w-full rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                        >
                          {workflowSaving ? 'Updating...' : 'Mark as Solved (Remove from Map)'}
                        </button>
                      )}
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label="New incident status"
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value as IncidentStatus)}
                        className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-slate-900"
                      >
                        {ALLOWED_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s === 'resolved' ? 'resolved (Solved)' : s.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="New verification status"
                        value={nextVerification}
                        onChange={(e) =>
                          setNextVerification(e.target.value as IncidentVerificationStatus)
                        }
                        className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-slate-900"
                      >
                        {VERIFICATION_OPTIONS.map((v) => (
                          <option key={v} value={v}>
                            {v.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      value={workflowNotes}
                      onChange={(e) => setWorkflowNotes(e.target.value)}
                      placeholder="Transition rationale / audit notes..."
                      className="w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 text-slate-900 placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      disabled={workflowSaving}
                      onClick={() => void handleWorkflowSubmit()}
                      className="w-full rounded bg-sky-600 px-3 py-1.5 font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                    >
                      {workflowSaving ? 'Updating...' : 'Update Incident Status'}
                    </button>
                    {workflowFeedback && (
                      <p
                        role="status"
                        className={`text-[11px] ${
                          workflowFeedback.ok ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {workflowFeedback.msg}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-[11px] text-slate-600">
                    Read-only role ({user.primaryRole}). Status updates require operator/officer/admin privileges.
                  </p>
                )}
              </div>

              <div className="border-t border-slate-200 pt-2">
                <h4 className="font-semibold text-slate-700">
                  Associated Evidence ({detail.evidence.length})
                </h4>
                {detail.evidence.length === 0 ? (
                  <p className="mt-1 text-[11px] text-slate-500">No evidence linked yet.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1">
                    {detail.evidence.map((ev) => (
                      <li key={ev.id}>
                        <button
                          type="button"
                          onClick={() => onOpenEvidence?.(ev.id)}
                          className="flex w-full items-center justify-between rounded border border-slate-200 bg-slate-50 px-2 py-1 text-left hover:bg-slate-100"
                        >
                          <span className="truncate text-slate-800">{ev.title}</span>
                          <StatusBadge status={ev.verification_status} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-slate-200 pt-2">
                <h4 className="font-semibold text-slate-700">
                  Status Timeline ({detail.history.length})
                </h4>
                {detail.history.length === 0 ? (
                  <p className="mt-1 text-[11px] text-slate-500">No status transitions logged yet.</p>
                ) : (
                  <ul className="mt-1.5 space-y-1.5 text-[11px]">
                    {detail.history.map((h) => (
                      <li key={h.id} className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5">
                        <p className="text-slate-800">
                          {h.previous_status ?? 'initial'} → <strong>{h.new_status}</strong>
                        </p>
                        {h.notes && <p className="text-slate-600">{h.notes}</p>}
                        <p className="text-[10px] text-slate-500">
                          {h.profiles?.full_name ?? 'System'} • {new Date(h.created_at).toLocaleString()}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
