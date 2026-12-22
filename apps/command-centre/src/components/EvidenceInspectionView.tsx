import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Grid2x2,
  Layers,
  List,
  MapPin,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type {
  AuthenticatedUserContext,
  EvidenceRecordItem,
  EvidenceVerificationRecord,
  IncidentMediaRecord,
  TrinetraApiClient,
} from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@trinetra/shared-ui';
import type { NavRouteId } from '../navigation/routes';
import {
  EvidenceCompareModal,
  EvidenceQuickActionsPanel,
  EvidenceTimelinePanel,
  RelatedEvidencePanel,
  SecureStorageActivityPanel,
  VerificationQueuePanel,
  getMediaIcon,
} from './evidence/EvidencePanels';

export interface EvidenceInspectionViewProps {
  apiClient: TrinetraApiClient | null;
  user: AuthenticatedUserContext;
  initialEvidenceId?: string | null | undefined;
  onOpenIncident?: (incidentId: string) => void;
  onNavigateRoute?: ((route: NavRouteId) => void) | undefined;
}

type DetailTab = 'overview' | 'metadata' | 'provenance' | 'verification' | 'history';
type IntegrityState =
  | 'Not Verified'
  | 'Verification Pending'
  | 'Integrity Verified'
  | 'Integrity Mismatch'
  | 'Verification Failed';

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function EvidenceInspectionView({
  apiClient,
  user,
  initialEvidenceId,
  onOpenIncident,
  onNavigateRoute,
}: EvidenceInspectionViewProps) {
  const [items, setItems] = useState<EvidenceRecordItem[]>([]);
  const [media, setMedia] = useState<IncidentMediaRecord[]>([]);
  const [sourceFilter, setSourceFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateRangeFilter, setDateRangeFilter] = useState<'all' | '24h' | '7d' | '30d'>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'status'>('newest');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selected, setSelected] = useState<EvidenceRecordItem | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [history, setHistory] = useState<EvidenceVerificationRecord[]>([]);
  const [verifyStatus, setVerifyStatus] = useState<
    'officer_reported' | 'independently_verified' | 'disputed'
  >('independently_verified');
  const [rationale, setRationale] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const [integrityState, setIntegrityState] = useState<IntegrityState>('Not Verified');
  const [computedHash, setComputedHash] = useState<string | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const canVerify = ['state_admin', 'command_operator', 'analyst'].includes(user.primaryRole);

  const loadEvidence = useCallback(async () => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);
    const res = await apiClient.listEvidenceRecords({
      limit: 50,
      ...(sourceFilter ? { sourceType: sourceFilter } : {}),
    });
    if (res.ok) {
      setItems(res.data.items);
      setMedia(res.data.media);
      if (initialEvidenceId) {
        const match = res.data.items.find((i) => i.id === initialEvidenceId);
        if (match) setSelected(match);
      }
    } else {
      setError(res.error.message);
    }
    setLoading(false);
  }, [apiClient, sourceFilter, initialEvidenceId]);

  useEffect(() => {
    void loadEvidence();
  }, [loadEvidence]);

  useEffect(() => {
    setIntegrityState('Not Verified');
    setComputedHash(null);

    if (!apiClient || !selected) {
      setSignedUrl(null);
      setHistory([]);
      return;
    }

    void apiClient.listEvidenceVerificationHistory(selected.id).then((res) => {
      if (res.ok) setHistory(res.data);
    });

    const attachedMedia = media.find((m) => m.evidence_id === selected.id);
    if (attachedMedia) {
      void apiClient
        .getSignedMediaUrl(attachedMedia.storage_bucket, attachedMedia.storage_path, 300)
        .then((res) => {
          setSignedUrl(res.ok ? res.data.signedUrl : null);
        });
    } else {
      setSignedUrl(null);
    }
  }, [apiClient, selected, media]);

  const handleVerify = async () => {
    if (!apiClient || !selected) return;
    setFeedback(null);
    const res = await apiClient.verifyEvidenceRecord({
      evidenceId: selected.id,
      verifiedBy: user.userId,
      status: verifyStatus,
      rationale,
    });
    if (res.ok) {
      setFeedback('Verification recorded.');
      setRationale('');
      await loadEvidence();
    } else {
      setFeedback(res.error.message);
    }
  };

  const selectedMedia = selected ? media.find((m) => m.evidence_id === selected.id) : null;

  const handleVerifyIntegrity = async () => {
    if (!signedUrl || !selectedMedia?.checksum_sha256) {
      setIntegrityState('Verification Failed');
      return;
    }
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      setIntegrityState('Verification Failed');
      return;
    }
    setIntegrityState('Verification Pending');
    try {
      const resp = await fetch(signedUrl);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const buf = await resp.arrayBuffer();
      const hex = await computeSha256Hex(buf);
      setComputedHash(hex);
      setIntegrityState(
        hex.toLowerCase() === selectedMedia.checksum_sha256.toLowerCase()
          ? 'Integrity Verified'
          : 'Integrity Mismatch',
      );
    } catch {
      setIntegrityState('Verification Failed');
    }
  };

  const handleExportPackage = () => {
    if (!selected) return;
    const pkg = {
      exportedAt: new Date().toISOString(),
      exportedBy: user.email ?? user.fullName,
      disclaimer:
        'Controlled evidence metadata package. Not an independently certified legal admissibility bundle.',
      evidence: selected,
      attachedMedia: selectedMedia ?? null,
      sha256Recorded: selectedMedia?.checksum_sha256 ?? null,
      sha256VerifiedInSession: computedHash,
      integrityState,
      verificationHistory: history,
    };
    const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trinetra-evidence-${selected.id.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Top 4 statistics dynamically computed from backend items
  const recent7dCount = useMemo(() => {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return items.filter((i) => Date.parse(i.created_at) >= cutoff).length;
  }, [items]);

  const verifiedCount = useMemo(
    () => items.filter((i) => i.verification_status === 'independently_verified').length,
    [items],
  );
  const pendingCount = useMemo(
    () =>
      items.filter(
        (i) =>
          i.verification_status === 'unverified' || i.verification_status === 'officer_reported',
      ).length,
    [items],
  );
  const distinctTypesCount = useMemo(
    () => new Set(items.map((i) => i.source_type)).size,
    [items],
  );

  // Filtered & sorted ledger items
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const cutoff =
      dateRangeFilter === 'all'
        ? null
        : Date.now() -
          (dateRangeFilter === '24h' ? 24 : dateRangeFilter === '7d' ? 24 * 7 : 24 * 30) *
            60 *
            60 *
            1000;

    const list = items.filter((ev) => {
      if (statusFilter && ev.verification_status !== statusFilter) return false;
      if (cutoff && Date.parse(ev.created_at) < cutoff) return false;
      if (q) {
        const hay = [
          ev.id,
          ev.title,
          ev.summary ?? '',
          ev.source_type,
          ev.provenance_class,
          ev.incident_id ?? '',
          ev.incidents?.title ?? '',
          ev.profiles?.full_name ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortOrder === 'oldest') return Date.parse(a.created_at) - Date.parse(b.created_at);
      if (sortOrder === 'status') return a.verification_status.localeCompare(b.verification_status);
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });
  }, [dateRangeFilter, items, searchQuery, sortOrder, statusFilter]);

  const coords =
    selected?.location && Array.isArray(selected.location.coordinates)
      ? (selected.location.coordinates as [number, number])
      : null;

  return (
    <div className="space-y-4">
      {/* Section 4: Top 4 Evidence Overview Statistics */}
      <section
        aria-label="Evidence Overview Statistics"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EBF3FE] text-[#1769E0]">
            <FileText className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[#64748B]">Total Evidence</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {loading ? '...' : items.length}
            </p>
            <p className="mt-1.5 truncate text-[11px] text-[#159B68]">
              +{recent7dCount} (Last 7 days)
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF7F1] text-[#159B68]">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[#64748B]">Verified</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {loading ? '...' : verifiedCount}
            </p>
            <p className="mt-1.5 truncate text-[11px] text-[#159B68]">
              {items.length > 0
                ? `${((verifiedCount / items.length) * 100).toFixed(1)}% of total`
                : '0% of total'}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FEF6E8] text-[#E9A23B]">
            <Clock className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[#64748B]">Pending Review</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {loading ? '...' : pendingCount}
            </p>
            <p className="mt-1.5 truncate text-[11px] text-[#B45309]">
              {items.length > 0
                ? `${((pendingCount / items.length) * 100).toFixed(1)}% awaiting review`
                : 'No pending items'}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F3EFFE] text-[#6D4AFF]">
            <Layers className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[#64748B]">Evidence Types</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {loading ? '...' : distinctTypesCount}
            </p>
            <p className="mt-1.5 truncate text-[11px] text-[#64748B]">
              Photo • Video • Audio • Doc • Other
            </p>
          </div>
        </div>
      </section>

      {/* Section 5: Multimodal Evidence Ledger Header & Filters */}
      <section className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#17243A]">
              <ShieldCheck className="h-4.5 w-4.5 text-[#1769E0]" />
              <span>Multimodal Evidence Ledger & Private Storage</span>
            </h2>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              Collect, inspect, verify and manage field evidence with provenance and chain of custody.
            </p>
          </div>

          <select
            aria-label="Filter evidence by source type"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-3 py-1.5 text-xs font-medium text-[#17243A]"
          >
            <option value="">All Evidence Sources</option>
            <option value="field_photo">Field Photographs</option>
            <option value="field_video">Field Videos</option>
            <option value="field_audio">Voice / Audio</option>
            <option value="text_report">Text Reports</option>
            <option value="satellite_dataset">Satellite Datasets</option>
            <option value="external_geospatial">Geospatial Observations</option>
            <option value="ai_analytical_result">AI Analytical Results</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              type="search"
              aria-label="Search evidence"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Evidence ID, description, incident, source..."
              className="w-full rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] py-1.5 pr-2.5 pl-8 text-xs text-[#17243A] placeholder:text-[#64748B] focus:border-[#1769E0] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by date range"
            value={dateRangeFilter}
            onChange={(e) => setDateRangeFilter(e.target.value as 'all' | '24h' | '7d' | '30d')}
            className="rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-xs text-[#17243A]"
          >
            <option value="all">All Dates</option>
            <option value="24h">Last 24 Hours</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>

          <select
            aria-label="Filter by verification status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-xs text-[#17243A]"
          >
            <option value="">All Statuses</option>
            <option value="unverified">Unverified</option>
            <option value="officer_reported">Officer Reported</option>
            <option value="independently_verified">Independently Verified</option>
            <option value="disputed">Disputed</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSourceFilter('');
              setStatusFilter('');
              setDateRangeFilter('all');
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:bg-[#F5F8FC]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </section>

      {/* Main Split Workspace: Evidence Ledger (5 cols) + Evidence Detail Viewer (7 cols) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Evidence Ledger */}
        <div className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)] xl:col-span-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[14px] font-semibold text-[#17243A]">
              Evidence Ledger ({filteredItems.length})
            </h3>
            <div className="flex items-center gap-2">
              <select
                aria-label="Sort evidence"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest' | 'status')}
                className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2 py-1 text-[11px] text-[#17243A]"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="status">Verification Status</option>
              </select>
              <div className="inline-flex rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-0.5">
                <button
                  type="button"
                  aria-label="List view"
                  onClick={() => setViewMode('list')}
                  className={`rounded p-1 ${
                    viewMode === 'list' ? 'bg-white text-[#1769E0] shadow-xs' : 'text-[#64748B]'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Grid view"
                  onClick={() => setViewMode('grid')}
                  className={`rounded p-1 ${
                    viewMode === 'grid' ? 'bg-white text-[#1769E0] shadow-xs' : 'text-[#64748B]'
                  }`}
                >
                  <Grid2x2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {loading && <LoadingState message="Loading evidence records..." />}
          {error && <ErrorState message={error} onRetry={() => void loadEvidence()} />}
          {!loading && !error && filteredItems.length === 0 && (
            <EmptyState
              title="No evidence records"
              description="No field photos, videos, satellite references, or reports match the current filters."
            />
          )}
          {!loading && !error && filteredItems.length > 0 && (
            <div
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-1 gap-2.5 sm:grid-cols-2'
                  : 'space-y-2.5'
              }
            >
              {filteredItems.map((ev) => {
                const Icon = getMediaIcon(ev.source_type);
                const isSelected = selected?.id === ev.id;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setSelected(ev)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left text-xs transition-colors ${
                      isSelected
                        ? 'border-[#1769E0] bg-[#EBF3FE]/70'
                        : 'border-[#DFE7F0] bg-[#F5F8FC]/60 hover:border-[#BFDBFE] hover:bg-[#F5F8FC]'
                    }`}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#DFE7F0] bg-white text-[#1769E0]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[10px] font-semibold text-[#1769E0] uppercase">
                          {ev.source_type.replace(/_/g, ' ')}
                        </span>
                        <StatusBadge status={ev.verification_status} />
                      </div>
                      <p className="mt-1 truncate font-semibold text-[#17243A]">{ev.title}</p>
                      <p className="mt-0.5 truncate text-[11px] text-[#64748B]">
                        {ev.id.slice(0, 10)} • {new Date(ev.created_at).toLocaleString()}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Evidence Detail Viewer */}
        <aside className="rounded-xl border border-[#DFE7F0] bg-white p-4 text-xs shadow-[0_1px_2px_rgba(23,36,58,0.04)] xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[15px] font-semibold text-[#17243A]">Evidence Detail Viewer</h3>
            {selected && (
              <div className="flex items-center gap-2">
                {signedUrl && (
                  <a
                    href={signedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#17243A] hover:bg-[#F5F8FC]"
                  >
                    <Download className="h-3.5 w-3.5 text-[#1769E0]" />
                    <span>Original Media</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleExportPackage}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#BFDBFE] bg-[#EBF3FE] px-2.5 py-1 text-[11px] font-semibold text-[#1769E0] hover:bg-[#DCEAFE]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Package</span>
                </button>
              </div>
            )}
          </div>

          {!selected ? (
            <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-8">
              <EmptyState
                title="No evidence selected"
                description="Select an evidence item to inspect provenance, private signed media, SHA-256 integrity, and verification history."
              />
            </div>
          ) : (
            <div className="space-y-4">
              {/* Private Signed Media Preview */}
              {signedUrl && selectedMedia?.media_type === 'photo' && (
                <img
                  src={signedUrl}
                  alt={selected.title}
                  className="max-h-64 w-full rounded-xl border border-[#DFE7F0] object-cover"
                />
              )}
              {signedUrl && selectedMedia?.media_type === 'video' && (
                <video
                  src={signedUrl}
                  controls
                  className="max-h-64 w-full rounded-xl border border-[#DFE7F0]"
                />
              )}
              {signedUrl && selectedMedia?.media_type === 'audio' && (
                <div className="rounded-xl border border-[#DFE7F0] bg-[#F5F8FC] p-3">
                  <audio src={signedUrl} controls className="w-full" />
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-[15px] font-bold text-[#17243A]">{selected.title}</h4>
                  <StatusBadge status={selected.verification_status} />
                </div>
                <p className="mt-0.5 text-[11px] text-[#64748B]">
                  ID: <span className="font-mono">{selected.id}</span> • Submitted{' '}
                  {new Date(selected.created_at).toLocaleString()}
                </p>
              </div>

              {/* 5 Inspector Tabs */}
              <div className="flex flex-wrap gap-1 border-b border-[#DFE7F0]">
                {(
                  [
                    { id: 'overview', label: 'Overview' },
                    { id: 'metadata', label: 'Metadata' },
                    { id: 'provenance', label: 'Provenance' },
                    { id: 'verification', label: 'Verification' },
                    { id: 'history', label: 'History' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDetailTab(t.id)}
                    className={`border-b-2 px-3 py-1.5 text-xs font-medium transition-colors ${
                      detailTab === t.id
                        ? 'border-[#1769E0] text-[#1769E0]'
                        : 'border-transparent text-[#64748B] hover:text-[#17243A]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Tab Content + Geographical Context */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  {detailTab === 'overview' && (
                    <dl className="space-y-2 text-[12px]">
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#64748B]">Evidence Category</dt>
                        <dd className="font-medium text-[#17243A] uppercase">
                          {selected.source_type.replace(/_/g, ' ')}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#64748B]">Submitted By</dt>
                        <dd className="font-medium text-[#17243A]">
                          {selected.profiles?.full_name ?? 'System'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#64748B]">Linked Incident</dt>
                        <dd className="font-medium text-[#17243A]">
                          {selected.incidents?.title ?? selected.incident_id ?? 'Unlinked'}
                        </dd>
                      </div>
                      {selected.summary && (
                        <div className="rounded-lg bg-[#F5F8FC] p-2.5 text-[11px] text-[#17243A]">
                          {selected.summary}
                        </div>
                      )}
                      {selected.incident_id && (
                        <button
                          type="button"
                          onClick={() => onOpenIncident?.(selected.incident_id!)}
                          className="mt-1 w-full rounded-lg border border-[#BFDBFE] bg-[#EBF3FE] px-3 py-1.5 font-semibold text-[#1769E0] hover:bg-[#DCEAFE]"
                        >
                          Open Linked Incident
                        </button>
                      )}
                    </dl>
                  )}

                  {detailTab === 'metadata' && (
                    <dl className="space-y-2 text-[12px]">
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#64748B]">Media Type</dt>
                        <dd className="font-medium text-[#17243A] uppercase">
                          {selectedMedia?.media_type ?? 'None attached'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#64748B]">MIME / Size</dt>
                        <dd className="font-medium text-[#17243A]">
                          {selectedMedia
                            ? `${selectedMedia.mime_type} (${Math.round(selectedMedia.byte_size / 1024)} KB)`
                            : 'N/A'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#64748B]">Storage Bucket</dt>
                        <dd className="font-mono text-[#17243A]">
                          {selectedMedia?.storage_bucket ?? '—'}
                        </dd>
                      </div>
                      <div className="rounded-lg bg-[#F5F8FC] p-2.5 text-[11px] text-[#64748B]">
                        <p className="font-semibold text-[#17243A]">Technical Metadata</p>
                        <pre className="mt-1 overflow-x-auto text-[10px]">
                          {JSON.stringify(selected.metadata ?? {}, null, 2)}
                        </pre>
                      </div>
                    </dl>
                  )}

                  {detailTab === 'provenance' && (
                    <dl className="space-y-2 text-[12px]">
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#64748B]">Provenance Class</dt>
                        <dd className="font-semibold text-[#17243A] uppercase">
                          {selected.provenance_class}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#64748B]">Captured / Collected At</dt>
                        <dd className="font-medium text-[#17243A]">
                          {selectedMedia?.captured_at || selected.collected_at
                            ? new Date(
                                (selectedMedia?.captured_at ?? selected.collected_at)!,
                              ).toLocaleString()
                            : 'Not recorded'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#64748B]">System Submission Time</dt>
                        <dd className="font-medium text-[#17243A]">
                          {new Date(selected.created_at).toLocaleString()}
                        </dd>
                      </div>
                    </dl>
                  )}

                  {detailTab === 'verification' && (
                    <div className="space-y-3">
                      <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#17243A]">
                            SHA-256 Integrity: {integrityState}
                          </span>
                          <button
                            type="button"
                            disabled={!signedUrl || !selectedMedia?.checksum_sha256}
                            onClick={() => void handleVerifyIntegrity()}
                            className="rounded border border-[#BFDBFE] bg-white px-2 py-0.5 font-semibold text-[#1769E0] hover:bg-[#EBF3FE] disabled:opacity-50"
                          >
                            Verify Integrity
                          </button>
                        </div>
                        <p className="mt-1 truncate font-mono text-[10px] text-[#64748B]">
                          Recorded: {selectedMedia?.checksum_sha256 ?? 'Not recorded'}
                        </p>
                        {computedHash && (
                          <p className="truncate font-mono text-[10px] text-[#17243A]">
                            Computed: {computedHash}
                          </p>
                        )}
                      </div>

                      {canVerify && (
                        <div className="space-y-2 border-t border-[#EEF2F7] pt-2">
                          <h5 className="font-semibold text-[#17243A]">Human Verification</h5>
                          <select
                            aria-label="Evidence verification status"
                            value={verifyStatus}
                            onChange={(e) =>
                              setVerifyStatus(
                                e.target.value as
                                  | 'officer_reported'
                                  | 'independently_verified'
                                  | 'disputed',
                              )
                            }
                            className="w-full rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1.5 text-[#17243A]"
                          >
                            <option value="independently_verified">Independently Verified</option>
                            <option value="officer_reported">Officer Reported</option>
                            <option value="disputed">Disputed</option>
                          </select>
                          <textarea
                            rows={2}
                            value={rationale}
                            onChange={(e) => setRationale(e.target.value)}
                            placeholder="Verification rationale (required)..."
                            className="w-full rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1.5 text-[#17243A]"
                          />
                          <button
                            type="button"
                            onClick={() => void handleVerify()}
                            className="w-full rounded-lg bg-[#1769E0] px-3 py-1.5 font-semibold text-white hover:bg-[#1357BD]"
                          >
                            Submit Verification
                          </button>
                          {feedback && <p className="text-[11px] text-[#1769E0]">{feedback}</p>}
                        </div>
                      )}
                    </div>
                  )}

                  {detailTab === 'history' && (
                    <div className="space-y-2">
                      {history.length === 0 ? (
                        <p className="text-[11px] text-[#64748B]">
                          No human verification events recorded yet.
                        </p>
                      ) : (
                        <ul className="space-y-1.5 text-[11px]">
                          {history.map((h) => (
                            <li
                              key={h.id}
                              className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2"
                            >
                              <p className="font-semibold text-[#17243A]">
                                {h.status} by {h.profiles?.full_name ?? h.verified_by}
                              </p>
                              <p className="text-[#64748B]">{h.rationale}</p>
                              <p className="text-[10px] text-[#64748B]">
                                {new Date(h.created_at).toLocaleString()}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                {/* Geographical Context Card */}
                <div className="rounded-xl border border-[#DFE7F0] bg-[#F5F8FC] p-3 lg:col-span-5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-semibold text-[#17243A]">
                      <MapPin className="h-3.5 w-3.5 text-[#1769E0]" />
                      <span>Geographical Context</span>
                    </span>
                    {onNavigateRoute && (
                      <button
                        type="button"
                        onClick={() => onNavigateRoute('live-map')}
                        className="text-[11px] font-medium text-[#1769E0] hover:underline"
                      >
                        View on Map
                      </button>
                    )}
                  </div>
                  <dl className="space-y-1 text-[11px]">
                    <div className="flex justify-between">
                      <dt className="text-[#64748B]">Latitude</dt>
                      <dd className="font-mono text-[#17243A]">
                        {coords ? coords[1].toFixed(5) : 'Not recorded'}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#64748B]">Longitude</dt>
                      <dd className="font-mono text-[#17243A]">
                        {coords ? coords[0].toFixed(5) : 'Not recorded'}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#64748B]">Location Source</dt>
                      <dd className="text-[#17243A]">
                        {coords ? 'Recorded GeoJSON Point' : 'Unassigned'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              {/* Chain of Custody Timeline */}
              <div className="rounded-xl border border-[#DFE7F0] bg-[#F5F8FC]/70 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-[#17243A]">
                    Chain of Custody ({1 + history.length + (selectedMedia ? 1 : 0)} Events)
                  </span>
                  <button
                    type="button"
                    onClick={() => setDetailTab('history')}
                    className="text-[11px] font-medium text-[#1769E0] hover:underline"
                  >
                    View Full History →
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="rounded-lg border border-[#DFE7F0] bg-white p-2 text-[11px]">
                    <p className="font-semibold text-[#17243A]">Submitted</p>
                    <p className="text-[#64748B]">
                      {new Date(selected.created_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#DFE7F0] bg-white p-2 text-[11px]">
                    <p className="font-semibold text-[#17243A]">
                      Verification ({history.length})
                    </p>
                    <p className="text-[#64748B]">
                      {history[0]
                        ? new Date(history[0].created_at).toLocaleString()
                        : 'Awaiting review'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#DFE7F0] bg-white p-2 text-[11px]">
                    <p className="font-semibold text-[#17243A]">Storage</p>
                    <p className="truncate text-[#64748B]">
                      {selectedMedia ? selectedMedia.storage_bucket : 'Ledger metadata only'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Lower Row 1: Verification Queue + Related Evidence */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <VerificationQueuePanel items={items} onSelect={(ev) => setSelected(ev)} />
        <RelatedEvidencePanel
          selected={selected}
          items={items}
          onSelect={(ev) => setSelected(ev)}
        />
      </div>

      {/* Lower Row 2: Evidence Timeline + Secure Storage & Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <EvidenceTimelinePanel
            items={items}
            selected={selected}
            onSelect={(ev) => setSelected(ev)}
          />
        </div>
        <div className="lg:col-span-5">
          <SecureStorageActivityPanel media={media} itemsCount={items.length} />
        </div>
      </div>

      {/* Quick Actions */}
      <EvidenceQuickActionsPanel
        canVerify={canVerify}
        hasItems={items.length > 0}
        hasSelected={Boolean(selected)}
        onUploadNotice={() =>
          setActionNotice(
            'Evidence upload UI is handled per-incident in Incident Management (apiClient.uploadIncidentEvidenceMedia).',
          )
        }
        onFocusVerify={() => setDetailTab('verification')}
        onOpenCompare={() => setCompareOpen(true)}
        onExportPackage={handleExportPackage}
        onViewReports={onNavigateRoute ? () => onNavigateRoute('analytics') : undefined}
      />

      {actionNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-[#BFDBFE] bg-[#EBF3FE] px-4 py-2.5 text-xs text-[#17243A]"
        >
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="font-semibold text-[#1769E0] hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {compareOpen && (
        <EvidenceCompareModal
          items={items}
          initialA={selected}
          onClose={() => setCompareOpen(false)}
        />
      )}
    </div>
  );
}
