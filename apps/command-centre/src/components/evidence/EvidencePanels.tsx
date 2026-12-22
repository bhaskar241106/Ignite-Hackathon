import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  HardDrive,
  Image as ImageIcon,
  Mic,
  ShieldCheck,
  Upload,
  Video,
  X,
  Zap,
} from 'lucide-react';
import type {
  EvidenceRecordItem,
  EvidenceVerificationRecord,
  IncidentMediaRecord,
} from '@trinetra/api-client';
import { EmptyState, StatusBadge } from '@trinetra/shared-ui';

export function getMediaIcon(sourceType: string) {
  if (sourceType.includes('photo')) return ImageIcon;
  if (sourceType.includes('video')) return Video;
  if (sourceType.includes('audio')) return Mic;
  return FileText;
}

export function VerificationQueuePanel({
  items,
  onSelect,
}: {
  items: EvidenceRecordItem[];
  onSelect: (item: EvidenceRecordItem) => void;
}) {
  const queue = items.filter(
    (i) => i.verification_status === 'unverified' || i.verification_status === 'officer_reported',
  );

  return (
    <section
      aria-label="Verification Queue"
      className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
          <Clock className="h-4 w-4 text-[#E9A23B]" />
          <span>Verification Queue ({queue.length})</span>
        </h3>
      </div>

      {queue.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-6">
          <EmptyState
            title="Verification queue clear"
            description="No unverified or pending evidence items require review right now."
          />
        </div>
      ) : (
        <ul className="divide-y divide-[#EEF2F7] text-xs">
          {queue.slice(0, 5).map((ev) => {
            const Icon = getMediaIcon(ev.source_type);
            return (
              <li key={ev.id} className="py-2 first:pt-0 last:pb-0">
                <button
                  type="button"
                  onClick={() => onSelect(ev)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg p-1.5 text-left hover:bg-[#F5F8FC]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FEF6E8] text-[#E9A23B]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#17243A]">{ev.title}</p>
                      <p className="truncate text-[11px] text-[#64748B]">
                        {ev.id.slice(0, 8)} • {new Date(ev.created_at).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={ev.verification_status} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function RelatedEvidencePanel({
  selected,
  items,
  onSelect,
}: {
  selected: EvidenceRecordItem | null;
  items: EvidenceRecordItem[];
  onSelect: (item: EvidenceRecordItem) => void;
}) {
  const related = selected
    ? items.filter(
        (i) =>
          i.id !== selected.id &&
          ((selected.incident_id && i.incident_id === selected.incident_id) ||
            i.source_type === selected.source_type),
      )
    : [];

  return (
    <section
      aria-label="Related Evidence"
      className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
            <ShieldCheck className="h-4 w-4 text-[#1769E0]" />
            <span>Related Evidence</span>
          </h3>
          <p className="text-[11px] text-[#64748B]">
            Same incident or source category (correlation does not imply independent confirmation).
          </p>
        </div>
      </div>

      {!selected || related.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-6">
          <EmptyState
            title="No related evidence"
            description={
              selected
                ? 'No other evidence records share this incident or source type.'
                : 'Select an evidence item to discover related records.'
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {related.slice(0, 4).map((ev) => {
            const Icon = getMediaIcon(ev.source_type);
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => onSelect(ev)}
                className="flex items-center gap-2.5 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC]/70 p-2.5 text-left text-xs hover:border-[#BFDBFE] hover:bg-[#EBF3FE]/50"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#1769E0]">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-[#17243A]">{ev.title}</p>
                  <p className="truncate text-[10px] text-[#64748B]">
                    {ev.id.slice(0, 8)} • {new Date(ev.created_at).toLocaleDateString()}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function EvidenceTimelinePanel({
  items,
  selected,
  onSelect,
}: {
  items: EvidenceRecordItem[];
  selected: EvidenceRecordItem | null;
  onSelect: (item: EvidenceRecordItem) => void;
}) {
  const scoped = selected?.incident_id
    ? items.filter((i) => i.incident_id === selected.incident_id)
    : items;
  const sorted = [...scoped].sort(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at),
  );

  return (
    <section
      aria-label="Evidence Timeline"
      className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
        <Clock className="h-4 w-4 text-[#1769E0]" />
        <span>
          Evidence Timeline
          {selected?.incidents?.title ? ` — ${selected.incidents.title}` : ''}
        </span>
      </h3>
      <p className="mt-0.5 text-[11px] text-[#64748B]">
        Chronological submission timestamps (capture times shown separately in Provenance).
      </p>

      {sorted.length === 0 ? (
        <div className="mt-3 flex flex-1 items-center justify-center rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-6">
          <EmptyState
            title="No timeline events"
            description="Evidence submission timestamps will appear here once records are loaded."
          />
        </div>
      ) : (
        <div className="mt-3 flex gap-2.5 overflow-x-auto pb-2">
          {sorted.map((ev) => {
            const Icon = getMediaIcon(ev.source_type);
            const active = selected?.id === ev.id;
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => onSelect(ev)}
                className={`min-w-[160px] shrink-0 rounded-lg border p-2.5 text-left text-xs transition-colors ${
                  active
                    ? 'border-[#1769E0] bg-[#EBF3FE]'
                    : 'border-[#DFE7F0] bg-[#F5F8FC] hover:border-[#BFDBFE]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#17243A]">
                    {new Date(ev.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <Icon className="h-3.5 w-3.5 text-[#1769E0]" />
                </div>
                <p className="mt-1 truncate font-medium text-[#17243A]">{ev.title}</p>
                <p className="truncate text-[10px] text-[#64748B]">
                  {ev.source_type.replace(/_/g, ' ')} • {ev.id.slice(0, 8)}
                </p>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function SecureStorageActivityPanel({
  media,
  itemsCount,
}: {
  media: IncidentMediaRecord[];
  itemsCount: number;
}) {
  const totalBytes = media.reduce((sum, m) => sum + (m.byte_size || 0), 0);
  const formattedSize =
    totalBytes >= 1024 * 1024
      ? `${(totalBytes / (1024 * 1024)).toFixed(2)} MB`
      : `${Math.round(totalBytes / 1024)} KB`;
  const withChecksum = media.filter((m) => Boolean(m.checksum_sha256)).length;

  return (
    <section
      aria-label="Secure Storage and Activity"
      className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
        <HardDrive className="h-4 w-4 text-[#1769E0]" />
        <span>Secure Storage & Activity</span>
      </h3>

      <dl className="mt-3 divide-y divide-[#EEF2F7] text-xs">
        <div className="flex items-center justify-between py-2">
          <dt className="text-[#64748B]">Private Media Objects</dt>
          <dd className="font-bold text-[#17243A] tabular-nums">{media.length}</dd>
        </div>
        <div className="flex items-center justify-between py-2">
          <dt className="text-[#64748B]">Attached Media Size</dt>
          <dd className="font-bold text-[#17243A] tabular-nums">{formattedSize}</dd>
        </div>
        <div className="flex items-center justify-between py-2">
          <dt className="text-[#64748B]">SHA-256 Checksums Recorded</dt>
          <dd className="font-bold text-[#17243A] tabular-nums">
            {withChecksum} / {media.length}
          </dd>
        </div>
        <div className="flex items-center justify-between py-2">
          <dt className="text-[#64748B]">Access Control</dt>
          <dd className="font-semibold text-[#159B68]">Private Signed URLs (RLS)</dd>
        </div>
        <div className="flex items-center justify-between py-2">
          <dt className="text-[#64748B]">Bucket Capacity Quota</dt>
          <dd className="text-[#64748B]">Not exposed by client API ({itemsCount} records)</dd>
        </div>
      </dl>
    </section>
  );
}

export function EvidenceQuickActionsPanel({
  canVerify,
  hasItems,
  hasSelected,
  onUploadNotice,
  onFocusVerify,
  onOpenCompare,
  onExportPackage,
  onViewReports,
}: {
  canVerify: boolean;
  hasItems: boolean;
  hasSelected: boolean;
  onUploadNotice: () => void;
  onFocusVerify: () => void;
  onOpenCompare: () => void;
  onExportPackage: () => void;
  onViewReports?: (() => void) | undefined;
}) {
  return (
    <section
      aria-label="Evidence Quick Actions"
      className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <div className="mb-3 flex items-center gap-2">
        <Zap className="h-4 w-4 text-[#1769E0]" />
        <h3 className="text-[15px] font-semibold text-[#17243A]">Quick Actions</h3>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        <button
          type="button"
          disabled={!canVerify}
          title={canVerify ? 'Upload evidence attachment' : 'Read-only role cannot upload evidence'}
          onClick={onUploadNotice}
          className="flex items-center justify-center gap-2 rounded-xl border border-[#BFDBFE] bg-[#EBF3FE] px-3 py-2.5 text-xs font-semibold text-[#1769E0] hover:bg-[#DCEAFE] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Upload className="h-4 w-4" />
          <span>Upload Evidence</span>
        </button>

        <button
          type="button"
          disabled={!canVerify || !hasSelected}
          onClick={onFocusVerify}
          className="flex items-center justify-center gap-2 rounded-xl border border-[#DDD6FE] bg-[#F3EFFE] px-3 py-2.5 text-xs font-semibold text-[#5B21B6] hover:bg-[#EAE2FD] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ShieldCheck className="h-4 w-4" />
          <span>Verify Evidence</span>
        </button>

        <button
          type="button"
          disabled={!hasItems}
          onClick={onOpenCompare}
          className="flex items-center justify-center gap-2 rounded-xl border border-[#BCE8D4] bg-[#EAF7F1] px-3 py-2.5 text-xs font-semibold text-[#0F6E49] hover:bg-[#D9F1E6] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>Compare Evidence</span>
        </button>

        <button
          type="button"
          disabled={!hasSelected}
          onClick={onExportPackage}
          className="flex items-center justify-center gap-2 rounded-xl border border-[#FDE2B8] bg-[#FEF6E8] px-3 py-2.5 text-xs font-semibold text-[#9A5B13] hover:bg-[#FDECD2] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          <span>Export Package</span>
        </button>

        <button
          type="button"
          disabled={!onViewReports}
          onClick={onViewReports}
          className="flex items-center justify-center gap-2 rounded-xl border border-[#DFE7F0] bg-[#F5F8FC] px-3 py-2.5 text-xs font-semibold text-[#17243A] hover:bg-[#EBF3FE] disabled:opacity-50"
        >
          <ExternalLink className="h-4 w-4 text-[#1769E0]" />
          <span>View Reports</span>
        </button>
      </div>
    </section>
  );
}

export function EvidenceCompareModal({
  items,
  initialA,
  onClose,
}: {
  items: EvidenceRecordItem[];
  initialA: EvidenceRecordItem | null;
  onClose: () => void;
}) {
  const firstId = initialA?.id ?? items[0]?.id ?? '';
  const secondId = items.find((i) => i.id !== firstId)?.id ?? firstId;
  const itemA = items.find((i) => i.id === firstId) ?? null;
  const itemB = items.find((i) => i.id === secondId) ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Compare Evidence Records"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17243A]/40 p-4"
    >
      <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-[#DFE7F0] bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-[#DFE7F0] pb-3">
          <h3 className="text-[16px] font-semibold text-[#17243A]">
            Side-by-Side Evidence Metadata Comparison
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close evidence comparison"
            className="rounded-lg p-1 text-[#64748B] hover:bg-[#F5F8FC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[itemA, itemB].map((ev, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3.5 text-xs"
            >
              <p className="mb-2 text-[11px] font-semibold text-[#1769E0] uppercase">
                Evidence {idx === 0 ? 'A' : 'B'}
              </p>
              {!ev ? (
                <p className="text-[#64748B]">No record available</p>
              ) : (
                <dl className="space-y-1.5">
                  <div>
                    <dt className="text-[#64748B]">Title</dt>
                    <dd className="font-semibold text-[#17243A]">{ev.title}</dd>
                  </div>
                  <div>
                    <dt className="text-[#64748B]">Source & Provenance</dt>
                    <dd className="text-[#17243A]">
                      {ev.source_type} • {ev.provenance_class}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#64748B]">Submitted</dt>
                    <dd className="text-[#17243A]">{new Date(ev.created_at).toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt className="text-[#64748B]">Verification</dt>
                    <dd>
                      <StatusBadge status={ev.verification_status} />
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
