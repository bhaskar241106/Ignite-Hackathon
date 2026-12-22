import { useCallback, useEffect, useState } from 'react';
import type {
  AuthenticatedUserContext,
  EvidenceRecordItem,
  EvidenceVerificationRecord,
  IncidentMediaRecord,
  TrinetraApiClient,
} from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@trinetra/shared-ui';

export interface EvidenceInspectionViewProps {
  apiClient: TrinetraApiClient | null;
  user: AuthenticatedUserContext;
  initialEvidenceId?: string | null | undefined;
  onOpenIncident?: (incidentId: string) => void;
}

export function EvidenceInspectionView({
  apiClient,
  user,
  initialEvidenceId,
  onOpenIncident,
}: EvidenceInspectionViewProps) {
  const [items, setItems] = useState<EvidenceRecordItem[]>([]);
  const [media, setMedia] = useState<IncidentMediaRecord[]>([]);
  const [sourceFilter, setSourceFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selected, setSelected] = useState<EvidenceRecordItem | null>(null);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [history, setHistory] = useState<EvidenceVerificationRecord[]>([]);
  const [verifyStatus, setVerifyStatus] = useState<'officer_reported' | 'independently_verified' | 'disputed'>(
    'independently_verified',
  );
  const [rationale, setRationale] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded border border-slate-800 bg-slate-900 p-3 text-xs">
        <h2 className="font-semibold text-slate-200">Multimodal Evidence Ledger & Private Storage</h2>
        <select
          aria-label="Filter evidence by source type"
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200"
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

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="rounded border border-slate-800 bg-slate-900 p-3 xl:col-span-2">
          {loading && <LoadingState message="Loading evidence records..." />}
          {error && <ErrorState message={error} onRetry={() => void loadEvidence()} />}
          {!loading && !error && items.length === 0 && (
            <EmptyState
              title="No evidence records"
              description="No field photos, videos, satellite references, or reports have been submitted yet."
            />
          )}
          {!loading && !error && items.length > 0 && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {items.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setSelected(ev)}
                  className={`rounded border p-3 text-left text-xs transition-colors ${
                    selected?.id === ev.id
                      ? 'border-sky-500/60 bg-sky-950/30'
                      : 'border-slate-800 bg-slate-950/60 hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 uppercase">
                      {ev.source_type.replace(/_/g, ' ')}
                    </span>
                    <StatusBadge status={ev.verification_status} />
                  </div>
                  <p className="mt-2 font-medium text-slate-100">{ev.title}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Provenance: {ev.provenance_class.replace(/_/g, ' ')} •{' '}
                    {new Date(ev.created_at).toLocaleString()}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        <aside className="rounded border border-slate-800 bg-slate-900 p-3 text-xs">
          <h3 className="font-semibold tracking-wider text-slate-300 uppercase">
            Evidence Detail Viewer
          </h3>
          {!selected ? (
            <div className="mt-3">
              <EmptyState
                title="No evidence selected"
                description="Select an evidence item to inspect provenance, private signed media, and verification history."
              />
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {signedUrl && selectedMedia?.media_type === 'photo' && (
                <img
                  src={signedUrl}
                  alt={selected.title}
                  className="max-h-48 w-full rounded border border-slate-800 object-cover"
                />
              )}
              {signedUrl && selectedMedia?.media_type === 'video' && (
                <video src={signedUrl} controls className="max-h-48 w-full rounded border border-slate-800" />
              )}
              {signedUrl && selectedMedia?.media_type === 'audio' && (
                <audio src={signedUrl} controls className="w-full" />
              )}

              <dl className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <dt className="text-slate-400">Evidence ID</dt>
                  <dd className="font-mono text-slate-200">{selected.id.slice(0, 12)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Provenance Class</dt>
                  <dd className="text-slate-200 uppercase">{selected.provenance_class}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Submitted By</dt>
                  <dd className="text-slate-200">{selected.profiles?.full_name ?? 'System'}</dd>
                </div>
                {selectedMedia && (
                  <>
                    <div className="flex justify-between">
                      <dt className="text-slate-400">MIME / Size</dt>
                      <dd className="text-slate-200">
                        {selectedMedia.mime_type} ({Math.round(selectedMedia.byte_size / 1024)} KB)
                      </dd>
                    </div>
                  </>
                )}
              </dl>

              {selected.incident_id && (
                <button
                  type="button"
                  onClick={() => onOpenIncident?.(selected.incident_id!)}
                  className="w-full rounded border border-sky-500/40 bg-sky-950/50 px-2.5 py-1.5 text-sky-300 hover:bg-sky-900/50"
                >
                  Open Linked Incident
                </button>
              )}

              {canVerify && (
                <div className="space-y-2 border-t border-slate-800 pt-2">
                  <h4 className="font-semibold text-slate-300">Verify Evidence</h4>
                  <select
                    aria-label="Evidence verification status"
                    value={verifyStatus}
                    onChange={(e) =>
                      setVerifyStatus(
                        e.target.value as 'officer_reported' | 'independently_verified' | 'disputed',
                      )
                    }
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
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
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => void handleVerify()}
                    className="w-full rounded bg-sky-600 px-3 py-1.5 font-semibold text-white hover:bg-sky-500"
                  >
                    Record Verification
                  </button>
                  {feedback && <p className="text-[11px] text-slate-300">{feedback}</p>}
                </div>
              )}

              <div className="border-t border-slate-800 pt-2">
                <h4 className="font-semibold text-slate-300">Verification History ({history.length})</h4>
                {history.map((h) => (
                  <div key={h.id} className="mt-1 rounded border border-slate-800 bg-slate-950 p-2 text-[11px]">
                    <StatusBadge status={h.status} />
                    <p className="mt-1 text-slate-300">{h.rationale}</p>
                    <p className="text-[10px] text-slate-500">
                      {h.profiles?.full_name ?? 'Verifier'} • {new Date(h.created_at).toLocaleString()}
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
